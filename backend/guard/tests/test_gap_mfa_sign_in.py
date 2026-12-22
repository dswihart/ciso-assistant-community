"""AD-4: a sign-in with only a password is never accepted because a second factor is set up at
about the same time. What the person who set it up may do afterwards, and what ends when a factor
or the password changes."""

# ruff: noqa: F811

import pytest
from allauth.mfa.models import Authenticator
from allauth.mfa.signals import authenticator_added
from django.contrib.auth.signals import user_logged_in
from django.contrib.sessions.backends.db import SessionStore
from django.core.cache import cache
from django.test import RequestFactory
from knox.models import AuthToken

from guard import mfa
from guard.tests.test_mfa import (  # noqa: F401
    PASSWORD,
    Browser,
    administrator,
    as_delivered,
    assert_refused,
    client_with,
    code_for,
    give,
    key_file,
    person,
    signed_in,
)

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def fresh_limits():
    cache.clear()
    yield
    cache.clear()


def once(signal, action):
    """Do something in the middle of the next request that sends this signal."""

    def receiver(**kwargs):
        signal.disconnect(receiver)
        action()

    signal.connect(receiver, weak=False)


# At about the same time


def test_a_password_sign_in_that_overlaps_the_set_up_gets_no_token(
    person, autocommit_hooks
):
    first, second = Browser(), Browser()
    assert first.sign_in(person) == 200
    done = []
    # The second sign-in has passed the question for a code and has no token yet.
    once(user_logged_in, lambda: done.append(first.set_up()))

    assert second.sign_in(person) == 401

    ((secret, answer),) = done
    assert answer.status_code == 200
    assert "Authorization" not in second.headers
    assert second.ask("GET", "auth/session").status_code in (401, 410)
    assert first.sees_folders()
    assert AuthToken.objects.filter(user=person).count() == 1

    # The way in is the ordinary one, with a code.
    again = Browser()
    codes = first.ask("GET", "account/authenticators/recovery-codes").json()
    code = codes["data"]["unused_codes"][0]
    assert again.sign_in(person, code=code) == 200
    assert again.sees_folders()


def test_a_token_that_was_issued_just_before_the_set_up_ends(
    person, autocommit_hooks, monkeypatch
):
    first, second = Browser(), Browser()
    assert first.sign_in(person) == 200
    done = []
    create = type(AuthToken.objects).create

    def create_and_wait(self, *args, **kwargs):
        monkeypatch.setattr(type(AuthToken.objects), "create", create)
        row = create(self, *args, **kwargs)
        done.append(first.set_up()[1].status_code)
        return row

    monkeypatch.setattr(type(AuthToken.objects), "create", create_and_wait)
    second.sign_in(person)

    assert done == [200]
    assert not second.sees_folders()
    assert first.sees_folders()


def test_older_sign_ins_are_refused_when_the_app_dies_in_the_middle_of_the_set_up(
    person, autocommit_hooks
):
    """The factor is stored, and the step that ends the older sign-ins never runs."""
    first, older = Browser(), Browser()
    assert first.sign_in(person) == older.sign_in(person) == 200
    authenticator_added.disconnect(mfa.end_older_sign_ins)
    try:
        secret, answer = first.set_up()
    finally:
        authenticator_added.connect(mfa.end_older_sign_ins)
    assert answer.status_code == 200

    for browser in first, older:
        assert_refused(browser.ask("GET", "/api/folders/"))
        assert browser.ask("POST", "/api/iam/logout/").status_code == 204
    again = Browser()
    assert again.sign_in(person, code=code_for(secret)) == 200
    assert again.sees_folders()


def tell(user, factor, token):
    request = RequestFactory().post("/", headers={"Authorization": f"Token {token}"})
    request.session = SessionStore()
    authenticator_added.send(
        sender=Authenticator, request=request, user=user, authenticator=factor
    )


@pytest.mark.parametrize("order", [(0, 1), (1, 0)])
def test_two_first_factors_at_the_same_moment_end_the_older_sign_ins(person, order):
    """Both are stored before guard hears of either."""
    older = signed_in(person)
    tokens = [AuthToken.objects.create(user=person)[1] for _ in range(2)]
    factors = give(person, "totp"), give(person, "webauthn")
    for number in order:
        tell(person, factors[number], tokens[number])
    assert older.get("/api/folders/").status_code == 401
    assert client_with(tokens[1]).get("/api/folders/").status_code == 401


def test_a_token_from_before_the_first_factor_is_not_accepted(person):
    client = signed_in(person)
    give(person, "totp")
    assert_refused(client.get("/api/folders/"))
    assert signed_in(person).get("/api/folders/").status_code == 200


# The person who has just set it up


def test_the_person_can_replace_the_app_by_a_key_and_go_on(person):
    app = give(person, "totp")
    _, token = AuthToken.objects.create(user=person)
    tell(person, give(person, "webauthn"), token)
    app.delete()
    assert client_with(token).get("/api/folders/").status_code == 200


def test_a_password_only_token_is_not_accepted_with_a_further_factor(person):
    _, token = AuthToken.objects.create(user=person)
    give(person, "totp")
    tell(person, give(person, "webauthn"), token)
    assert_refused(client_with(token).get("/api/folders/"))


def test_the_other_devices_go_on_when_a_key_takes_the_place_of_the_app(person):
    """What was accepted before the key came is accepted after the app has gone."""
    never_asked = signed_in(person)
    app = give(person, "totp")
    phone = signed_in(person)
    _, token = AuthToken.objects.create(user=person)
    tell(person, give(person, "webauthn"), token)
    app.delete()
    assert phone.get("/api/folders/").status_code == 200
    assert_refused(never_asked.get("/api/folders/"))


def with_a_code(user):
    """Somebody who set up an app and signed in again with a recovery code."""
    first = Browser()
    assert first.sign_in(user) == 200
    secret, answer = first.set_up()
    assert answer.status_code == 200
    codes = first.ask("GET", "account/authenticators/recovery-codes").json()
    codes = codes["data"]["unused_codes"]
    again = Browser()
    assert again.sign_in(user, code=codes.pop()) == 200
    return again, first, codes


def test_the_last_factor_goes_only_with_a_code_and_then_the_api_is_closed(
    person, autocommit_hooks
):
    browser, first, codes = with_a_code(person)
    address = "account/authenticators/totp"
    assert browser.ask("DELETE", address).status_code == 401
    # The password is no proof for a person who has a second factor.
    answer = browser.ask("POST", "auth/reauthenticate", password=PASSWORD)
    assert answer.status_code == 400
    assert browser.ask("DELETE", address).status_code == 401
    assert Authenticator.objects.filter(user=person).count() == 2
    assert browser.sees_folders()

    answer = browser.ask("POST", "auth/2fa/reauthenticate", code=codes.pop())
    assert answer.status_code == 200
    assert browser.ask("DELETE", address).status_code == 200
    assert not Authenticator.objects.filter(user=person).exists()
    for each in browser, first:
        assert_refused(each.ask("GET", "/api/folders/"))

    # Setting one up again opens the API for this browser only.
    assert browser.set_up()[1].status_code == 200
    assert browser.sees_folders()
    assert first.ask("GET", "/api/folders/").status_code == 401


def test_the_password_changes_only_with_a_second_factor_and_ends_the_rest(
    person, autocommit_hooks
):
    address, new = "/api/iam/change-password/", "another-strong-password-2"
    data = {
        "old_password": PASSWORD,
        "new_password": new,
        "confirm_new_password": new,
    }
    assert_refused(signed_in(person).post(address, data, format="json"))
    person.refresh_from_db()
    assert person.check_password(PASSWORD)

    browser, first, codes = with_a_code(person)
    assert browser.ask("POST", address, **data).status_code == 200
    person.refresh_from_db()
    assert person.check_password(new)
    assert browser.sees_folders()
    assert first.ask("GET", "/api/folders/").status_code == 401
    assert first.ask("GET", "account/authenticators").status_code in (401, 410)
    assert Authenticator.objects.filter(user=person).count() == 2


@pytest.mark.parametrize("address", ["password/change", "email", "phone"])
@pytest.mark.parametrize("method", ["GET", "POST", "PUT", "PATCH", "DELETE"])
def test_password_and_address_cannot_be_changed_at_the_sign_in_pages(
    person, autocommit_hooks, address, method
):
    browser, _, _ = with_a_code(person)
    before = type(person).objects.filter(pk=person.pk).values().get()
    answer = browser.ask(
        method,
        f"account/{address}",
        email="other@tests.local",
        current_password=PASSWORD,
        new_password="another-strong-password-2",
    )
    assert answer.status_code == 404
    assert type(person).objects.filter(pk=person.pk).values().get() == before
