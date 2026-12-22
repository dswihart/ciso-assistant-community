"""AD-4, AD-5: closed addresses stay closed for every HTTP method and in every spelling that the
app might still answer."""

# ruff: noqa: F811

from collections import Counter

import pytest
from django.test import Client
from knox.models import AuthToken

from guard.policy import who
from guard.tests.test_doors import ID, SHUT
from guard.tests.test_mfa import (  # noqa: F401
    SIGN_IN_AND_OUT,
    administrator,
    as_delivered,
    assert_refused,
    give,
    key_file,
    methods_of,
    no_log,
    routes,
    signed_in,
)

pytestmark = pytest.mark.django_db

METHODS = "GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE", "TRACE", "PURGE"


def spellings(address):
    bare = address.rstrip("/")
    return {
        address,
        bare,
        bare + "//",
        bare + ".json",
        bare + ".json/",
        bare + ".api",
        bare + "/?format=json",
        bare + "?format=json",
        bare + "/%0a",
        bare + "%0a",
        bare + "/;x",
    }


@pytest.mark.parametrize("address", SHUT)
def test_a_shut_address_is_shut_for_every_method(administrator, address):
    """Also for an administrator with a second factor."""
    give(administrator, "totp")
    client = signed_in(administrator)
    for written in {address, address.rstrip("/"), address.rstrip("/") + "?format=json"}:
        for method in METHODS:
            answer = client.generic(method, written, "{}", "application/json")
            assert answer.status_code == 404, (method, written)
            if method != "HEAD":
                assert answer.json() == {"error": "guard.shut"}, (method, written)


@pytest.mark.parametrize("address", SHUT)
def test_no_other_spelling_of_a_shut_address_reaches_a_view(administrator, address):
    give(administrator, "totp")
    client = signed_in(administrator)
    for written in spellings(address):
        for method in "GET", "POST", "OPTIONS":
            answer = client.generic(method, written, "{}", "application/json")
            assert answer.status_code == 404, (method, written)


# Without a second factor


def test_no_method_opens_a_route_without_a_second_factor(administrator, no_log):
    """HEAD, OPTIONS and every method that the view does not name, at each route of the app."""
    client = signed_in(administrator)
    client.raise_request_exception = False
    answers, seen = Counter(), set()
    for view, addresses in routes():
        address = next(
            (a for a in addresses if not a.startswith(SIGN_IN_AND_OUT)), None
        )
        if address is None or address in seen:
            continue
        seen.add(address)
        named = {method.upper() for method in methods_of(view)}
        for method in [m for m in METHODS if m not in named]:
            answer = client.generic(method, address, "{}", "application/json")
            text = b"".join(answer) if answer.streaming else answer.content
            if answer.status_code in (403, 404):
                answers[answer.status_code] += 1
            else:
                answers[method, address, answer.status_code, text[:60]] += 1
    print(*answers.items(), sep="\n")
    assert answers.pop(403) > 4000
    answers.pop(404)
    # What is open for its own method answers here too, and nothing beside it.
    assert {address for _, address, _, _ in answers} <= who.OPEN_TO_READ | who.OPEN


@pytest.mark.parametrize("address", sorted(who.OPEN_TO_READ | who.OPEN))
def test_other_spellings_of_an_open_address_are_not_open(administrator, address):
    client = signed_in(administrator)
    itself = {address, address + "?format=json"}
    for written in spellings(address) - itself:
        for method in METHODS:
            answer = client.generic(method, written, "{}", "application/json")
            assert answer.status_code in (301, 403, 404), (method, written)
    assert AuthToken.objects.count() == 1


@pytest.mark.parametrize(
    "address", ["/api/folders/", f"/api/folders/{ID}/", "/api/users/", "/api/build/"]
)
def test_a_closed_address_is_closed_in_every_spelling(administrator, address):
    client = signed_in(administrator)
    for written in spellings(address):
        for method in METHODS:
            answer = client.generic(method, written, "{}", "application/json")
            assert answer.status_code in (301, 403, 404), (method, written)
    for method in "GET", "OPTIONS", "PUT", "PATCH", "DELETE":
        assert_refused(client.generic(method, address, "{}", "application/json"))


@pytest.mark.parametrize("header", ["X-HTTP-Method-Override", "X-Method-Override"])
def test_a_header_does_not_change_the_method(administrator, header):
    """The addresses that are open to read stay closed for writing."""
    address = "/api/settings/general/object/"
    client = signed_in(administrator)
    assert_refused(client.post(address, {}, format="json", headers={header: "GET"}))
    answer = client.get(address, headers={header: "PUT"})
    assert answer.status_code == 200


def test_a_visitor_gets_nothing_with_any_method():
    for method in METHODS:
        for address in "/api/folders/", "/api/users/", "/api/iam/current-user/":
            answer = Client().generic(method, address, "{}", "application/json")
            assert answer.status_code == 401, (method, address)
