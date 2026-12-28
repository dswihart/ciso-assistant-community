"""Upstream's settings plus guard (AD-1).

The image names this module for web, worker and every manage.py call. It has to be called
`<package>.settings`, because upstream looks it up by that name.
"""

import os
from pathlib import Path
from urllib.parse import urlsplit

# Before upstream reads it: debug mode is off, whatever the host says.
os.environ["DJANGO_DEBUG"] = "False"

# Web, worker and each command typed by hand use one key (AD-17). Upstream makes up a new one for
# every process that is given none. Its startup.sh writes this file at the first start.
_key_file = Path(__file__).resolve().parent.parent / "db" / "django_secret_key"
_key = os.environ.pop("DJANGO_SECRET_KEY", "")
if not _key and _key_file.is_file():
    _key = _key_file.read_text().strip()
if _key:
    os.environ["DJANGO_SECRET_KEY"] = _key

from ciso_assistant.settings import *  # noqa: E402, F403

from guard.policy.modes import RULES as _RULES  # noqa: E402

INSTALLED_APPS = [*INSTALLED_APPS, "guard.apps.GuardConfig"]  # noqa: F405
MIDDLEWARE = [
    "guard.middleware.ShutAddresses",
    "guard.middleware.PublicAddress",
    *MIDDLEWARE,  # noqa: F405
]
REST_FRAMEWORK = {
    **REST_FRAMEWORK,  # noqa: F405
    "DEFAULT_AUTHENTICATION_CLASSES": ["guard.policy.who.PersonWithSecondFactor"],
}
MFA_ADAPTER = "guard.mfa.GuardMFAAdapter"
HEADLESS_TOKEN_STRATEGY = "guard.mfa.GuardTokenStrategy"

# Single sign-on. guard/policy/identity.py decides which account it is. Only the present address of
# the account counts.
SOCIALACCOUNT_ADAPTER = "guard.policy.provider.GuardSocialAccountAdapter"
SOCIALACCOUNT_EMAIL_AUTHENTICATION = False
SOCIALACCOUNT_EMAIL_AUTHENTICATION_AUTO_CONNECT = False
SOCIALACCOUNT_PROVIDERS = {
    name: {**values, "EMAIL_AUTHENTICATION": False}
    for name, values in SOCIALACCOUNT_PROVIDERS.items()  # noqa: F405
}

# The name in APP_URL. Addresses for the identity provider are made with it (guard.middleware).
_public = urlsplit(CISO_ASSISTANT_URL)  # noqa: F405
ALLOWED_HOSTS = [*ALLOWED_HOSTS, _public.hostname]  # noqa: F405
SESSION_COOKIE_SECURE = _public.scheme == "https"

# Upstream's own hook for more addresses. The first ones stand below /api/guard/, the second ones
# in front of upstream's callbacks for single sign-on.
MODULES = {  # noqa: F405
    **MODULES,  # noqa: F405
    "guard": {"path": "guard/", "module": "guard.urls"},
    "guard_sso": {"path": "", "module": "guard.sso_urls"},
}

# The environment gives text, Django calculates with it.
for _database in DATABASES.values():  # noqa: F405
    if "CONN_MAX_AGE" in _database:
        _database["CONN_MAX_AGE"] = int(_database["CONN_MAX_AGE"])

# The mode of each rule: off, report or enforce, see guard/policy/modes.py. To change one, add a line
# below this one and start the app again:
#   GUARD_RULES["guard.locked_audit"] = "enforce"
GUARD_RULES = dict.fromkeys(_RULES, "report")

# Repairs of what upstream answers: guard/policy/costs.py and guard/policy/small_repairs.py. Without
# its name one is off, and upstream's answer is back.
GUARD_REPAIRS = ("large_costs", "export_currency", "tier_search", "import_cents")

# True only in settings_upstream_tests: a refusal is logged as guard.would_refuse and let through.
GUARD_REPORT_ONLY = False
