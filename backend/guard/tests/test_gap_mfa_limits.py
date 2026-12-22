"""AD-4: wrong codes are counted for the person, at the sign-in and at the set-up, with the cache
that the delivered settings use and over all web processes."""

# ruff: noqa: F811

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest
from allauth.mfa.models import Authenticator
from ciso_assistant import settings as upstream_settings
from django.conf import settings as active
from django.core.cache import cache
from django.test import RequestFactory

from guard.tests.test_mfa import (  # noqa: F401
    PASSWORD,
    Browser,
    as_delivered,
    code_for,
    key_file,
    person,
)

pytestmark = pytest.mark.django_db

BACKEND = Path(__file__).resolve().parents[2]
WRONG = "000000"
LIMIT = 5  # "5/5m/key" in LOGIN_FAILED_RATE_LIMIT


@pytest.fixture(autouse=True)
def fresh_limits():
    cache.clear()
    yield
    cache.clear()


def from_address(browser, number):
    """Each request comes from another place, so only the count for the person is left."""
    browser.headers["X-Forwarded-For"] = f"203.0.113.{number}"
    return browser


def reasons(answer):
    return [error["code"] for error in answer.json().get("errors", [])]


def waiting(person, number):
    browser = from_address(Browser(), number)
    assert browser.sign_in(person) == 401
    return browser


@pytest.fixture
def secret(person, autocommit_hooks):
    browser = from_address(Browser(), 250)
    assert browser.sign_in(person) == 200
    secret, answer = browser.set_up()
    assert answer.status_code == 200
    # The code of the set-up counts as used for a moment.
    codes = browser.ask("GET", "account/authenticators/recovery-codes").json()
    return codes["data"]["unused_codes"]


def test_the_limits_are_switched_on():
    assert active.ACCOUNT_RATE_LIMITS["login_failed"] == "10/m/ip,5/5m/key"


@pytest.mark.parametrize(
    "address", ["auth/2fa/authenticate", "auth/2fa/reauthenticate"]
)
def test_after_five_wrong_codes_the_right_one_is_refused_too(person, secret, address):
    signed_in = from_address(Browser(), 251)
    assert signed_in.sign_in(person, code=secret.pop()) == 200
    for number in range(LIMIT):
        browser = signed_in if "reauth" in address else waiting(person, number)
        answer = from_address(browser, number).ask("POST", address, code=WRONG)
        assert reasons(answer) == ["incorrect_code"]

    # A new sign-in, another place and the other address change nothing.
    for browser, where in (
        (waiting(person, 90), "auth/2fa/authenticate"),
        (from_address(signed_in, 91), "auth/2fa/reauthenticate"),
    ):
        answer = browser.ask("POST", where, code=secret[-1])
        assert answer.status_code == 400
        assert reasons(answer) == ["too_many_login_attempts"]
        assert "Authorization" not in browser.headers or browser is signed_in


def test_wrong_codes_at_the_set_up_are_counted_as_well(person, autocommit_hooks):
    browser = from_address(Browser(), 1)
    assert browser.sign_in(person) == 200
    browser.ask("POST", "auth/reauthenticate", password=PASSWORD)
    address = "account/authenticators/totp"
    secret = browser.ask("GET", address).json()["meta"]["secret"]
    for number in range(LIMIT):
        answer = from_address(browser, number).ask("POST", address, code=WRONG)
        assert reasons(answer) == ["incorrect_code"]
    answer = from_address(browser, 90).ask("POST", address, code=code_for(secret))
    assert reasons(answer) == ["rate_limited"]
    assert not Authenticator.objects.exists()

    cache.clear()  # five minutes later
    assert browser.ask("POST", address, code=code_for(secret)).status_code == 200
    assert browser.sees_folders()


def test_wrong_codes_from_one_place_are_counted_over_all_people(django_user_model):
    from allauth.core import context
    from allauth.mfa.base.internal.flows import check_rate_limit
    from django.core.exceptions import ValidationError

    request = RequestFactory().post("/", headers={"X-Forwarded-For": "203.0.113.7"})
    with context.request_context(request):
        for number in range(10):
            check_rate_limit(django_user_model(email=f"p{number}@tests.local"))
        with pytest.raises(ValidationError):
            check_rate_limit(django_user_model(email="other@tests.local"))


def test_no_code_is_accepted_while_the_shared_cache_is_away(person, secret, settings):
    browser = waiting(person, 1)
    settings.CACHES = {
        "default": upstream_settings._memcached_cache("unix:/nonexistent/m.sock")
    }
    answer = browser.ask("POST", "auth/2fa/authenticate", code=secret[-1])
    assert reasons(answer) == ["too_many_login_attempts"]
    assert "Authorization" not in browser.headers


# Several web processes

# What one web process does with one wrong code. The person does not have to be in a database.
ONE_TRY = """
import json, sys
import django
django.setup()
from allauth.core import context
from allauth.mfa.base.internal.flows import check_rate_limit
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import RequestFactory

user = get_user_model()(pk=sys.argv[1])
said = []
for number in range(int(sys.argv[2])):
    place = {"X-Forwarded-For": f"198.51.{sys.argv[3]}.{number}"}
    with context.request_context(RequestFactory().post("/", headers=place)):
        try:
            check_rate_limit(user)
            said.append("counted")
        except ValidationError:
            said.append("refused")
print("SAID" + json.dumps(said))
"""


@pytest.mark.skipif(
    not Path(os.environ.get("GUARD_TEST_MEMCACHED", "/none")).exists(),
    reason="GUARD_TEST_MEMCACHED names no socket of a memcached",
)
def test_all_web_processes_count_together(person):
    """The delivered stack: guard.settings, ENABLE_MEMCACHED and a memcached on a socket."""
    env = {
        **os.environ,
        "DJANGO_SETTINGS_MODULE": "guard.settings",
        "ENABLE_MEMCACHED": "True",
        "MEMCACHED_LOCATION": f"unix:{os.environ['GUARD_TEST_MEMCACHED']}",
    }
    processes = [
        subprocess.Popen(
            [sys.executable, "-c", ONE_TRY, str(person.pk), "4", str(number)],
            cwd=BACKEND,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        for number in range(3)
    ]
    said = []
    for process in processes:
        out, err = process.communicate(timeout=120)
        assert process.returncode == 0, err[-2000:]
        said += json.loads(out.rsplit("SAID", 1)[1])
    assert (said.count("counted"), said.count("refused")) == (LIMIT, 12 - LIMIT)
