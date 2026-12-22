"""The start check: `manage.py check --tag guard` (AD-3).

guard/start.sh runs it before anything else, and nothing starts when it fails. It looks at code,
settings and the key file only, so it needs no database. Each problem is one plain sentence.
"""

import os
import sys

from django.conf import settings
from django.core import checks

from guard import profile, upstream
from guard.policy import doors

# GuardConfig.ready() leaves here why guard could not start.
start_error: Exception | None = None

# A broken import can make every address wrong. A few of them tell enough.
_MOST_LINES = 10


def is_the_check_command() -> bool:
    return sys.argv[1:2] == ["check"]


@checks.register("guard")
def start_check(app_configs=None, **kwargs):
    messages = []
    for level, code, part in (
        (checks.Error, "guard.E001", upstream.problems),
        (checks.Error, "guard.E002", _start),
        (checks.Error, "guard.E003", _settings),
        (checks.Error, "guard.E004", _addresses),
        (checks.Error, "guard.E005", _modules),
        (checks.Error, "guard.E006", _key_file),
        (checks.Warning, "guard.W001", _report_mode),
    ):
        try:
            found = list(part())
        except Exception as error:  # a check that cannot run has not passed
            level, code = checks.Error, "guard.E002"
            found = [f"A check could not run. {type(error).__name__}: {error}"]
        if len(found) > _MOST_LINES:
            found[_MOST_LINES:] = [f"{len(found) - _MOST_LINES} more like this."]
        messages += [level(" ".join(text.split()), id=code) for text in found]
    return messages


def _start():
    if start_error is not None:
        yield f"guard could not start. {type(start_error).__name__}: {start_error}"


def _settings():
    """guard.settings is the active module, and nothing has replaced its values."""
    from allauth.mfa.adapter import get_adapter
    from rest_framework.views import APIView

    def named(cls):
        return f"{cls.__module__}.{cls.__name__}"

    who = "guard.policy.who.PersonWithSecondFactor"
    mfa = "guard.mfa.GuardMFAAdapter"
    sign_in = settings.REST_FRAMEWORK.get("DEFAULT_AUTHENTICATION_CLASSES")
    for name, found, wanted in (
        (
            "DJANGO_SETTINGS_MODULE",
            os.environ.get("DJANGO_SETTINGS_MODULE"),
            "guard.settings",
        ),
        ("DEBUG", settings.DEBUG, False),
        ("GUARD_REPORT_ONLY", settings.GUARD_REPORT_ONLY, False),
        (
            "The first MIDDLEWARE",
            settings.MIDDLEWARE[0],
            "guard.middleware.ShutAddresses",
        ),
        ("The sign-in rule in REST_FRAMEWORK", sign_in, [who]),
        (
            "The sign-in rule in use",
            [named(c) for c in APIView.authentication_classes],
            [who],
        ),
        ("MFA_ADAPTER", settings.MFA_ADAPTER, mfa),
        (
            "HEADLESS_TOKEN_STRATEGY",
            settings.HEADLESS_TOKEN_STRATEGY,
            "guard.mfa.GuardTokenStrategy",
        ),
        ("The MFA adapter in use", named(type(get_adapter())), mfa),
    ):
        if found != wanted:
            yield f"{name} is {found!r} and must be {wanted!r}."


def _addresses():
    """The shut list covers what it was written for, and no other address decides for itself."""
    seen = set()
    for address, view in upstream.routes():
        door = doors.door_at(address)
        for entry in upstream.SHUT_VIEWS:
            if upstream.belongs_to(view, entry):
                seen.add(entry)
                if door is None:
                    yield f"{address} leads to {entry} and is not on the shut list."
        for entry in upstream.IMPORT_VIEWS:
            if upstream.belongs_to(view, entry):
                seen.add(entry)
                if not doors.is_import_door(address):
                    yield f"{address} leads to {entry} and is not marked as an import."
        if (
            (door is None or doors.can_be_open(door))
            and not upstream.asks_guard(view)
            and not any(upstream.belongs_to(view, own) for own in upstream.OWN_SIGN_IN)
        ):
            yield f"{address} does not use guard's sign-in rule ({upstream.name_of(view)})."
    for entry in (*upstream.SHUT_VIEWS, *upstream.IMPORT_VIEWS):
        if entry not in seen:
            yield f"No address leads to {entry} any more. Upstream moved or renamed it."


def _modules():
    known = upstream.get_supported_feature_flags()
    for module in sorted(profile.MODULES_ON - known):
        yield f"guard/profile.py switches {module} on, and upstream has no such module."
    for module, needs in upstream.FeatureFlagsSerializer.FLAG_REQUIRES.items():
        missing = needs - profile.MODULES_ON
        if module in profile.MODULES_ON and missing:
            yield f"guard/profile.py switches {module} on without {', '.join(sorted(missing))}."


def _key_file():
    """The key that locks the second factors in the database (AD-18)."""
    from guard import mfa

    return mfa.problems()


def _report_mode():
    """Planned for the first set-up only (step 6 of the migration plan)."""
    from guard.policy import who

    if who.report_only() and not settings.GUARD_REPORT_ONLY:
        yield (
            "GUARD_MFA_MODE is report. A person without a second factor gets in, and that is"
            " only logged. Take it out when everybody has set one up."
        )
