"""AD-4: without a second factor nobody gets anywhere in the API.
AD-18: a copy of the database shows no secret of a second factor."""

import base64
import hashlib
import hmac
import json
import logging
import re
import secrets
import struct
import time
from collections import Counter
from datetime import timedelta
from io import StringIO

import pytest
from allauth.core import context
from allauth.idp.oidc.models import Client, Token
from allauth.mfa.models import Authenticator
from allauth.mfa.signals import authenticator_added
from auditlog.models import LogEntry
from cryptography.fernet import Fernet
from django.contrib.auth import get_user_model
from django.contrib.sessions.backends.db import SessionStore
from django.contrib.sessions.models import Session
from django.core.exceptions import ImproperlyConfigured
from django.core.management import CommandError, call_command, load_command_class
from django.db import connection
from django.test import RequestFactory
from django.test.utils import CaptureQueriesContext
from django.urls import get_resolver
from django.utils import timezone
from django.utils.regex_helper import normalize
from knox.models import AuthToken
from rest_framework.request import Request
from rest_framework.routers import APIRootView
from rest_framework.test import APIClient
from structlog.testing import capture_logs

from guard import mfa
from guard.policy import who
from iam.models import PersonalAccessToken, Role, SCIMToken, ServiceAccount

pytestmark = pytest.mark.django_db

PASSWORD = "a-strong-password-1"
SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP"
SEED = "5eed" * 20
SIGN_IN = "/api/_allauth/app/v1/"


@pytest.fixture
def key_file(tmp_path):
    file = tmp_path / "mfa.key"
    file.write_bytes(Fernet.generate_key())
    return file


@pytest.fixture(autouse=True)
def as_delivered(settings, monkeypatch, key_file):
    """No mode is chosen, and the key file is there."""
    monkeypatch.delenv("GUARD_MFA_MODE", raising=False)
    monkeypatch.delenv("GUARD_MFA_KEY_FILE", raising=False)
    settings.GUARD_MFA_MODE = None
    settings.GUARD_MFA_KEY_FILE = str(key_file)


@pytest.fixture
def report_only(settings):
    settings.GUARD_MFA_MODE = "report"


@pytest.fixture
def person():
    return get_user_model().objects.create_user("person@tests.local", PASSWORD)


@pytest.fixture
def administrator():
    return get_user_model().objects.create_superuser("admin@tests.local", PASSWORD)


def give(user, kind, **data):
    return Authenticator.objects.create(user=user, type=kind, data=data)


def client_with(token, scheme="Token"):
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"{scheme} {token}")
    return client


def signed_in(user):
    return client_with(AuthToken.objects.create(user=user)[1])


def access_token(user):
    row, token = AuthToken.objects.create(user=user)
    PersonalAccessToken.objects.create(name="script", auth_token=row)
    return token


def app_token(user=None, client=None):
    """What a connected app shows, or a service account when nobody is named."""
    if client is None:
        client = Client(name="app")
        client.save()
    raw = secrets.token_urlsafe(32)
    token = Token(
        type=Token.Type.ACCESS_TOKEN,
        client=client,
        user=user,
        expires_at=timezone.now() + timedelta(hours=1),
    )
    token.set_value(raw)
    token.save()
    return raw


def service_account_token():
    user = get_user_model().objects.create_user("machine@tests.local")
    client = Client(name="machine", owner=user)
    client.save()
    ServiceAccount.objects.create(
        name="machine", client=client, user=user, role=Role.objects.first()
    )
    return app_token(client=client)


def assert_refused(answer, code="mfa_enrollment_required"):
    assert answer.status_code == 403, answer.content
    assert answer.json()["code"] == code
    assert answer.json()["detail"]


def warnings_in(logs):
    return [entry for entry in logs if entry["event"] == "guard.would_refuse"]


# Who gets in


@pytest.mark.parametrize("name", ["person", "administrator"])
@pytest.mark.parametrize("method", ["get", "post"])
def test_nothing_is_read_or_written_without_a_second_factor(request, name, method):
    client = signed_in(request.getfixturevalue(name))
    for address in "/api/folders/", "/api/iam/users/", "/api/users/":
        answer = client.generic(method, address, "{}", content_type="application/json")
        if answer.status_code != 404:
            assert_refused(answer)
    assert_refused(client.get("/api/folders/"))


def test_recovery_codes_alone_do_not_count(administrator):
    give(administrator, "recovery_codes", seed=SEED, used_mask=0)
    assert_refused(signed_in(administrator).get("/api/folders/"))


@pytest.mark.parametrize("kind", ["totp", "webauthn"])
def test_the_api_is_open_as_long_as_there_is_a_second_factor(administrator, kind):
    factor = give(administrator, kind)
    client = signed_in(administrator)
    assert client.get("/api/folders/").status_code == 200
    factor.delete()
    assert_refused(client.get("/api/folders/"))


@pytest.mark.parametrize(
    "address",
    [
        "/api/iam/current-user/",
        "/api/settings/general/object/",
        "/api/settings/general/default-language/",
        "/api/settings/feature-flags/effective/",
        "/api/csrf/",
    ],
)
def test_the_set_up_page_can_read_what_it_needs_and_not_write_there(person, address):
    client = signed_in(person)
    assert client.get(address).status_code == 200
    for method in "POST", "PUT", "PATCH", "DELETE":
        assert_refused(client.generic(method, address))


@pytest.mark.parametrize(
    "address, status",
    [
        ("/api/iam/session-token/", 200),
        ("/api/iam/revoke-sessions/", 200),
        ("/api/iam/sso/logout-url/", 200),
        ("/api/iam/logout/", 204),
    ],
)
def test_a_person_without_a_second_factor_can_end_a_session(person, address, status):
    assert signed_in(person).post(address).status_code == status


@pytest.mark.parametrize(
    "address",
    [
        "/api/settings/general/",
        "/api/settings/feature-flags/",
        "/api/iam/change-password/",
        "/api/iam/auth-tokens/",
        "/api/settings/sso/",
    ],
)
def test_the_neighbours_of_the_open_addresses_are_closed(administrator, address):
    assert_refused(signed_in(administrator).get(address))


def test_a_visitor_and_an_ended_session_are_sent_to_the_sign_in_page():
    for client in APIClient(), client_with("0" * 64):
        answer = client.get("/api/folders/")
        assert answer.status_code == 401
        assert answer["WWW-Authenticate"] == "Token"
    assert APIClient().get("/api/csrf/").status_code == 200


# Access tokens and machines


ALSO_OPEN_ONES = ["/api/folders/", "/api/iam/current-user/", "/api/iam/session-token/"]


@pytest.mark.parametrize("address", ALSO_OPEN_ONES)
def test_an_access_token_is_refused_also_with_a_second_factor(administrator, address):
    give(administrator, "totp")
    get_user_model().objects.filter(pk=administrator.pk).update(can_use_pat=True)
    client = client_with(access_token(administrator))
    assert_refused(client.post(address), "guard.no_access_tokens")
    assert_refused(client.get(address), "guard.no_access_tokens")


def test_a_token_of_the_user_directory_is_refused(administrator):
    give(administrator, "totp")
    row, token = AuthToken.objects.create(user=administrator)
    SCIMToken.objects.create(auth_token=row)
    assert client_with(token).get("/api/folders/").status_code in (401, 403)


@pytest.mark.parametrize("address", ALSO_OPEN_ONES)
def test_apps_and_service_accounts_are_refused(administrator, address):
    give(administrator, "totp")
    for token in app_token(administrator), service_account_token(), "nonsense":
        for scheme in "Bearer", "bearer":
            answer = client_with(token, scheme).get(address)
            assert_refused(answer, "guard.no_machines")


def test_an_app_token_counts_nowhere_else_in_the_request(administrator):
    give(administrator, "totp")
    address = f"/api/folders/?access_token={app_token(administrator)}"
    assert APIClient().get(address).status_code == 401


# Report only


def test_the_rule_asks_the_database_one_question(administrator):
    """Every request pays for it, and an upstream test counts the questions of one page."""
    give(administrator, "totp")
    request = Request(RequestFactory().get("/api/folders/"))
    token, _ = AuthToken.objects.create(user=administrator)
    with CaptureQueriesContext(connection) as asked:
        assert who._refusal(request, administrator, token) is None
    assert len(asked) == 1


def test_a_session_that_has_just_ended_is_refused(administrator):
    give(administrator, "totp")
    token, _ = AuthToken.objects.create(user=administrator)
    AuthToken.objects.filter(pk=token.pk).delete()
    request = Request(RequestFactory().get("/api/folders/"))
    assert who._refusal(request, administrator, token) == who.NO_SECOND_FACTOR


def test_report_only_lets_people_through_and_writes_it_down(administrator, report_only):
    with capture_logs() as logs:
        answer = signed_in(administrator).get("/api/folders/")
    assert answer.status_code == 200
    (entry,) = warnings_in(logs)
    assert entry["rule"] == "mfa_enrollment_required"
    assert entry["user_id"] == str(administrator.pk)
    assert (entry["method"], entry["route"]) == ("GET", "api/folders/$")
    assert administrator.email not in json.dumps(entry)


def test_report_only_lets_tokens_and_machines_through_too(administrator, report_only):
    give(administrator, "totp")
    get_user_model().objects.filter(pk=administrator.pk).update(can_use_pat=True)
    for client, rule in (
        (client_with(access_token(administrator)), "guard.no_access_tokens"),
        (client_with(app_token(administrator), "Bearer"), "guard.no_machines"),
        (client_with(service_account_token(), "Bearer"), "guard.no_machines"),
    ):
        with capture_logs() as logs:
            answer = client.get("/api/folders/")
        assert answer.status_code == 200, rule
        assert [entry["rule"] for entry in warnings_in(logs)] == [rule]


def test_nothing_is_written_down_for_those_who_may_pass(administrator, report_only):
    client = signed_in(administrator)
    with capture_logs() as logs:
        assert client.get("/api/iam/current-user/").status_code == 200
        give(administrator, "totp")
        assert signed_in(administrator).get("/api/folders/").status_code == 200
    assert warnings_in(logs) == []


@pytest.mark.parametrize(
    "mode", ["enforce", "", "Report", "report ", "off", "0", False]
)
def test_every_other_mode_refuses(person, settings, mode):
    settings.GUARD_MFA_MODE = mode
    assert_refused(signed_in(person).get("/api/folders/"))


def test_the_host_can_choose_the_mode(person, monkeypatch, settings):
    monkeypatch.setenv("GUARD_MFA_MODE", "report")
    assert signed_in(person).get("/api/folders/").status_code == 200
    settings.GUARD_MFA_MODE = "enforce"
    assert_refused(signed_in(person).get("/api/folders/"))


# All addresses


ID = "00000000-0000-0000-0000-000000000001"

# They do not ask guard who is there: they sign somebody in or out, or hold no data.
SIGN_IN_AND_OUT = (
    "/api/_allauth/",
    "/api/accounts/",
    "/api/iam/logout/",
    "/api/iam/logoutall/",
    "/api/iam/sso/redirect/",
    "/i18n/setlang/",
    "/api/i18n/setlang/",
)


def routes():
    """Each view of the app, and addresses with ids in them that could lead to it."""

    def walk(patterns, starts):
        for pattern in patterns:
            # normalize() cannot write out alternatives. The first one has to do.
            regex = re.sub(
                r"\(\?:([^()|]*)\|[^()]*\)", r"\1", pattern.pattern.regex.pattern
            )
            ends = normalize(regex)
            found = {
                (id, format): [
                    start + end % {n: format if n == "format" else id for n in names}
                    for start in addresses
                    for end, names in ends
                ]
                for (id, format), addresses in starts.items()
            }
            if hasattr(pattern, "url_patterns"):
                yield from walk(pattern.url_patterns, found)
            else:
                yield pattern.callback, dict.fromkeys(sum(found.values(), []))

    samples = (ID, "json"), ("1", "json"), ("x", ".json")
    return walk(get_resolver().url_patterns, {sample: ["/"] for sample in samples})


def methods_of(view):
    methods = "get", "post", "put", "patch", "delete"
    actions = getattr(view, "actions", None)
    cls = getattr(view, "cls", None) or getattr(view, "view_class", None)
    if actions:
        return [method for method in methods if method in actions]
    return [method for method in methods if cls is None or hasattr(cls, method)]


@pytest.fixture
def no_log():
    """Thousands of requests, and each one would be written down."""
    logging.disable()
    yield
    logging.disable(logging.NOTSET)


def test_no_address_answers_an_administrator_without_a_second_factor(
    administrator, no_log
):
    client = signed_in(administrator)
    client.raise_request_exception = False

    def answers_of(view, addresses):
        """How the view answers each of its methods, at the first address that leads to it."""
        for address in addresses:
            if address.startswith(SIGN_IN_AND_OUT):
                return ["not asked"]
            found = []
            for method in methods_of(view):
                answer = client.generic(
                    method, address, "{}", content_type="application/json"
                )
                text = b"".join(answer) if answer.streaming else answer.content
                match = answer.wsgi_request.resolver_match
                if answer.status_code == 404 and b'"guard.shut"' in text:
                    found.append("shut")
                elif match is None or match.func is not view:
                    break
                elif answer.status_code == 403 and b'"mfa_enrollment_required"' in text:
                    found.append("refused")
                else:
                    found.append(address)
            else:
                return found
        # Several routers offer a list of their addresses at /api/. The first one answers.
        is_list = getattr(view, "cls", None) is APIRootView
        return ["hidden list" if is_list else f"nothing leads to {min(addresses)}"]

    answers = Counter()
    for view, addresses in routes():
        answers.update(answers_of(view, addresses))
    print(*answers.items(), sep="\n")
    assert answers.pop("refused") > 4000
    for expected in "shut", "not asked", "hidden list":
        assert answers.pop(expected) > 0
    # guard/api.py stands in front of this view of upstream.
    assert answers.pop("nothing leads to /api/settings/sso/info/") == 1
    assert set(answers) == who.OPEN_TO_READ | who.OPEN - {"/api/iam/logout/"}


# The key file


def test_a_secret_is_unreadable_and_comes_back():
    adapter = mfa.GuardMFAAdapter()
    stored = adapter.encrypt(SECRET)
    assert SECRET not in stored
    assert base64.b64encode(SECRET.encode()).decode() not in stored
    assert adapter.encrypt(SECRET) != stored
    assert adapter.decrypt(stored) == SECRET


def test_a_secret_from_before_guard_is_still_read():
    assert mfa.GuardMFAAdapter().decrypt(SECRET) == SECRET


def test_a_key_from_openssl_fits_too(key_file):
    key_file.write_text(base64.b64encode(b"\xfb\xff" * 16).decode() + "\n")
    adapter = mfa.GuardMFAAdapter()
    assert adapter.decrypt(adapter.encrypt(SECRET)) == SECRET


@pytest.fixture(params=["not set", "missing", "a folder", "empty", "short", "no key"])
def break_key(request, settings, key_file):
    def now():
        if request.param == "not set":
            settings.GUARD_MFA_KEY_FILE = None
            return
        good = key_file.read_text()
        key_file.unlink()
        if request.param == "a folder":
            key_file.mkdir()
        elif request.param != "missing":
            words = {"empty": "", "short": good[:20], "no key": "not a key, " * 4}
            key_file.write_text(words[request.param])

    return now


def test_without_its_key_guard_stores_and_opens_nothing(key_file, break_key):
    adapter = mfa.GuardMFAAdapter()
    stored, good = adapter.encrypt(SECRET), key_file.read_text()
    break_key()
    there = key_file.exists()

    for action in (lambda: adapter.encrypt(SECRET), lambda: adapter.decrypt(stored)):
        with pytest.raises(ImproperlyConfigured) as error:
            action()
        assert "GUARD_MFA_KEY_FILE" in str(error.value)
        assert SECRET not in str(error.value) and good[:20] not in str(error.value)
    assert key_file.exists() is there, "guard must never make a key by itself"
    assert list(mfa.problems()) == [str(error.value)]


def test_another_key_is_noticed_and_the_right_one_still_works(key_file):
    adapter = mfa.GuardMFAAdapter()
    stored, good = adapter.encrypt(SECRET), key_file.read_bytes()
    key_file.write_bytes(Fernet.generate_key())
    with pytest.raises(ImproperlyConfigured, match="another key"):
        adapter.decrypt(stored)
    key_file.write_bytes(good)
    assert adapter.decrypt(stored) == SECRET


def test_the_start_check_is_content_with_a_good_key():
    assert list(mfa.problems()) == []


# Setting up and signing in, through the addresses that the app's own pages use


def code_for(secret):
    """RFC 6238, written out here so that allauth does not check itself."""
    while time.time() % 30 > 27:
        time.sleep(0.5)
    counter = struct.pack(">Q", int(time.time()) // 30)
    digest = hmac.new(base64.b32decode(secret), counter, hashlib.sha1).digest()
    start = digest[-1] & 15
    number = struct.unpack(">I", digest[start : start + 4])[0] & 0x7FFFFFFF
    return f"{number % 10**6:06}"


class Browser:
    """Keeps the two tokens that the app's own frontend keeps."""

    def __init__(self):
        self.client = APIClient(raise_request_exception=False)
        self.headers = {}

    def ask(self, method, address, **data):
        answer = self.client.generic(
            method,
            address if address.startswith("/") else SIGN_IN + address,
            json.dumps(data),
            content_type="application/json",
            headers=self.headers,
        )
        if answer.headers.get("Content-Type") == "application/json":
            meta = answer.json().get("meta", {})
            if "session_token" in meta:
                self.headers["X-Session-Token"] = meta["session_token"]
            if "access_token" in meta:
                self.headers["Authorization"] = f"Token {meta['access_token']}"
        return answer

    def sign_in(self, user, **code):
        answer = self.ask("POST", "auth/login", email=user.email, password=PASSWORD)
        if code:
            assert answer.status_code == 401 and "Authorization" not in self.headers
            answer = self.ask("POST", "auth/2fa/authenticate", **code)
        return answer.status_code

    def set_up(self):
        self.ask("POST", "auth/reauthenticate", password=PASSWORD)
        new = self.ask("GET", "account/authenticators/totp").json()
        secret = new["meta"]["secret"]
        return secret, self.ask(
            "POST", "account/authenticators/totp", code=code_for(secret)
        )

    def sees_folders(self):
        return self.ask("GET", "/api/folders/").status_code == 200


def everything_stored():
    rows = [
        json.dumps(data)
        for data in Authenticator.objects.values_list("data", flat=True)
    ]
    return rows + [json.dumps(row.get_decoded()) for row in Session.objects.all()]


def test_a_person_sets_up_an_app_and_signs_in_with_its_code(person, autocommit_hooks):
    browser = Browser()
    assert browser.sign_in(person) == 200
    assert not browser.sees_folders()
    secret, answer = browser.set_up()
    assert answer.status_code == 200
    assert browser.sees_folders()

    codes = browser.ask("GET", "account/authenticators/recovery-codes").json()
    recovery_code = codes["data"]["unused_codes"][0]
    for text in everything_stored():
        assert secret not in text and recovery_code not in text

    assert Browser().sign_in(person, code="12345") == 400
    for code, first, second in (
        (code_for(secret), 200, 400),
        (recovery_code, 200, 400),
    ):
        again = Browser()
        assert again.sign_in(person, code=code) == first
        assert again.sees_folders()
        assert Browser().sign_in(person, code=code) == second


def test_older_sign_ins_end_with_the_first_second_factor(
    person, administrator, autocommit_hooks
):
    browser, older, other = Browser(), Browser(), Browser()
    for each, user in (older, person), (browser, person), (other, administrator):
        assert each.sign_in(user) == 200

    assert browser.set_up()[1].status_code == 200

    assert browser.sees_folders()
    assert browser.ask("GET", "auth/session").status_code == 200
    assert older.ask("GET", "/api/iam/current-user/").status_code == 401
    assert older.ask("GET", "auth/session").status_code in (401, 410)
    assert other.ask("GET", "/api/iam/current-user/").status_code == 200
    assert other.ask("GET", "auth/session").status_code == 200


def test_another_second_factor_ends_nothing(person):
    give(person, "totp")
    client = signed_in(person)
    request = RequestFactory().post("/")
    request.session = SessionStore()
    for kind in "webauthn", "recovery_codes":
        authenticator_added.send(
            sender=Authenticator,
            request=request,
            user=person,
            authenticator=give(person, kind),
        )
    assert client.get("/api/folders/").status_code == 200


def test_a_set_up_without_the_key_file_changes_nothing(person, key_file):
    browser = Browser()
    assert browser.sign_in(person) == 200
    key_file.unlink()
    assert browser.set_up()[1].status_code == 500
    assert not Authenticator.objects.exists()

    give(person, "totp", secret=SECRET)
    old = give(person, "recovery_codes", seed=SEED, used_mask=0)
    answer = browser.ask("POST", "account/authenticators/recovery-codes")
    assert answer.status_code in (401, 500)
    assert Authenticator.objects.filter(pk=old.pk).exists()


@pytest.mark.parametrize("mode, asks", [("enforce", True), ("report", False)])
def test_single_sign_on_does_not_replace_the_second_factor(
    person, settings, mode, asks
):
    settings.GUARD_MFA_MODE = mode
    give(person, "totp")
    request = RequestFactory().post("/")
    request.session = SessionStore()
    request.session["account_authentication_methods"] = [
        {"method": "socialaccount", "at": 0}
    ]
    request.session["account_authentication_methods_user"] = str(person.pk)
    with context.request_context(request):
        assert mfa.GuardMFAAdapter().is_mfa_enabled(person, ["totp"]) is asks


# manage.py encrypt_mfa_secrets


def run(command, *args):
    out = StringIO()
    call_command(command, *args, stdout=out)
    return out.getvalue()


def stored():
    return dict(Authenticator.objects.values_list("pk", "data"))


@pytest.fixture
def plain(person, administrator):
    """Second factors as upstream stores them."""
    return {
        "app": give(person, "totp", secret=SECRET),
        "codes": give(person, "recovery_codes", seed=SEED, used_mask=5, viewed_at=1.5),
        "old codes": give(
            administrator, "recovery_codes", migrated_codes=["11111111", "22222222"]
        ),
        "key": give(administrator, "webauthn", name="key", credential={"id": "x"}),
    }


def test_secrets_from_before_are_encrypted_once(plain, person):
    before = {name: row.wrap() for name, row in plain.items()}
    codes = before["codes"].get_unused_codes()

    assert run("encrypt_mfa_secrets").startswith("OK ")

    after = stored()
    text = json.dumps(after)
    assert not any(word in text for word in (SECRET, SEED, "11111111", "22222222"))
    for row in plain.values():
        row.refresh_from_db()
    assert plain["app"].wrap().validate_code(code_for(SECRET))
    assert plain["codes"].wrap().get_unused_codes() == codes
    assert plain["codes"].data["used_mask"] == 5
    assert plain["codes"].data["viewed_at"] == 1.5
    assert plain["old codes"].wrap().get_unused_codes() == ["11111111", "22222222"]
    assert plain["key"].data == {"name": "key", "credential": {"id": "x"}}

    assert run("encrypt_mfa_secrets").startswith("OK ")
    assert stored() == after


def test_the_check_changes_nothing_and_says_ok_or_fail(plain, key_file):
    def check():
        out = StringIO()
        try:
            call_command("encrypt_mfa_secrets", "--check", stdout=out)
        except SystemExit as end:
            return end.code, out.getvalue()
        return 0, out.getvalue()

    before = stored()
    code, said = check()
    assert code == 1 and said.startswith("FAIL ") and "encrypt_mfa_secrets" in said
    assert stored() == before

    run("encrypt_mfa_secrets")
    code, said = check()
    assert code == 0 and said.startswith("OK ")

    key_file.write_bytes(Fernet.generate_key())
    code, said = check()
    assert code == 1 and said.startswith("FAIL ") and "another key" in said

    key_file.unlink()
    code, said = check()
    assert code == 1 and said.startswith("FAIL ") and "GUARD_MFA_KEY_FILE" in said


def test_nothing_is_encrypted_with_a_key_that_does_not_fit(plain, key_file):
    plain["app"].data = {"secret": mfa.GuardMFAAdapter().encrypt(SECRET)}
    plain["app"].save()
    before = stored()
    key_file.write_bytes(Fernet.generate_key())
    with pytest.raises(CommandError, match="another key.*person@tests.local"):
        run("encrypt_mfa_secrets")
    assert stored() == before


def test_nothing_is_encrypted_without_a_key(plain, break_key):
    before = stored()
    break_key()
    with pytest.raises(CommandError, match="GUARD_MFA_KEY_FILE"):
        run("encrypt_mfa_secrets")
    assert stored() == before


def test_nothing_is_encrypted_for_an_adapter_that_cannot_open_it(plain, settings):
    settings.MFA_ADAPTER = "iam.adapter.MFAAdapter"
    before = stored()
    with pytest.raises(CommandError, match="MFA_ADAPTER"):
        run("encrypt_mfa_secrets")
    assert stored() == before


# manage.py reset_mfa


def signed_in_sessions(user):
    rows = Session.objects.all()
    return [r for r in rows if r.get_decoded().get("_auth_user_id") == str(user.pk)]


def test_reset_takes_everything_and_the_person_starts_again(
    person, administrator, autocommit_hooks
):
    browser, other = Browser(), Browser()
    assert browser.sign_in(person) == other.sign_in(administrator) == 200
    assert browser.set_up()[1].status_code == other.set_up()[1].status_code == 200
    access_token(person)
    app_token(person)
    app_token(administrator)
    assert signed_in_sessions(person)

    said = run("reset_mfa", "PERSON@tests.local")

    assert "person@tests.local" in said
    assert not Authenticator.objects.filter(user=person).exists()
    assert not AuthToken.objects.filter(user=person).exists()
    assert not Token.objects.filter(user=person).exists()
    assert not signed_in_sessions(person)
    assert browser.ask("GET", "/api/iam/current-user/").status_code == 401
    assert browser.ask("GET", "auth/session").status_code in (401, 410)

    assert other.sees_folders()
    assert other.ask("GET", "auth/session").status_code == 200
    assert Token.objects.filter(user=administrator).exists()

    entry = LogEntry.objects.get_for_object(person).get(
        changes__has_key="second_factor"
    )
    assert entry.action == LogEntry.Action.UPDATE
    assert entry.changes == {"second_factor": ["recovery_codes, totp", "none"]}
    assert entry.additional_data["command"] == "reset_mfa"
    assert entry.additional_data["folder_id"]

    again = Browser()
    assert again.sign_in(person) == 200
    assert again.set_up()[1].status_code == 200
    assert again.sees_folders()


def test_reset_works_when_the_key_file_is_lost(person, break_key):
    give(person, "totp", secret=mfa.GuardMFAAdapter().encrypt(SECRET))
    break_key()
    assert load_command_class("guard", "reset_mfa").requires_system_checks == []
    run("reset_mfa", person.email)
    assert not Authenticator.objects.exists()


def test_reset_of_somebody_unknown_says_so(person):
    give(person, "totp")
    with pytest.raises(CommandError, match="nobody@tests.local"):
        run("reset_mfa", "nobody@tests.local")
    assert Authenticator.objects.exists()


def test_there_is_no_reset_without_an_audit_entry(person, monkeypatch):
    def crash(*args, **kwargs):
        raise RuntimeError("the audit log cannot be written")

    give(person, "totp")
    client = signed_in(person)
    monkeypatch.setattr(type(LogEntry.objects), "log_create", crash)
    with pytest.raises(RuntimeError):
        run("reset_mfa", person.email)
    assert Authenticator.objects.exists()
    assert client.get("/api/folders/").status_code == 200
