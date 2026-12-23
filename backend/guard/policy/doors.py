"""Which addresses are shut, and which ones are imports (AD-5, AD-11).

An entry stands for the address and for everything below it. `*` stands for one part of the
address, such as an id. guard.middleware answers 404 at a shut address before anything else runs.

What ends an entry stands above it. All entries with a module can go when upstream's own API
answers nothing for a module that is off. Today many switches only hide the menu.
"""

from typing import NamedTuple
from urllib.parse import unquote

from guard import profile, upstream


class Door(NamedTuple):
    address: str
    opens_with: tuple[str, ...] = ()  # modules of guard/profile.py. Empty: stays shut
    open_for_one_person: bool = False
    for_sso: tuple[str, ...] = ()  # below it, open while single sign-on is on


# What a sign-in through an identity provider needs, and the certificate for the settings page.
SSO = (
    "api/iam/sso/redirect",
    "api/accounts/oidc/*/login/callback",
    "api/accounts/saml/*/acs",
    "api/accounts/saml/*/sls",
    "api/accounts/saml/*/metadata",
    "api/accounts/saml/*/generate-keys",
    "api/accounts/saml/*/download-cert",
)

SHUT = (
    # Always, because backup and restore happen outside the app (AD-19).
    Door("serdes"),
    Door("api/serdes"),
    # Until an export refuses to show hidden records (AD-10). An administrator sees every
    # record, so these reports stay open until somebody else has an account.
    Door("api/folders/*/export"),
    Door("api/compliance-assessments/*/export", open_for_one_person=True),
    Door("api/privacy/processings/*/export-xlsx", open_for_one_person=True),
    # Until guard/profile.py switches the module on.
    Door("api/chat", ("chat_mode",)),
    Door("api/workflows", ("workflows",)),
    Door("api/quick-form-responses/*/run-action", ("quick_forms", "workflows")),
    Door("api/webhooks", ("outgoing_webhooks",)),
    Door("api/public", ("custom_portals",)),
    # The same for AI apps: how they sign in, and their upload links.
    Door("api/identity", ("mcp",)),
    Door("api/.well-known", ("mcp",)),
    Door(".well-known", ("mcp",)),
    Door("api/evidences/upload", ("mcp",)),
    # Until .env switches single sign-on on. Then only the addresses in SSO open. The app needs no
    # other one, so the rest stays shut.
    Door("api/iam/sso/redirect", for_sso=SSO),
    Door("api/accounts", for_sso=SSO),
    Door("api/_allauth/*/v1/auth/provider"),
    Door("api/_allauth/*/v1/account/providers"),
    # Until guard has rules for the DORA register.
    Door("api/entities/generate_dora_roi"),
    # Until a decision opens them. Upstream has no module switch for these.
    Door("api/integrations"),
    Door("api/scim"),
    Door("api/schema"),
)

IMPORTS = (
    "api/data-wizard/load-file",
    "api/data-wizard/mapping/import",
    "api/chat/sessions/*/import",
    "api/chat/sessions/*/message",
)

# An address that is encoded more often than this has no honest reading.
_MAX_DECODES = 5
_NO_READING = Door("")


def is_shut(path: str, method: str = "GET") -> bool:
    """No entry depends on the method so far."""
    return any(
        _is_shut_now(door) and not _is_open_for_sso(door, parts)
        for door, parts in _doors_at(path)
    )


def door_at(path: str) -> Door | None:
    """The entry for this address, whether it is shut at the moment or not."""
    return next((door for door, _ in _doors_at(path)), None)


def can_be_open(door: Door) -> bool:
    """Does the present profile let anybody through here? The start check asks this, so it needs
    no database."""
    modules_are_on = profile.MODULES_ON.issuperset(door.opens_with)
    return (
        door.open_for_one_person
        or (bool(door.opens_with) and modules_are_on)
        or (bool(door.for_sso) and profile.SSO_ON)
    )


def is_import_door(path: str) -> bool:
    return any(
        _fits(address, parts)
        for parts in _readings(path)
        if parts is not None
        for address in IMPORTS
    )


def is_sso(path: str) -> bool:
    return any(
        _fits(address, parts)
        for parts in _readings(path)
        if parts is not None
        for address in SSO
    )


def _doors_at(path: str):
    for parts in _readings(path):
        if parts is None:
            yield _NO_READING, []
        else:
            yield from ((door, parts) for door in SHUT if _fits(door.address, parts))


def _is_open_for_sso(door: Door, parts: list[str]) -> bool:
    return profile.SSO_ON and any(_fits(address, parts) for address in door.for_sso)


def _is_shut_now(door: Door) -> bool:
    if door.open_for_one_person:
        return _a_second_person_has_an_account()
    return bool(door.for_sso) or not can_be_open(door)


def _readings(path: str):
    """The parts of the address, in each way that a server on the way could read it."""
    for _ in range(_MAX_DECODES):
        parts = [
            part
            for part in path.replace("\\", "/").casefold().split("/")
            if part not in ("", ".")
        ]
        yield parts
        if ".." in parts:
            resolved: list[str] = []
            for part in parts:
                if part == "..":
                    del resolved[-1:]
                else:
                    resolved.append(part)
            yield resolved
        decoded = unquote(path)
        if decoded == path:
            return
        path = decoded
    yield None


def _fits(address: str, parts: list[str]) -> bool:
    """`export` also stands for `export.json`: upstream answers at both."""
    wanted = address.split("/")
    return len(parts) >= len(wanted) and all(
        want in ("*", part) or part.startswith(want + ".")
        for want, part in zip(wanted, parts)
    )


def _a_second_person_has_an_account() -> bool:
    administrators = upstream.User.get_admin_users().values("pk")
    others = upstream.User.objects.filter(is_active=True).exclude(pk__in=administrators)
    return others.exists()
