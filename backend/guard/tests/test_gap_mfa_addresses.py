"""AD-4: what every address of the sign-in pages (allauth headless) answers to somebody who has
not shown a second factor. The addresses come from the URL configuration, so a new one is asked
too."""

# ruff: noqa: F811

import json

import pytest
from allauth.account.internal.flows.login import (
    _AUTHENTICATION_METHODS_USER_SESSION_KEY,
    AUTHENTICATION_METHODS_SESSION_KEY,
)
from allauth.mfa.models import Authenticator
from django.apps import apps
from django.contrib.auth import BACKEND_SESSION_KEY, HASH_SESSION_KEY, SESSION_KEY
from django.contrib.sessions.backends.db import SessionStore
from django.contrib.sessions.models import Session
from django.core.cache import cache
from django.db import connection
from django.test import Client
from knox.models import AuthToken

from guard import mfa, upstream
from guard.tests.test_mfa import (  # noqa: F401
    PASSWORD,
    SECRET,
    SEED,
    administrator,
    as_delivered,
    assert_refused,
    client_with,
    give,
    key_file,
    no_log,
)
from iam.sso.models import SSOSettings

pytestmark = pytest.mark.django_db

START = "/api/_allauth/"
METHODS = "GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"

# The parts of the sign-in pages that are mounted, for the app and for the browser client.
KNOWN = {
    "config",
    "auth/session",
    "auth/login",
    "auth/signup",
    "auth/reauthenticate",
    "auth/reauthenticate/code/request",
    "auth/reauthenticate/code/confirm",
    "auth/reauthenticate/code/resend",
    "auth/code/confirm",
    "auth/password/request",
    "auth/password/reset",
    "auth/email/verify",
    "auth/email/verify/resend",
    "auth/phone/verify",
    "auth/phone/verify/resend",
    "auth/provider/signup",
    "auth/provider/redirect",
    "auth/provider/token",
    "auth/2fa/authenticate",
    "auth/2fa/reauthenticate",
    "auth/webauthn/authenticate",
    "auth/webauthn/reauthenticate",
    "account/password/change",
    "account/email",
    "account/phone",
    "account/providers",
    "account/authenticators",
    "account/authenticators/totp",
    "account/authenticators/recovery-codes",
    "account/authenticators/webauthn",
}


def addresses():
    """Each address below /api/_allauth/. A stand-in of upstream takes any word as a part."""
    found = {address for address, _ in upstream.routes() if address.startswith(START)}
    return sorted(address for address in found if "/x" not in address)


def test_every_address_of_the_sign_in_pages_is_known():
    """A new one has to be read before it goes on this list."""
    app = {f"{START}app/v1/{part}" for part in KNOWN | {"tokens/refresh"}}
    browser = {f"{START}browser/v1/{part}" for part in KNOWN}
    assert set(addresses()) == app | browser


def session_of(user):
    """What the sign-in pages store for somebody who gave the password only."""
    session = SessionStore()
    session[SESSION_KEY] = str(user.pk)
    session[BACKEND_SESSION_KEY] = "iam.auth_backends.LocalLoginBackend"
    session[HASH_SESSION_KEY] = user.get_session_auth_hash()
    session[AUTHENTICATION_METHODS_SESSION_KEY] = [
        {"method": "password", "at": 0, "email": user.email}
    ]
    session[_AUTHENTICATION_METHODS_USER_SESSION_KEY] = str(user.pk)
    session.save()
    return session.session_key


def waiting_for_the_code(user):
    answer = Client().post(
        f"{START}app/v1/auth/login",
        {"email": user.email, "password": PASSWORD},
        content_type="application/json",
    )
    assert answer.status_code == 401
    return answer.json()["meta"]["session_token"]


def everything():
    """All stored rows but the sessions and tokens themselves."""
    rows = {}
    with connection.cursor() as cursor:
        for model in apps.get_models():
            if model in (Session, AuthToken) or not model._meta.managed:
                continue
            columns = [
                field.column
                for field in model._meta.concrete_fields
                if field.column != "last_login"
            ]
            names = ", ".join(map(connection.ops.quote_name, columns))
            table = connection.ops.quote_name(model._meta.db_table)
            cursor.execute(f"SELECT {names} FROM {table}")
            rows[model._meta.label] = sorted(map(repr, cursor.fetchall()))
    return rows


def data_for(user, factor):
    """Every field that one of the addresses reads, so that no request ends at a missing one."""
    return {
        "email": user.email,
        "password": PASSWORD,
        "current_password": PASSWORD,
        "new_password": "another-strong-password-2",
        "code": "000000",
        "key": "nonsense",
        "phone": "+34600000000",
        "name": "renamed",
        "id": factor and factor.pk,
        "authenticators": [factor.pk] if factor else [],
        "credential": {},
        "provider": "openid_connect",
        "process": "login",
        "callback_url": "/",
        "token": {"client_id": "x", "id_token": "x"},
        "account": "x",
        "refresh_token": "nonsense",
    }


@pytest.mark.parametrize("who_asks", ["visitor", "waiting", "password only"])
@pytest.mark.parametrize("has_factor", [True, False])
def test_no_address_gives_anything_away_or_changes_anything(
    administrator, who_asks, has_factor, no_log
):
    """`waiting` has given the password and still owes the code. `password only` is a session that
    was never asked for one."""
    if who_asks == "waiting" and not has_factor:
        pytest.skip("Nobody waits for a code without a second factor.")
    key = None
    if has_factor:
        adapter = mfa.GuardMFAAdapter()
        give(administrator, "totp", secret=adapter.encrypt(SECRET))
        give(administrator, "recovery_codes", seed=adapter.encrypt(SEED), used_mask=0)
        key = give(administrator, "webauthn", name="key", credential={})
    SSOSettings.objects.get()  # upstream stores its default values at the first question
    before = everything()
    data = json.dumps(data_for(administrator, key))
    tokens, answers = set(), {}

    for address in addresses():
        for method in METHODS:
            cache.clear()  # no answer may come from the rate limit
            client = Client(raise_request_exception=False)
            headers = {}
            if who_asks != "visitor":
                session = (
                    waiting_for_the_code if who_asks == "waiting" else session_of
                )(administrator)
                client.cookies["sessionid"] = session
                headers["X-Session-Token"] = session
            answer = client.generic(
                method, address, data, content_type="application/json", headers=headers
            )
            answers[method, address] = answer.status_code
            text = answer.content.decode()
            assert SECRET not in text and SEED not in text, address
            if "access_token" in text:
                tokens.add((method, address))
                assert_refused(
                    client_with(answer.json()["meta"]["access_token"]).get(
                        "/api/folders/"
                    )
                )
        assert Authenticator.objects.count() == 3 * has_factor, address

    print(*sorted(answers.items(), key=lambda item: item[0][::-1]), sep="\n")
    after = everything()
    changed = {
        name: set(after[name]) ^ set(before[name])
        for name in after
        if after[name] != before[name]
    }
    if ("POST", f"{START}app/v1/auth/login") in tokens:
        changed.pop("auditlog.LogEntry", None)  # the time of the sign-in
    assert changed == {}
    # The password alone gives a token only to a person who has no second factor yet, and the API
    # refuses that token until there is one.
    login = {("POST", f"{START}app/v1/auth/login")}
    assert tokens == (login if who_asks == "visitor" and not has_factor else set())


def test_the_snapshot_notices_a_change(administrator):
    before = everything()
    give(administrator, "totp")
    assert everything() != before


ENDINGS = "/", ".json", "?format=json"


@pytest.mark.parametrize("ending", ENDINGS)
def test_other_spellings_of_these_addresses_give_no_token_either(
    administrator, ending, no_log
):
    give(administrator, "totp", secret=SECRET)
    data = json.dumps(data_for(administrator, None))
    for address in addresses():
        for written in address + ending, address.upper() + ending:
            for method in METHODS:
                cache.clear()
                client = Client(raise_request_exception=False)
                answer = client.generic(
                    method, written, data, content_type="application/json"
                )
                assert "access_token" not in answer.content.decode(), written
    assert Authenticator.objects.count() == 1
    assert not AuthToken.objects.exists()
