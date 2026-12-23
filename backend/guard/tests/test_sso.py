"""AD-4 for single sign-on: whose account it is, and that nobody works without a second factor."""

# ruff: noqa: F811

import json
import os
import subprocess
import sys
from pathlib import Path
from urllib.error import URLError
from urllib.parse import parse_qs, urlsplit

import pytest
from allauth.account.models import EmailAddress
from allauth.mfa.models import Authenticator
from allauth.socialaccount.models import SocialAccount
from auditlog.models import LogEntry
from django.contrib.auth import get_user_model
from django.contrib.sessions.models import Session
from django.core.cache import cache
from django.core.management import CommandError, call_command
from django.db import connection
from django.test import Client
from knox.models import AuthToken
from onelogin.saml2.idp_metadata_parser import OneLogin_Saml2_IdPMetadataParser

from global_settings.models import GlobalSettings
from global_settings.utils import clear_feature_flags_cache
from guard import checks, profile
from guard.policy import identity
from guard.tests.sso_provider import (
    APP,
    EMAIL_ID,
    IDP,
    MFA_CONTEXT,
    OTHER_KEY,
    TRANSIENT,
    Answer,
    Oidc,
    Saml,
    pem,
)
from guard.tests.test_mfa import (  # noqa: F401
    PASSWORD,
    SECRET,
    SIGN_IN,
    administrator,
    as_delivered,
    assert_refused,
    client_with,
    code_for,
    give,
    key_file,
    person,
)
from iam.sso.models import SSOSettings

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def switched_on(settings, monkeypatch):
    settings.CISO_ASSISTANT_URL = APP
    settings.HEADLESS_FRONTEND_URLS = {"socialaccount_login_error": f"{APP}/login"}
    settings.ALLOWED_HOSTS = [*settings.ALLOWED_HOSTS, "ciso.example.test"]
    settings.SESSION_COOKIE_SECURE = True
    monkeypatch.setattr(profile, "SSO_ON", True, raising=False)
    accept(monkeypatch)
    cache.clear()
    yield
    cache.clear()
    clear_feature_flags_cache()


def accept(monkeypatch, **values):
    """What .env names as the provider's proof of a second factor."""
    proof = {"amr": (), "acr": (), "context": (), **values}
    monkeypatch.setattr(profile, "SSO_PROOF", proof, raising=False)


def change(**values):
    row = GlobalSettings.objects.get(name="sso")
    row.value.update(values)
    row.save()


def new_accounts():
    row, _ = GlobalSettings.objects.get_or_create(
        name="feature-flags", defaults={"value": {}}
    )
    row.value = {**row.value, "jit_provisioning": True}
    row.save()
    clear_feature_flags_cache()


@pytest.fixture(params=[Oidc, Saml], ids=["oidc", "saml"])
def make(request, monkeypatch):
    return lambda **settings: request.param(monkeypatch, **settings)


@pytest.fixture
def idp(make):
    return make()


@pytest.fixture
def oidc(monkeypatch):
    return lambda **settings: Oidc(monkeypatch, **settings)


@pytest.fixture
def saml(monkeypatch):
    return lambda **settings: Saml(monkeypatch, **settings)


def with_a_phone(user):
    from guard.mfa import GuardMFAAdapter

    give(user, "totp", secret=GuardMFAAdapter().encrypt(SECRET))
    return user


def set_up_a_phone(answer):
    """As the set-up page does it."""
    totp = "account/authenticators/totp"
    secret = answer.ask("GET", totp).json()["meta"]["secret"]
    return Client().post(
        SIGN_IN + totp,
        {"code": code_for(secret)},
        content_type="application/json",
        headers={
            "X-Session-Token": answer.session,
            "Authorization": f"Token {answer.token}",
        },
    )


# A second factor for everybody


def test_guard_asks_for_its_own_second_factor_after_single_sign_on(idp, person):
    with_a_phone(person)
    answer = idp.sign_in()
    assert answer.waits_for_the_code() == ["totp"]
    assert "next=%2Frisk-assessments%3Fpage%3D2" in answer.location
    assert answer.enter("000000").status_code == 400
    assert not AuthToken.objects.exists()

    done = answer.enter(code_for(SECRET))
    assert done.status_code == 200
    token = done.json()["meta"]["access_token"]
    assert client_with(token).get("/api/folders/").status_code == 200


def test_without_a_second_factor_the_api_is_shut_until_one_is_set_up(
    idp, person, autocommit_hooks
):
    person.set_unusable_password()
    person.save()
    answer = idp.sign_in()
    answer.has_to_set_one_up()

    done = set_up_a_phone(answer)
    assert done.status_code == 200, done.content
    assert client_with(answer.token).get("/api/folders/").status_code == 200
    # The page shows the recovery codes at once. There is no password to ask for.
    codes = answer.ask("GET", "account/authenticators/recovery-codes")
    assert codes.status_code == 200, codes.content
    assert len(codes.json()["data"]["unused_codes"]) == 10


def test_a_person_with_a_password_gives_it_once_before_the_first_factor(idp, person):
    answer = idp.sign_in()
    answer.has_to_set_one_up()
    totp = "account/authenticators/totp"
    secret = answer.ask("GET", totp).json()["meta"]["secret"]
    assert answer.ask("POST", totp, {"code": code_for(secret)}).status_code == 401
    assert not Authenticator.objects.exists()


PROVEN = {
    "openid_connect": [
        ({"amr": ("mfa",)}, {"amr": ["pwd", "mfa"]}),
        ({"acr": ("gold",)}, {"acr": "gold"}),
    ],
    "saml": [({"context": (MFA_CONTEXT,)}, {"context": MFA_CONTEXT})],
}


@pytest.mark.parametrize("has_factor", [True, False])
def test_the_providers_own_proof_counts_when_it_is_named(
    idp, person, monkeypatch, has_factor
):
    if has_factor:
        with_a_phone(person)
    for named, said in PROVEN[idp.name]:
        accept(monkeypatch, **named)
        answer = idp.sign_in(**said)
        answer.is_let_in()
        seen = client_with(answer.token).get("/api/guard/second-factor/").json()
        assert seen == {"by": "provider"}


def test_proof_that_is_not_named_or_not_given_does_not_count(idp, person, monkeypatch):
    for named, said in PROVEN[idp.name]:
        accept(monkeypatch)
        idp.sign_in(**said).has_to_set_one_up()
        accept(monkeypatch, **{kind: ("something-else",) for kind in named})
        idp.sign_in(**said).has_to_set_one_up()
        accept(monkeypatch, **named)
        idp.sign_in().has_to_set_one_up()


def test_the_proof_ends_with_the_setting_and_with_the_session(
    oidc, person, monkeypatch
):
    from guard.models import ProviderProof

    accept(monkeypatch, amr=("mfa",))
    answer = oidc().sign_in(amr=["mfa"])
    answer.is_let_in()
    assert ProviderProof.objects.count() == 1
    accept(monkeypatch)
    assert_refused(client_with(answer.token).get("/api/folders/"))
    AuthToken.objects.all().delete()
    assert not ProviderProof.objects.exists()


def test_the_proof_ends_with_the_setting_also_with_a_factor_here(
    oidc, person, monkeypatch
):
    """This session was never asked for the person's own factor, so it is over. The next sign-in
    asks for it."""
    with_a_phone(person)
    accept(monkeypatch, amr=("mfa",))
    idp = oidc()
    answer = idp.sign_in(amr=["mfa"])
    answer.is_let_in()
    accept(monkeypatch)
    for address in "/api/folders/", "/api/iam/current-user/":
        assert client_with(answer.token).get(address).status_code == 401, address
    AuthToken.objects.all().delete()
    assert idp.sign_in(amr=["mfa"]).waits_for_the_code() == ["totp"]


def test_a_factor_that_is_set_up_here_replaces_the_proof(
    oidc, person, monkeypatch, autocommit_hooks
):
    person.set_unusable_password()
    person.save()
    accept(monkeypatch, amr=("mfa",))
    answer = oidc().sign_in(amr=["mfa"])
    assert set_up_a_phone(answer).status_code == 200
    accept(monkeypatch)
    client = client_with(answer.token)
    assert client.get("/api/folders/").status_code == 200
    assert client.get("/api/guard/second-factor/").json() == {"by": "own"}


def test_a_password_sign_in_gets_nothing_from_the_providers_proof(
    oidc, person, monkeypatch
):
    """The proof belongs to one session, not to the person."""
    accept(monkeypatch, amr=("mfa",))
    oidc().sign_in(amr=["mfa"]).is_let_in()
    answer = Client().post(
        f"{SIGN_IN}auth/login",
        {"email": person.email, "password": PASSWORD},
        content_type="application/json",
    )
    token = answer.json()["meta"]["access_token"]
    assert_refused(client_with(token).get("/api/folders/"))


def test_proof_from_userinfo_alone_does_not_count(oidc, person, monkeypatch):
    accept(monkeypatch, amr=("mfa",), acr=("gold",))
    idp = oidc()
    idp.more = {"amr": ["mfa"], "acr": "gold"}
    idp.sign_in().has_to_set_one_up()


def test_the_wanted_level_is_asked_for(oidc, person, monkeypatch):
    accept(monkeypatch, acr=("gold", "platinum"))
    idp = oidc()
    idp.sign_in()
    assert idp.asked["acr_values"] == "gold platinum"


# Signed answers only


def test_an_answer_with_a_wrong_signature_is_refused(idp, person):
    idp.signs_with = OTHER_KEY
    assert idp.sign_in().nobody_got_in() == "failedSSO"
    assert not SocialAccount.objects.exists()


@pytest.mark.parametrize(
    "said",
    [
        {"no_token": True},
        {"wrong_nonce": True},
        {"nonce": None},
        {"aud": "another-app"},
        {"aud": ["ciso", "another-app"], "azp": "another-app"},
        {"iss": "https://other.example.test"},
        {"exp": 1},
        {"exp": None},
        {"iat": None},
    ],
    ids=str,
)
def test_an_id_token_for_somebody_else_is_refused(oidc, person, said):
    assert oidc().sign_in(**said).nobody_got_in() == "failedSSO"


def test_userinfo_of_another_person_is_refused(oidc, person):
    idp = oidc()
    idp.more = {"sub": "person-2"}
    assert idp.sign_in().nobody_got_in() == "failedSSO"


def test_an_assertion_without_a_signature_or_a_question_is_refused(saml, person):
    assert saml().sign_in(unsigned=True).nobody_got_in() == "failedSSO"
    idp = saml(advanced={"reject_idp_initiated_sso": False, "strict": False})
    assert idp.sign_in(unasked=True).nobody_got_in() == "failedSSO"
    assert idp.sign_in(iss="https://other.test").nobody_got_in() == "failedSSO"


@pytest.mark.parametrize("only_assertion_signed", [True, False])
def test_an_assertion_names_the_question_itself(saml, person, only_assertion_signed):
    """Also when the whole answer is signed."""
    said = {"only_assertion_signed": only_assertion_signed}
    saml().sign_in(**said).has_to_set_one_up()
    AuthToken.objects.all().delete()
    answer = saml().sign_in(names_no_question=True, **said)
    assert answer.nobody_got_in() == "failedSSO"


@pytest.mark.parametrize("names_no_question", [True, False])
def test_an_assertion_counts_once_and_in_one_browser(saml, person, names_no_question):
    idp = saml()
    idp.sign_in(only_assertion_signed=True, names_no_question=names_no_question)
    AuthToken.objects.all().delete()
    for browser in idp.browser, Client():
        idp.browser = browser
        again = Answer(idp.same_assertion_for(idp.go()))
        assert again.nobody_got_in() == "failedSSO"


def test_an_answer_works_once(idp, person):
    idp.sign_in().has_to_set_one_up()
    AuthToken.objects.all().delete()
    Answer(idp.deliver()).nobody_got_in()


# Whose account it is


def test_an_address_that_is_not_verified_opens_no_account(make, person):
    idp = make(trust_email_without_verified_claim=True)
    assert idp.sign_in(email_verified=False).nobody_got_in() == "ssoEmailNotVerified"
    assert not SocialAccount.objects.exists()


def test_an_address_without_a_word_about_it_counts_only_when_trusted(make, person):
    refused = make().sign_in(email_verified=None).nobody_got_in()
    assert refused == "ssoEmailVerificationClaimMissing"
    assert not SocialAccount.objects.exists()
    trusted = make(trust_email_without_verified_claim=True)
    trusted.sign_in(email_verified=None).has_to_set_one_up()


def test_the_local_password_stays_when_the_account_is_linked(idp, person):
    EmailAddress.objects.filter(user=person).update(verified=False)
    idp.sign_in().has_to_set_one_up()
    person.refresh_from_db()
    assert person.check_password(PASSWORD)


def test_a_second_identity_with_the_same_address_is_refused(idp, person):
    idp.sign_in().has_to_set_one_up()
    AuthToken.objects.all().delete()
    again = idp.sign_in(sub="person-2")
    assert again.nobody_got_in() == "forkSsoLinkedElsewhere"
    assert SocialAccount.objects.get().uid == "person-1"


def test_a_linked_person_never_moves_to_another_account(idp, person):
    other = get_user_model().objects.create_user("other@tests.local", PASSWORD)
    idp.sign_in().has_to_set_one_up()
    AuthToken.objects.all().delete()
    moved = idp.sign_in(email=other.email)
    assert moved.nobody_got_in() == "forkSsoLinkedElsewhere"
    assert SocialAccount.objects.get().user == person


def test_an_account_with_a_new_owner_does_not_let_the_old_one_in(idp, person):
    idp.sign_in().has_to_set_one_up()
    AuthToken.objects.all().delete()
    person.email = "successor@tests.local"
    person.save()
    assert idp.sign_in().nobody_got_in() == "forkSsoLinkedElsewhere"


def test_an_address_from_before_does_not_open_an_account(idp, person):
    """Only the present address counts."""
    EmailAddress.objects.update_or_create(
        user=person,
        email="person@tests.local",
        defaults={"verified": True, "primary": True},
    )
    get_user_model().objects.filter(pk=person.pk).update(email="successor@tests.local")
    assert idp.sign_in().nobody_got_in() == "UserDoesNotExist"
    assert not SocialAccount.objects.exists()


def test_the_same_id_from_another_provider_is_somebody_else(idp, person):
    idp.sign_in().has_to_set_one_up()
    AuthToken.objects.all().delete()
    link = SocialAccount.objects.get()
    link.extra_data = {**link.extra_data, "guard_issuer": "https://old.example.test"}
    link.save()
    assert idp.sign_in().nobody_got_in() == "forkSsoLinkedElsewhere"

    call_command("unlink_sso", person.email)
    assert not SocialAccount.objects.exists()
    idp.sign_in().has_to_set_one_up()


def test_unlinking_ends_the_sessions_and_knows_the_name(idp, person):
    idp.sign_in().has_to_set_one_up()
    call_command("unlink_sso", all=True)
    assert not SocialAccount.objects.exists() and not AuthToken.objects.exists()
    with pytest.raises(CommandError, match="Nothing was changed"):
        call_command("unlink_sso", "nobody@tests.local")


def test_two_addresses_in_one_answer_are_refused(oidc, saml, person):
    other = get_user_model().objects.create_user("other@tests.local", PASSWORD)
    idp = oidc()
    idp.more = {"email": other.email}
    assert idp.sign_in().nobody_got_in() == "failedSSO"
    idp = saml()
    idp.format = EMAIL_ID
    assert idp.sign_in(sub=other.email).nobody_got_in() == "failedSSO"


@pytest.mark.parametrize("may_make", [False, True])
@pytest.mark.parametrize(
    "stored, said",
    [
        ("person@tests.local", "per\u017fon@tests.local"),
        ("ivy@tests.local", "\u0131vy@tests.local"),
        ("kim@tests.local", "\u212aim@tests.local"),
        ("per\u017fon@tests.local", "person@tests.local"),
    ],
    ids=ascii,
)
def test_an_address_with_other_letters_is_somebody_else(idp, stored, said, may_make):
    """Only the same letters are the same address."""
    User = get_user_model()
    user = User.objects.create_user("somebody@tests.local", PASSWORD)
    # Stored directly, so that the letters stay as they are.
    User.objects.filter(pk=user.pk).update(email=stored)
    if may_make:
        change(jit_provisioning_enabled=True)
        new_accounts()
    people = User.objects.count()
    answer = idp.sign_in(email=said)
    # Either a new account of their own, or nobody gets in.
    if may_make and answer.token:
        assert said.isascii() and User.objects.count() == people + 1
        assert SocialAccount.objects.get().user.email == said
    else:
        answer.nobody_got_in()
        assert not SocialAccount.objects.exists()
        assert User.objects.count() == people


def test_capital_letters_make_no_difference(idp, person):
    idp.sign_in(email="Person@Tests.Local").has_to_set_one_up()
    assert SocialAccount.objects.get().user == person


def test_a_subject_that_changes_each_time_is_refused(saml, person):
    idp = saml()
    idp.format = TRANSIENT
    assert idp.sign_in().nobody_got_in() == "forkSsoSubjectChanges"


def test_nobody_gets_an_account_unless_both_switches_are_on(idp):
    User = get_user_model()
    people = User.objects.count()
    assert idp.sign_in().nobody_got_in() == "UserDoesNotExist"
    change(jit_provisioning_enabled=True)
    assert idp.sign_in().nobody_got_in() == "UserDoesNotExist"
    new_accounts()
    assert idp.sign_in(email_verified=False).nobody_got_in() == "ssoEmailNotVerified"
    assert User.objects.count() == people

    idp.sign_in().has_to_set_one_up()
    assert User.objects.filter(email="person@tests.local").count() == 1
    idp.sign_in().has_to_set_one_up()
    assert User.objects.count() == people + 1


def test_a_person_who_may_not_sign_in_any_more_is_refused(idp, person):
    person.is_active = False
    person.save()
    idp.sign_in().nobody_got_in()


# Switched off


def is_shut(address, method="GET"):
    client = Client(raise_request_exception=False)
    return client.generic(method, address).status_code == 404


ADDRESSES = (
    ("POST", "/api/iam/sso/redirect/"),
    ("GET", "/api/accounts/oidc/openid_connect/login/callback/"),
    ("POST", "/api/accounts/saml/0/acs/"),
    ("GET", "/api/accounts/saml/0/acs/finish/"),
    ("GET", "/api/accounts/saml/0/metadata/"),
    ("GET", "/api/accounts/saml/0/sls/"),
)


@pytest.mark.parametrize("method, address", ADDRESSES)
def test_without_the_switch_in_env_every_address_is_shut(
    saml, monkeypatch, method, address
):
    saml()
    assert not is_shut(address, method)
    monkeypatch.setattr(profile, "SSO_ON", False)
    assert is_shut(address, method)


def test_a_provider_that_is_stored_but_off_lets_nobody_in(idp, person):
    question = idp.go()
    change(is_enabled=False)
    Answer(idp.come_back(question)).nobody_got_in()
    Answer(idp.ask()).nobody_got_in()
    assert not SocialAccount.objects.exists()


@pytest.mark.parametrize("where", ["page", "env"])
def test_switched_off_while_a_person_enters_the_code(idp, person, monkeypatch, where):
    with_a_phone(person)
    answer = idp.sign_in()
    answer.waits_for_the_code()
    if where == "page":
        change(is_enabled=False)
    else:
        monkeypatch.setattr(profile, "SSO_ON", False)
    assert answer.enter(code_for(SECRET)).status_code in (401, 410)
    assert not AuthToken.objects.exists()


def test_the_sign_in_page_offers_it_only_when_both_switches_are_on(oidc, monkeypatch):
    oidc()
    change(auto_login=True)

    def info():
        seen = Client().get("/api/settings/sso/info/").json()
        return seen["is_enabled"], seen["auto_login"]

    assert info() == (True, True)
    monkeypatch.setattr(profile, "SSO_ON", False)
    assert info() == (False, False)


@pytest.mark.parametrize("client", ["app", "browser"])
@pytest.mark.parametrize("path", ["token", "redirect", "signup"])
def test_the_other_ways_of_allauth_are_shut(idp, client, path):
    assert is_shut(f"/api/_allauth/{client}/v1/auth/provider/{path}", "POST")


@pytest.mark.parametrize(
    "address",
    [
        "/api/accounts/saml/0/login/",
        "/api/accounts/oidc/openid_connect/login/",
        "/api/accounts/login/",
        "/api/accounts/social/signup/",
        "/api/accounts/",
    ],
)
def test_only_the_addresses_that_are_needed_are_open(idp, address):
    assert is_shut(address)


def test_linking_an_account_from_outside_is_refused(idp, person):
    Answer(idp.ask(process="connect")).nobody_got_in()


# The provider is down


def test_with_the_provider_down_the_administrator_signs_in_with_password_and_code(
    oidc, administrator
):
    with_a_phone(administrator)
    idp = oidc()
    idp.down = True
    assert Answer(idp.ask()).nobody_got_in() == "forkSsoNotReached"

    answer = Client().post(
        f"{SIGN_IN}auth/login",
        {"email": administrator.email, "password": PASSWORD},
        content_type="application/json",
    )
    assert answer.status_code == 401
    done = Client().post(
        f"{SIGN_IN}auth/2fa/authenticate",
        {"code": code_for(SECRET)},
        content_type="application/json",
        headers={"X-Session-Token": answer.json()["meta"]["session_token"]},
    )
    token = done.json()["meta"]["access_token"]
    assert client_with(token).get("/api/folders/").status_code == 200


def traces(caplog):
    """The log lines that carry a whole error trace."""
    said = [record.msg for record in caplog.records if isinstance(record.msg, dict)]
    return [line for line in said if "exception" in line or line.get("exc_info")]


def events(caplog):
    said = [record.msg for record in caplog.records if isinstance(record.msg, dict)]
    return [line["event"] for line in said if line["event"].startswith("guard.")]


def no_answer(monkeypatch, idp):
    """From now on nobody answers at the address of the provider."""
    if idp.name == "openid_connect":
        idp.down = True
        return
    details = GlobalSettings.objects.get(name="sso").value["settings"]
    change(
        settings={
            **details,
            "idp": {"entity_id": IDP, "metadata_url": f"{IDP}/metadata"},
        }
    )

    def silent(*args, **kwargs):
        raise URLError("nobody answers")

    monkeypatch.setattr(OneLogin_Saml2_IdPMetadataParser, "parse_remote", silent)


def test_a_provider_that_is_down_is_one_line_in_the_log(
    idp, person, monkeypatch, caplog
):
    no_answer(monkeypatch, idp)
    assert Answer(idp.ask()).nobody_got_in() == "forkSsoNotReached"
    assert not traces(caplog)
    assert events(caplog) == ["guard.sso_provider_silent", "guard.sso_refused"]


def test_a_provider_that_goes_down_on_the_way_is_no_trace_in_the_log(
    oidc, person, caplog
):
    idp = oidc()
    question = idp.go()
    answer = idp.answer
    idp.answer = lambda url, **kwargs: (
        (setattr(idp, "down", True) if url.endswith("/token") else None)
        or answer(url, **kwargs)
    )
    Answer(idp.come_back(question)).nobody_got_in()
    assert not traces(caplog)


def test_signing_out_while_the_provider_is_down_is_one_line_in_the_log(
    idp, person, monkeypatch, caplog
):
    with_a_phone(person)
    change(slo_enabled=True)
    answer = idp.sign_in()
    session = answer.enter(code_for(SECRET)).json()["meta"]
    no_answer(monkeypatch, idp)
    cache.clear()
    client = client_with(session["access_token"])
    out = client.post(
        "/api/iam/sso/logout-url/",
        headers={
            "X-Allauth-Session-Token": session["session_token"],
            "Host": "localhost",
        },
    )
    assert out.status_code == 200 and out.json()["logout_url"] is None
    assert not traces(caplog)
    assert "guard.sso_provider_silent" in events(caplog)


@pytest.mark.parametrize("missing", [{"is_enabled": False}, {"provider": None}])
def test_without_a_provider_a_sign_in_is_one_line_in_the_log(
    idp, person, missing, caplog
):
    change(**missing)
    for answer in (
        idp.ask(),
        Client().get("/api/accounts/oidc/openid_connect/login/callback/"),
        Client().get("/api/accounts/saml/0/acs/finish/"),
    ):
        Answer(answer).nobody_got_in()
    assert not traces(caplog)
    assert "guard.sso_no_provider" in events(caplog)


def test_an_error_that_nobody_expects_keeps_its_trace(
    oidc, person, monkeypatch, caplog
):
    def broken(*args, **kwargs):
        raise RuntimeError("not expected")

    monkeypatch.setattr(identity, "from_id_token", broken)
    oidc().sign_in().nobody_got_in()
    assert traces(caplog)


def settings_page(user, **changes):
    client = client_with(AuthToken.objects.create(user=user)[1])
    page = client.get("/api/settings/sso/object/").json()
    # As the page does it: only the fields of the form, and nothing for an empty one.
    others = "id", "name", "folder", "settings"
    page = {k: v for k, v in page.items() if v is not None and k not in others}
    return client.put(
        "/api/settings/sso/",
        json.dumps({**page, **changes}, default=str),
        content_type="application/json",
    )


def test_the_settings_page_cannot_force_single_sign_on(oidc, administrator, person):
    with_a_phone(administrator)
    oidc()
    refused = settings_page(administrator, force_sso=True)
    assert refused.status_code == 400 and b"guard.force_sso" in refused.content
    person.refresh_from_db()
    assert person.has_usable_password()


def test_the_settings_page_cannot_use_an_open_line_or_go_around_env(
    oidc, administrator, monkeypatch
):
    with_a_phone(administrator)
    oidc()
    refused = settings_page(administrator, server_url="http://idp.example.test")
    assert refused.status_code == 400 and b"guard.sso_https" in refused.content
    monkeypatch.setattr(profile, "SSO_ON", False)
    refused = settings_page(administrator, is_enabled=True)
    assert refused.status_code == 400 and b"guard.sso_off" in refused.content
    assert settings_page(administrator, is_enabled=False).status_code == 200


def test_the_secrets_for_the_provider_are_locked_in_the_database(
    oidc, saml, person, administrator
):
    with_a_phone(administrator)
    idp = oidc()
    stored = GlobalSettings.objects.get(name="sso").value
    assert "the-secret-at-the-provider" not in json.dumps(stored)
    # Saving the page again without the secret keeps it, and the provider gets the real one.
    saved = settings_page(administrator, is_enabled=True)
    assert saved.status_code == 200, saved.content
    assert "guard1:" not in saved.content.decode()
    AuthToken.objects.all().delete()
    idp.sign_in().has_to_set_one_up()
    assert idp.exchanged["client_secret"] == "the-secret-at-the-provider"

    saml(advanced={"private_key": pem(OTHER_KEY)})
    stored = GlobalSettings.objects.get(name="sso").value
    assert "PRIVATE KEY" not in json.dumps(stored)


# The address of the app


BEHIND = {
    "port 8443": {"HTTP_HOST": "localhost:8443"},
    "two proxies": {
        "HTTP_HOST": "backend:8000",
        "HTTP_X_FORWARDED_HOST": "other.example.test",
        "HTTP_X_FORWARDED_PROTO": "http",
    },
}


@pytest.mark.parametrize("headers", BEHIND.values(), ids=BEHIND)
def test_the_provider_gets_the_public_address_of_the_app(oidc, saml, person, headers):
    idp = oidc()
    idp.browser = Client(**headers)
    idp.sign_in().has_to_set_one_up()
    wanted = f"{APP}/api/accounts/oidc/openid_connect/login/callback/"
    assert idp.asked["redirect_uri"] == idp.exchanged["redirect_uri"] == wanted
    SocialAccount.objects.all().delete()

    idp = saml()
    idp.browser = Client(**headers)
    idp.sign_in().has_to_set_one_up()
    assert idp.acs == f"{APP}/api/accounts/saml/0/acs/"
    metadata = idp.browser.get("/api/accounts/saml/0/metadata/").content.decode()
    assert f'Location="{idp.acs}"' in metadata


@pytest.mark.parametrize(
    "page", ["https://other.test/", "//other.test/", "/\\other.test", ""]
)
def test_the_way_back_stays_in_the_app(idp, person, page):
    answer = idp.sign_in(page=page)
    assert answer.location == f"{APP}/" and answer.token


def test_the_cookies_are_for_https_and_not_for_scripts(idp, person):
    cookies = idp.sign_in().response.cookies
    for name in "token", "allauth_session_token", "sessionid":
        assert cookies[name]["secure"] and cookies[name]["httponly"], name
        assert cookies[name]["samesite"] == "Lax", name


# Signing out


def test_signing_out_ends_the_session_here_and_at_the_provider(idp, person):
    with_a_phone(person)
    change(slo_enabled=True)
    answer = idp.sign_in()
    session = answer.enter(code_for(SECRET)).json()["meta"]
    client = client_with(session["access_token"])
    out = client.post(
        "/api/iam/sso/logout-url/",
        headers={
            "X-Allauth-Session-Token": session["session_token"],
            "Host": "localhost",
        },
    ).json()
    there = urlsplit(out["logout_url"])
    assert f"{there.scheme}://{there.netloc}" == IDP
    query = parse_qs(there.query)
    if idp.name == "saml":
        assert "SAMLRequest" in query
    else:
        assert query["post_logout_redirect_uri"] == [f"{APP}/login"]
        assert query["id_token_hint"] == [idp.id_token]
    client.post("/api/iam/logout/")
    assert client.get("/api/folders/").status_code == 401


def test_after_a_sign_out_at_the_provider_the_browser_comes_back_here(saml):
    saml()
    answer = Client().get(
        "/api/accounts/saml/0/sls/",
        {"SAMLResponse": "x", "RelayState": "https://other.test/"},
    )
    assert answer["Location"] == f"{APP}/login"


# The way back to the app without guard


def test_the_way_back_ends_what_the_provider_let_in(
    oidc, person, administrator, capsys, monkeypatch
):
    from guard.models import ProviderProof

    accept(monkeypatch, amr=("mfa",))
    with_a_phone(person)
    answer = oidc().sign_in(amr=["mfa"])
    answer.is_let_in()
    other = AuthToken.objects.create(user=administrator)[0]

    call_command("end_sso")

    assert list(AuthToken.objects.all()) == [other]
    assert not ProviderProof.objects.exists() and not Session.objects.exists()
    assert capsys.readouterr().out.splitlines() == [
        f"OK {person.email}: 1 sessions ended",
        "OK Nobody is signed in through the provider any more",
    ]
    assert SocialAccount.objects.count() == 1
    assert GlobalSettings.objects.get(name="sso").value["provider"] == "openid_connect"
    assert LogEntry.objects.filter(additional_data__command="end_sso").count() == 1


def test_the_way_back_takes_the_provider_out_of_the_data(
    idp, person, administrator, capsys
):
    with_a_phone(administrator)
    idp.sign_in()

    call_command("end_sso", remove_provider=True)

    out = capsys.readouterr().out
    assert out.splitlines()[-1].startswith("OK The provider is no longer in the data")
    row = GlobalSettings.objects.get(name="sso")
    assert IDP not in json.dumps(row.value) and "secret" not in row.value
    stored = SSOSettings.objects.get()
    assert not (stored.is_enabled or stored.provider or stored.secret)
    assert settings_page(administrator).status_code == 200
    call_command("end_sso", remove_provider=True)


def test_the_way_back_works_when_the_table_was_never_made(person, monkeypatch, capsys):
    AuthToken.objects.create(user=person)
    monkeypatch.setattr(connection.introspection, "table_names", lambda *a, **k: [])
    call_command("end_sso")
    assert "OK Nobody" in capsys.readouterr().out and AuthToken.objects.exists()


# The settings page and the start check


def test_only_administrators_see_the_switches(oidc, administrator, person):
    oidc()
    for user in administrator, person:
        with_a_phone(user)
    clients = [
        client_with(AuthToken.objects.create(user=user)[1])
        for user in (administrator, person)
    ]
    seen = clients[0].get("/api/guard/sso/").json()
    assert seen["on"] is True
    # deploy/guard/sso.md names these addresses. test_files.py there checks the same words.
    assert {
        key: seen[key].removeprefix(APP)
        for key in seen
        if key.endswith(("_url", "_uri"))
    } == {
        "redirect_uri": "/api/accounts/oidc/openid_connect/login/callback/",
        "signed_out_url": "/login",
        "acs_url": "/api/accounts/saml/0/acs/",
        "sls_url": "/api/accounts/saml/0/sls/",
        "metadata_url": "/api/accounts/saml/0/metadata/",
    }
    assert clients[1].get("/api/guard/sso/").status_code == 403


def test_the_start_check_passes_with_the_switch_on(key_file):
    """In a process of its own, as at a real start: the addresses are read only once."""
    done = subprocess.run(
        [sys.executable, "manage.py", "check", "--tag", "guard"],
        cwd=Path(__file__).resolve().parents[2],
        env={
            **os.environ,
            "GUARD_SSO": "on",
            "GUARD_SSO_PROOF_AMR": "mfa",
            "GUARD_MFA_KEY_FILE": str(key_file),
            "CISO_ASSISTANT_URL": APP,
            "DJANGO_DEBUG": "False",
        },
        capture_output=True,
        text=True,
    )
    assert done.returncode == 0, done.stderr[-2000:]


def test_the_start_check_names_a_word_it_does_not_know(monkeypatch, settings):
    assert list(checks._single_sign_on()) == []
    monkeypatch.setenv("GUARD_SSO", "yes")
    unspecified = "urn:oasis:names:tc:SAML:2.0:ac:classes:Unspecified"
    accept(monkeypatch, amr=("pwd",), context=(unspecified,))
    settings.CISO_ASSISTANT_URL = "http://localhost"
    found = " ".join(checks._single_sign_on())
    for word in (
        "GUARD_SSO is 'yes'",
        "GUARD_SSO_PROOF_AMR",
        "GUARD_SSO_PROOF_CONTEXT",
        "https://",
    ):
        assert word in found


def check_sso(capsys):
    try:
        call_command("check_sso")
        code = 0
    except SystemExit as stopped:
        code = stopped.code
    lines = capsys.readouterr().out.splitlines()
    return code, [line for line in lines if line.startswith(("OK", "FAIL"))]


def test_the_check_of_the_provider(make, administrator, monkeypatch, capsys):
    idp = make()
    code, (said,) = check_sso(capsys)
    assert code == 1 and "No administrator has both" in said
    with_a_phone(administrator)
    assert check_sso(capsys) == (0, [f"OK The provider answers ({idp.name})"])

    if idp.name == "openid_connect":
        idp.down = True
        code, (said,) = check_sso(capsys)
        assert code == 1 and "does not answer" in said
        idp.down = False
        accept(monkeypatch, context=("x",))
    else:
        accept(monkeypatch, amr=("mfa",))
    assert check_sso(capsys)[0] == 1

    change(is_enabled=False)
    assert "off on the settings page" in check_sso(capsys)[1][0]
    monkeypatch.setattr(profile, "SSO_ON", False)
    assert check_sso(capsys) == (0, ["OK Single sign-on is switched off in .env"])
