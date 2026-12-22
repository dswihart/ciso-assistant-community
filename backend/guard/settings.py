"""Upstream's settings plus guard (AD-1).

The image names this module for web, worker and every manage.py call. It has to be called
`<package>.settings`, because upstream looks it up by that name.
"""

import os
from pathlib import Path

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

INSTALLED_APPS = [*INSTALLED_APPS, "guard.apps.GuardConfig"]  # noqa: F405
MIDDLEWARE = ["guard.middleware.ShutAddresses", *MIDDLEWARE]  # noqa: F405
REST_FRAMEWORK = {
    **REST_FRAMEWORK,  # noqa: F405
    "DEFAULT_AUTHENTICATION_CLASSES": ["guard.policy.who.PersonWithSecondFactor"],
}
MFA_ADAPTER = "guard.mfa.GuardMFAAdapter"
HEADLESS_TOKEN_STRATEGY = "guard.mfa.GuardTokenStrategy"

# Upstream's own hook for more addresses. These stand below /api/guard/.
MODULES = {**MODULES, "guard": {"path": "guard/", "module": "guard.urls"}}  # noqa: F405

# The environment gives text, Django calculates with it.
for _database in DATABASES.values():  # noqa: F405
    if "CONN_MAX_AGE" in _database:
        _database["CONN_MAX_AGE"] = int(_database["CONN_MAX_AGE"])

# True only in settings_upstream_tests: a refusal is logged as guard.would_refuse and let through.
GUARD_REPORT_ONLY = False
