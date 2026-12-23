"""AD-5: shut addresses answer 404, however they are written. AD-11: import addresses are marked."""

from urllib.parse import quote

import pytest
from django.http import HttpResponse
from django.test import Client, RequestFactory
from structlog.testing import capture_logs

from guard import context, profile, upstream
from guard.middleware import ShutAddresses
from guard.policy import doors

ID = "0b9e5d5c-6e0e-4c39-8f0a-3a4e6f1f2a11"

SHUT = [
    "/serdes/dump-db/",
    "/serdes/load-backup/",
    "/serdes/full-restore/",
    "/serdes/batch-upload-attachments/",
    "/api/serdes/dump-db/",
    "/api/serdes/load-backup/",
    f"/api/folders/{ID}/export/",
    "/api/chat/status/",
    f"/api/chat/sessions/{ID}/import/",
    "/api/workflows/workflows/",
    f"/api/workflows/hooks/{ID}/start/word/",
    "/api/integrations/configs/",
    f"/api/integrations/webhook/{ID}/",
    "/api/webhooks/endpoints/",
    "/api/scim/v2/Users",
    "/api/identity/o/authorize",
    "/api/identity/o/api/token",
    "/api/.well-known/openid-configuration",
    "/.well-known/oauth-authorization-server/api",
    "/api/public/portals/primary/",
    "/api/schema/",
    "/api/schema/swagger/",
    "/api/evidences/upload/word/",
    f"/api/quick-form-responses/{ID}/run-action/",
]

OPEN = [
    "/",
    "/api/health/",
    "/api/csrf/",
    "/api/iam/current-user/",
    "/api/_allauth/app/v1/auth/login",
    "/api/folders/",
    f"/api/folders/{ID}/",
    "/api/folders/import/",
    "/api/evidences/",
    f"/api/evidences/{ID}/upload/",
    f"/api/evidences/{ID}/upload-url/",
    "/api/public-documents/",
    f"/api/library-drafts/{ID}/export/",
    f"/api/compliance-assessments/{ID}/",
    f"/api/quick-form-responses/{ID}/suggested-actions/",
    f"/api/privacy/processings/{ID}/",
    "/api/privacy/processings/export_xlsx/",
    "/api/data-wizard/load-file/",
    "/api/guard/",
]

IMPORTS = [
    "/api/data-wizard/load-file/",
    "/api/data-wizard/mapping/import/",
    f"/api/chat/sessions/{ID}/import/",
    f"/api/chat/sessions/{ID}/message/",
]

NO_IMPORTS = [
    "/api/data-wizard/mapping/analyze/",
    "/api/data-wizard/mappings/",
    "/api/assets/",
    f"/api/assets/{ID}/",
]


def encoded(address: str) -> str:
    return "".join(f"%{ord(c):02x}" if c.isalnum() else c for c in address)


def spellings(address: str):
    """The same address, written in ways that must make no difference."""
    yield address
    yield address.rstrip("/")
    yield address + "/"
    yield address.replace("/", "//")
    yield address.replace("/", "/./")
    yield "/x/.." + address
    yield address.replace("/", "\\")
    yield address.upper()
    yield address.title()
    yield encoded(address)
    yield quote(encoded(address))
    yield quote(quote(encoded(address)))
    yield "/" + address[1:].replace("/", "%2F")
    yield "/" + address[1:].replace("/", "%252f")


@pytest.mark.parametrize("address", SHUT)
def test_a_shut_address_is_shut_however_it_is_written(address):
    for written in spellings(address):
        for method in ("GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"):
            assert doors.is_shut(written, method), written


@pytest.mark.parametrize(
    "address",
    [f"/api/folders/{ID}/export", f"/api/quick-form-responses/{ID}/run-action"],
)
@pytest.mark.parametrize("ending", [".json", ".json/", ".x", ".JSON"])
def test_a_format_ending_does_not_open_a_shut_address(address, ending):
    assert doors.is_shut(address + ending, "GET")


def test_an_address_encoded_over_and_over_is_shut():
    address = encoded("/api/folders/")
    for _ in range(20):
        address = quote(address)
    assert doors.is_shut(address, "GET")


@pytest.mark.parametrize("address", OPEN)
def test_other_addresses_stay_open(address):
    assert not doors.is_shut(address, "GET")
    assert not doors.is_shut(address, "POST")


@pytest.mark.parametrize("address", IMPORTS)
def test_an_import_address_is_marked_however_it_is_written(address):
    for written in spellings(address):
        assert doors.is_import_door(written), written


@pytest.mark.parametrize("address", NO_IMPORTS)
def test_other_addresses_are_not_marked_as_import(address):
    assert not doors.is_import_door(address)


def test_an_address_opens_only_with_all_of_its_modules(monkeypatch):
    chat = "/api/chat/status/"
    run_action = f"/api/quick-form-responses/{ID}/run-action/"

    monkeypatch.setattr(profile, "MODULES_ON", {"chat_mode", "quick_forms"})
    assert not doors.is_shut(chat, "GET")
    assert doors.is_shut(run_action, "POST")

    monkeypatch.setattr(profile, "MODULES_ON", {"quick_forms", "workflows"})
    assert doors.is_shut(chat, "GET")
    assert not doors.is_shut(run_action, "POST")


def test_addresses_without_a_module_never_open(monkeypatch):
    monkeypatch.setattr(profile, "MODULES_ON", upstream.get_supported_feature_flags())
    for address in (
        "/serdes/load-backup/",
        "/api/serdes/load-backup/",
        f"/api/folders/{ID}/export/",
        "/api/integrations/configs/",
        "/api/scim/v2/Users",
        "/api/schema/",
    ):
        assert doors.is_shut(address, "GET"), address


REPORTS = [
    f"/api/compliance-assessments/{ID}/export/",
    f"/api/privacy/processings/{ID}/export-xlsx/",
]


@pytest.fixture
def one_person(db):
    """An installation with administrators only: one for daily use, one spare."""
    upstream.User.objects.all().delete()
    for name in ("daily", "spare"):
        upstream.User.objects.create_superuser(
            f"{name}@example.test", is_superuser=True
        )


@pytest.mark.parametrize("report", REPORTS)
def test_a_report_is_open_for_one_person(one_person, report):
    for written in spellings(report):
        assert not doors.is_shut(written, "GET"), written
    assert Client().get(report).status_code == 401


@pytest.mark.parametrize("report", REPORTS)
def test_a_report_shuts_with_a_second_person(one_person, report):
    second = upstream.User.objects.create_user("second@example.test")
    for written in (*spellings(report), report[:-1] + ".json"):
        assert doors.is_shut(written, "GET"), written
    assert Client().get(report).status_code == 404

    second.is_active = False
    second.save()
    assert not doors.is_shut(report, "GET")


# The middleware


def test_shut_addresses_come_first(settings):
    assert settings.MIDDLEWARE[0] == "guard.middleware.ShutAddresses"


@pytest.mark.parametrize("method", ["get", "post", "delete"])
@pytest.mark.parametrize(
    "address",
    [
        "/serdes/dump-db/",
        "/api/serdes/load-backup/",
        f"/api/folders/{ID}/export/",
        f"/api/folders/{ID}/export",  # no redirect either
        f"/api/folders/{ID}/export.json",
        "/api//serdes/dump-db/",
        "/api/%73erdes/dump-db/",
        "/api/%2573erdes/dump-db/",
        "/API/SERDES/dump-db/",
        "/api/schema/",
    ],
)
def test_a_shut_address_answers_404(method, address):
    answer = getattr(Client(), method)(address)

    assert answer.status_code == 404
    assert answer.json() == {"error": "guard.shut"}


def test_an_open_address_reaches_the_app():
    assert Client().get("/api/health/").json() == {"status": "ok"}


def seen_by_the_app(address):
    seen = []

    def app(request):
        seen.append(context.import_door.get())
        return HttpResponse()

    ShutAddresses(app)(RequestFactory().post(address))
    return seen


def test_the_import_mark_lasts_for_one_request():
    assert seen_by_the_app("/api/data-wizard/load-file/") == [True]
    assert context.import_door.get() is False
    assert seen_by_the_app("/api/assets/") == [False]


def test_the_import_mark_ends_when_the_app_fails():
    def app(request):
        raise RuntimeError

    with pytest.raises(RuntimeError):
        ShutAddresses(app)(RequestFactory().post("/api/data-wizard/load-file/"))
    assert context.import_door.get() is False


def test_report_only_lets_a_request_through_and_writes_it_down(settings):
    settings.GUARD_REPORT_ONLY = True
    with capture_logs() as logs:
        assert seen_by_the_app(f"/api/folders/{ID}/export/") == [False]
    assert logs == [
        {
            "event": "guard.would_refuse",
            "log_level": "warning",
            "rule": "guard.shut",
            "door": "api/folders/*/export",
        }
    ]


# The list against the routes of the running app


def test_the_list_covers_every_route_of_the_shut_views():
    needed = set()
    for address, view in upstream.routes():
        if any(upstream.belongs_to(view, entry) for entry in upstream.SHUT_VIEWS):
            needed.add(doors.door_at(address))
            for written in spellings(address):
                assert doors.door_at(written), written
    assert needed == set(doors.SHUT)


def test_the_list_shuts_nothing_else():
    index_page = "rest_framework.routers.APIRootView"
    for address, view in upstream.routes():
        if doors.door_at(address):
            assert any(
                upstream.belongs_to(view, entry)
                for entry in (*upstream.SHUT_VIEWS, index_page)
            ), address


def test_only_import_views_answer_at_import_addresses():
    marked = {
        next(e for e in upstream.IMPORT_VIEWS if upstream.belongs_to(view, e))
        for address, view in upstream.routes()
        if doors.is_import_door(address)
    }
    assert marked == set(upstream.IMPORT_VIEWS)
