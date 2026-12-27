"""The switches of the rules, the line that a rule in report mode writes, and who is there."""

import ast
from pathlib import Path

import pytest
from django.contrib.auth.models import AnonymousUser
from django.http import HttpResponse
from django.test import RequestFactory
from structlog.testing import capture_logs

from guard import context, middleware
from guard.policy import modes
from iam.models import User

GUARD = Path(__file__).resolve().parent.parent
RULE = "guard.locked_audit"

# Where each rule is asked. A file that is not there yet has only its names in the list.
RULES_OF = {
    "policy/locks.py": {
        "guard.locked_risk_assessment",
        "guard.locked_audit",
        "guard.locked_delete",
        "guard.approved_lock",
        "guard.fixed_audit",
        "guard.sync_keeps_rating",
        "locked_assignments",
    },
    "policy/saves.py": {"guard.stale_save"},
    "services/imports.py": {"import_whole"},
    "services/copies.py": {"copy_whole"},
    "services/moves.py": {"move_whole"},
    "services/library_update.py": {
        "library_whole",
        "library_levels",
        "library_locked",
        "library_confirm",
    },
}


@pytest.mark.parametrize(
    ("rules", "expected"),
    [
        ({}, "report"),
        ({RULE: "report"}, "report"),
        ({RULE: "off"}, "off"),
        ({RULE: "enforce"}, "enforce"),
        ({RULE: "Report"}, "enforce"),
        ({RULE: None}, "enforce"),
        ({RULE: ["off"]}, "enforce"),
        ("off", "enforce"),
        (None, "enforce"),
    ],
)
def test_the_mode_of_a_rule(settings, rules, expected):
    settings.GUARD_RULES = rules
    assert modes.mode(RULE) == expected
    settings.GUARD_REPORT_ONLY = True
    if isinstance(rules, dict):
        assert modes.mode(RULE) == ("off" if expected == "off" else "report")


def test_the_list_has_exactly_the_rules_that_are_asked():
    assert sorted(modes.RULES) == sorted(set().union(*RULES_OF.values()))
    for name, rules in RULES_OF.items():
        file = GUARD / name
        if file.exists():
            tree = ast.parse(file.read_text(encoding="utf-8"))
            texts = {n.value for n in ast.walk(tree) if isinstance(n, ast.Constant)}
            assert texts & set(modes.RULES) == rules, name


def test_the_same_line_is_written_once_for_each_request():
    def view(request):
        for record in "one", "one", "two":
            modes.would_refuse(rule=RULE, id=record)
        return HttpResponse()

    with capture_logs() as logs:
        for _ in range(2):
            middleware.ShutAddresses(view)(RequestFactory().get("/api/assets/"))
    assert [line["id"] for line in logs] == ["one", "two"] * 2
    assert context.reported.get() is None

    with capture_logs() as logs:  # the worker has no request
        view(None)
    assert len(logs) == 3


@pytest.mark.django_db
def test_who_sent_the_request_is_known_only_while_it_runs():
    person = User.objects.create_user("person@example.test")
    seen = []

    def view(request):
        seen.append(context.actor())  # nobody has signed in yet
        for user in AnonymousUser(), person:
            request.user = user
            seen.append(context.actor())
        raise RuntimeError("The request fails.")

    with pytest.raises(RuntimeError):
        middleware.ShutAddresses(view)(RequestFactory().get("/api/assets/"))
    assert seen == [None, None, person]
    assert context.actor() is None
