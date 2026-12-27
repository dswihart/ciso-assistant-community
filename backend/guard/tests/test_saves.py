"""AD-13: a save that is based on old data is refused."""

from datetime import date

import pytest
from django.core.files.base import ContentFile
from rest_framework.test import APIClient
from structlog.testing import capture_logs

from core import models as m
from core import serializers as upstream_serializers
from guard.policy import saves
from iam.models import Folder, User, UserGroup

pytestmark = pytest.mark.django_db

# For the tags of 20 records.
MOST_QUERIES = {"applied-controls": 400, "risk-scenarios": 200}

MATRIX = {
    "probability": [
        {"id": i, "abbreviation": n, "name": n} for i, n in enumerate("LMH")
    ],
    "impact": [{"id": i, "abbreviation": n, "name": n} for i, n in enumerate("LMH")],
    "risk": [{"id": 0, "abbreviation": "L", "name": "Low", "hexcolor": "#fff"}],
    "grid": [[0, 0, 0]] * 3,
}


@pytest.fixture(autouse=True)
def rule_is_on(settings):
    settings.GUARD_RULES = {**settings.GUARD_RULES, "guard.stale_save": "enforce"}


@pytest.fixture(autouse=True)
def uploads(settings, tmp_path):
    settings.STORAGES = {
        **settings.STORAGES,
        "default": {
            "BACKEND": "django.core.files.storage.FileSystemStorage",
            "OPTIONS": {"location": str(tmp_path)},
        },
    }


@pytest.fixture
def domain():
    folder = Folder.objects.create(
        name="Domain",
        parent_folder=Folder.get_root_folder(),
        content_type=Folder.ContentType.DOMAIN,
        create_iam_groups=True,
    )
    Folder.create_default_ug_and_ra(folder)
    return folder


def signed_in(user):
    # The audit log takes the person from the session, so the test signs in for real.
    from knox.models import AuthToken

    from allauth.mfa.models import Authenticator

    Authenticator.objects.create(user=user, type="totp", data={"secret": "x"})
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Token {AuthToken.objects.create(user)[1]}")
    client.user = user
    return client


def administrator(first_name, last_name):
    user = User.objects.create_superuser(f"{first_name.lower()}@example.test")
    user.first_name, user.last_name = first_name, last_name
    user.save()
    user.user_groups.add(UserGroup.objects.get(name="BI-UG-ADM"))
    return signed_in(user)


@pytest.fixture
def anna():
    return administrator("Anna", "One")


@pytest.fixture
def marta():
    return administrator("Marta", "Two")


@pytest.fixture
def control(domain):
    return m.AppliedControl.objects.create(
        name="Firewall", folder=domain, status="to_do"
    )


@pytest.fixture
def risk(domain):
    matrix = m.RiskMatrix.objects.create(name="Matrix", json_definition=MATRIX)
    assessment = m.RiskAssessment.objects.create(
        name="Risks", folder=domain, risk_matrix=matrix
    )
    return m.RiskScenario.objects.create(name="Fire", risk_assessment=assessment)


def tag(client, at, record):
    answer = client.get("/api/guard/versions/", {"at": at, "ids": str(record.pk)})
    assert answer.status_code == 200, answer.content
    return answer.json()["versions"][str(record.pk)]


def save(client, at, record, version=None, method="patch", **fields):
    headers = {"X-Guard-Version": version} if version else {}
    call = getattr(client, method)
    return call(f"/api/{at}/{record.pk}/", fields, format="json", headers=headers)


def stale(answer):
    assert answer.status_code == 409, answer.content
    assert set(answer.json()) == {"guard_stale"}  # no `error`, no `detail`
    return answer.json()["guard_stale"]


# Two windows on one record


def test_the_second_save_of_one_field_is_refused_and_told_who_when_what(
    anna, marta, control
):
    opened = tag(anna, "applied-controls", control)
    assert save(marta, "applied-controls", control, status="active").status_code == 200

    said = stale(save(anna, "applied-controls", control, opened, status="deprecated"))

    [change] = said["changes"]
    assert change["field"] == "status"
    assert change["who"] == "Marta Two"
    assert change["when"].startswith("20")
    assert change["stored"] == "active"
    control.refresh_from_db()
    assert control.status == "active"


def test_different_fields_are_both_kept(anna, marta, control):
    opened = tag(anna, "applied-controls", control)
    save(marta, "applied-controls", control, status="active")

    assert (
        save(anna, "applied-controls", control, opened, name="Wall").status_code == 200
    )

    control.refresh_from_db()
    assert (control.name, control.status) == ("Wall", "active")


def test_a_whole_form_with_an_old_tag_is_refused(anna, marta, control):
    opened = tag(anna, "applied-controls", control)
    form = anna.get(f"/api/applied-controls/{control.pk}/object/").json()
    save(marta, "applied-controls", control, status="active", observation="Checked")

    form["name"] = "Wall"
    said = stale(save(anna, "applied-controls", control, opened, "put", **form))

    assert {"status", "observation"} <= {c["field"] for c in said["changes"]}
    control.refresh_from_db()
    assert (control.name, control.status) == ("Firewall", "active")


def test_the_same_new_value_is_no_conflict(anna, marta, control):
    opened = tag(anna, "applied-controls", control)
    save(marta, "applied-controls", control, status="active")

    assert (
        save(anna, "applied-controls", control, opened, status="active").status_code
        == 200
    )


def test_the_tag_of_the_refusal_lets_the_person_decide(anna, marta, control):
    opened = tag(anna, "applied-controls", control)
    save(marta, "applied-controls", control, status="active")
    said = stale(save(anna, "applied-controls", control, opened, status="deprecated"))

    again = save(
        anna, "applied-controls", control, said["version"], status="deprecated"
    )

    assert again.status_code == 200
    control.refresh_from_db()
    assert control.status == "deprecated"


def test_a_good_save_makes_no_new_tag(anna, control, monkeypatch):
    # The page asks for the next tag when it loads again.
    opened = tag(anna, "applied-controls", control)
    made = []
    monkeypatch.setattr(saves, "version_of", lambda *args, **more: made.append(args))
    answer = save(anna, "applied-controls", control, opened, status="active")
    assert answer.status_code == 200
    assert "X-Guard-Version" not in answer.headers
    assert made == []


# What changed and was never shown


def test_a_change_that_the_refusal_did_not_name_is_refused_later(anna, marta, control):
    at = "applied-controls"
    opened = tag(anna, at, control)
    save(marta, at, control, status="active", description="Hers")
    first = stale(save(anna, at, control, opened, status="deprecated"))
    assert [c["field"] for c in first["changes"]] == ["status"]

    mine = {"status": "deprecated", "description": "His"}
    second = stale(save(anna, at, control, first["version"], **mine))

    [change] = second["changes"]
    assert (change["field"], change["who"]) == ("description", "Marta Two")
    assert change["stored"] == "Hers"
    assert save(anna, at, control, second["version"], **mine).status_code == 200


# When the check itself fails


@pytest.mark.parametrize("rule, stored", [("report", "active"), ("enforce", "to_do")])
def test_a_broken_check_stops_a_save_only_when_the_rule_is_on(
    anna, control, settings, monkeypatch, rule, stored
):
    opened = tag(anna, "applied-controls", control)
    settings.GUARD_RULES = {"guard.stale_save": rule}
    anna.raise_request_exception = False

    def broken(*args, **kwargs):
        raise RuntimeError("no database")

    monkeypatch.setattr(saves, "_stored", broken)
    with capture_logs() as logs:
        answer = save(anna, "applied-controls", control, opened, status="active")
    assert answer.status_code == (200 if rule == "report" else 500)
    found = [e for e in logs if e["event"] == "guard.check_failed"]
    assert bool(found) is (rule == "report")
    control.refresh_from_db()
    assert control.status == stored


def test_a_body_that_cannot_be_read_is_still_refused_in_report_mode(
    anna, control, settings
):
    opened = tag(anna, "applied-controls", control)
    settings.GUARD_RULES = {"guard.stale_save": "report"}
    answer = anna.patch(
        f"/api/applied-controls/{control.pk}/",
        "{not json",
        content_type="application/json",
        headers={"X-Guard-Version": opened},
    )
    assert answer.status_code == 400


# Fields that upstream checks together. The page sends all of them when one was changed.


@pytest.fixture
def hypotheses(domain):
    from crq.models import (
        QuantitativeRiskHypothesis,
        QuantitativeRiskScenario,
        QuantitativeRiskStudy,
    )

    study = QuantitativeRiskStudy.objects.create(name="Study", folder=domain)
    scenario = QuantitativeRiskScenario.objects.create(
        name="Fire", quantitative_risk_study=study, folder=domain
    )
    return [
        QuantitativeRiskHypothesis.objects.create(
            name=name,
            quantitative_risk_scenario=scenario,
            risk_stage="residual",
            is_selected=selected,
            folder=domain,
        )
        for name, selected in (("A", True), ("B", False))
    ]


def test_a_second_selected_hypothesis_is_refused(anna, marta, hypotheses):
    at = "crq/quantitative-risk-hypotheses"
    first, second = hypotheses
    opened = tag(anna, at, second)
    # The change of another field is no conflict for the fields that go along.
    assert save(marta, at, second, name="Hers").status_code == 200
    together = {
        "risk_stage": "residual",
        "quantitative_risk_scenario": str(second.quantitative_risk_scenario_id),
    }

    refused = save(anna, at, second, opened, is_selected=True, **together)

    assert refused.status_code == 400
    assert "is_selected" in refused.json()
    second.refresh_from_db()
    assert second.is_selected is False
    assert save(anna, at, first, tag(anna, at, first), **together).status_code == 200


@pytest.mark.parametrize("ref_id", ["", "B-7"])
def test_a_risk_without_a_reference_gets_the_next_free_one(anna, marta, risk, ref_id):
    m.RiskScenario.objects.filter(pk=risk.pk).update(ref_id="R.77")
    opened = tag(anna, "risk-scenarios", risk)
    assert save(marta, "risk-scenarios", risk, name="Hers").status_code == 200
    fields = {"ref_id": ref_id, "risk_assessment": str(risk.risk_assessment_id)}
    answer = save(anna, "risk-scenarios", risk, opened, **fields)
    assert answer.status_code == 200, answer.content
    risk.refresh_from_db()
    assert (risk.ref_id, risk.name) == (ref_id or "R.01", "Hers")


def test_a_hypothesis_keeps_its_reference_when_it_goes_along(anna, hypotheses):
    at = "crq/quantitative-risk-hypotheses"
    _, second = hypotheses
    type(second).objects.filter(pk=second.pk).update(ref_id="H-9")
    together = {
        "risk_stage": "inherent",
        "quantitative_risk_scenario": str(second.quantitative_risk_scenario_id),
        "is_selected": False,
        "ref_id": "H-9",
    }
    answer = save(anna, at, second, tag(anna, at, second), **together)
    assert answer.status_code == 200, answer.content
    second.refresh_from_db()
    assert second.ref_id == "H-9"


# A client that sends no tag


def test_a_save_without_a_tag_works_and_is_logged(anna, marta, control):
    save(marta, "applied-controls", control, status="active")
    with capture_logs() as logs:
        answer = save(anna, "applied-controls", control, status="deprecated")
    assert answer.status_code == 200
    assert "X-Guard-Version" not in answer.headers
    assert [e for e in logs if e["event"] == "guard.save_without_version"]


# A change is found by its mark


def test_a_change_without_a_log_entry_is_seen_as_well(anna, control):
    control.cost = {"currency": "EUR", "build": {"fixed_cost": 10}}
    control.save()
    opened = tag(anna, "applied-controls", control)
    # A change that is written directly to the database.
    changed = {"currency": "USD", "build": {"fixed_cost": 11.0}}
    m.AppliedControl.objects.filter(pk=control.pk).update(cost=changed)

    mine = {"currency": "EUR", "build": {"fixed_cost": 12}}
    [change] = stale(save(anna, "applied-controls", control, opened, cost=mine))[
        "changes"
    ]
    assert (change["field"], change["who"], change["stored"]) == ("cost", None, changed)

    assert (
        save(anna, "applied-controls", control, opened, name="Wall").status_code == 200
    )
    control.refresh_from_db()
    assert control.cost == changed


def test_a_link_shows_names_and_not_ids(anna, marta, domain, risk):
    pump, gate = (
        m.Asset.objects.create(name=n, folder=domain) for n in ("Pump", "Gate")
    )
    opened = tag(anna, "risk-scenarios", risk)
    assert save(marta, "risk-scenarios", risk, assets=[str(pump.pk)]).status_code == 200

    said = stale(save(anna, "risk-scenarios", risk, opened, assets=[str(gate.pk)]))

    [change] = said["changes"]
    assert "Pump" in change["stored_text"]
    assert "Gate" in change["yours_text"]
    assert change["stored"] == [str(pump.pk)]


def test_a_new_label_is_shown_as_the_word_that_was_typed(anna, marta, domain, control):
    old, hers = (
        m.FilteringLabel.objects.create(label=n, folder=domain) for n in ("Old", "Hers")
    )
    opened = tag(anna, "applied-controls", control)
    save(marta, "applied-controls", control, filtering_labels=[str(hers.pk)])
    mine = [str(old.pk), "Brand-new"]

    said = stale(save(anna, "applied-controls", control, opened, filtering_labels=mine))

    [change] = said["changes"]
    assert (change["stored_text"], change["yours_text"]) == ("Hers", "Brand-new, Old")
    assert not m.FilteringLabel.objects.filter(label="Brand-new").exists()


def test_the_order_of_links_is_no_change(anna, domain, risk):
    assets = [str(m.Asset.objects.create(name=n, folder=domain).pk) for n in "ABC"]
    save(anna, "risk-scenarios", risk, assets=assets)
    opened = tag(anna, "risk-scenarios", risk)
    answer = save(anna, "risk-scenarios", risk, opened, assets=assets[::-1])
    assert answer.status_code == 200


def test_the_answers_of_a_requirement(anna, marta, domain):
    framework = m.Framework.objects.create(name="Framework", folder=domain)
    node = m.RequirementNode.objects.create(
        framework=framework,
        urn="urn:guard:node",
        ref_id="R1",
        assessable=True,
        folder=domain,
    )
    question = m.Question.objects.create(
        requirement_node=node,
        urn="urn:guard:q",
        text="Why?",
        type="text",
        folder=domain,
    )
    audit = m.ComplianceAssessment.objects.create(
        name="Audit", framework=framework, folder=domain
    )
    audit.create_requirement_assessments()
    row = audit.requirement_assessments.get(requirement=node)
    at = "requirement-assessments"
    opened = tag(anna, at, row)
    assert save(marta, at, row, answers={question.urn: "Hers"}).status_code == 200

    [change] = stale(save(anna, at, row, opened, answers={question.urn: "His"}))[
        "changes"
    ]

    assert change["field"] == "answers"
    assert save(anna, at, row, opened, observation="Seen").status_code == 200
    assert m.Answer.objects.get(question=question).value == "Hers"


# A decision is about the whole record


def test_an_evidence_is_not_approved_when_its_file_is_another(anna, domain):
    evidence = m.Evidence.objects.create(
        name="Report", folder=domain, status="in_review"
    )
    m.EvidenceRevision.objects.create(
        evidence=evidence, version=1, attachment=ContentFile(b"one", "one.txt")
    )
    opened = tag(anna, "evidences", evidence)
    m.EvidenceRevision.objects.create(
        evidence=evidence, version=2, attachment=ContentFile(b"two", "two.txt")
    )

    said = stale(save(anna, "evidences", evidence, opened, status="approved"))

    assert "attachment" in {c["field"] for c in said["changes"]}
    assert not [c for c in said["changes"] if c["sent"]]
    evidence.refresh_from_db()
    assert evidence.status == "in_review"


def test_a_form_does_not_unlock_an_audit_that_was_locked_at_night(anna, domain):
    audit = m.ComplianceAssessment.objects.create(
        name="Audit",
        framework=m.Framework.objects.create(name="Framework", folder=domain),
        folder=domain,
        status="in_progress",
        due_date=date(2020, 1, 1),
    )
    opened = tag(anna, "compliance-assessments", audit)
    audit.is_locked, audit.status = True, "in_review"
    audit.save()

    said = stale(
        save(
            anna, "compliance-assessments", audit, opened, is_locked=False, name="Mine"
        )
    )

    assert {"is_locked", "status"} <= {c["field"] for c in said["changes"]}
    audit.refresh_from_db()
    assert (audit.is_locked, audit.status, audit.name) == (True, "in_review", "Audit")


def test_a_risk_acceptance_is_refused_for_a_change_of_any_field(
    anna, marta, domain, risk
):
    acceptance = m.RiskAcceptance.objects.create(name="Accept", folder=domain)
    acceptance.risk_scenarios.add(risk)
    opened = tag(anna, "risk-acceptances", acceptance)
    m.RiskAcceptance.objects.filter(pk=acceptance.pk).update(
        description="Now with fire"
    )

    answer = save(
        anna, "risk-acceptances", acceptance, opened, name="Mine", justification=None
    )

    [change] = stale(answer)["changes"]
    assert (change["field"], change["sent"]) == ("description", False)


# Two saves at the same moment


def test_a_change_after_the_first_look_is_refused_under_the_lock(
    anna, control, monkeypatch
):
    opened = tag(anna, "applied-controls", control)
    writer = upstream_serializers.AppliedControlWriteSerializer
    validate = writer.validate

    def slow(self, attrs):
        row = m.AppliedControl.objects.get(pk=control.pk)
        row.status = "active"
        row.save()
        return validate(self, attrs)

    monkeypatch.setattr(writer, "validate", slow)
    stale(save(anna, "applied-controls", control, opened, status="deprecated"))
    control.refresh_from_db()
    assert control.status == "active"


def test_a_save_writes_no_older_row_over_a_newer_one(anna, control, monkeypatch):
    opened = tag(anna, "applied-controls", control)
    writer = upstream_serializers.AppliedControlWriteSerializer
    validate = writer.validate

    def slow(self, attrs):
        m.AppliedControl.objects.filter(pk=control.pk).update(status="active")
        return validate(self, attrs)

    monkeypatch.setattr(writer, "validate", slow)
    assert (
        save(anna, "applied-controls", control, opened, name="Wall").status_code == 200
    )
    control.refresh_from_db()
    assert (control.name, control.status) == ("Wall", "active")


# The tag


@pytest.mark.parametrize("text", ["nonsense", "a.b.c", "x.1.status:y:z"])
def test_a_tag_that_cannot_be_read_is_refused(anna, control, text):
    said = stale(save(anna, "applied-controls", control, text, status="active"))
    assert said["changes"] == []
    assert said["version"]


def test_a_tag_of_another_record_is_refused(anna, domain, control):
    other = m.AppliedControl.objects.create(name="Other", folder=domain)
    opened = tag(anna, "applied-controls", other)
    stale(save(anna, "applied-controls", control, opened, status="active"))


def test_nobody_can_compare_the_marks_of_two_records(anna, domain, control):
    other = m.AppliedControl.objects.create(name="Gate", folder=domain, status="to_do")
    one, two = (
        saves.Tag.read(tag(anna, "applied-controls", r)) for r in (control, other)
    )
    assert one.marks["status"] != two.marks["status"]
    assert "Firewall" not in str(one)


def test_the_tag_is_the_same_as_long_as_nothing_changes(anna, control, risk):
    for at, record in (("applied-controls", control), ("risk-scenarios", risk)):
        assert tag(anna, at, record) == tag(anna, at, record)


def test_a_hidden_record_has_no_tag(anna, domain, control):
    other = Folder.objects.create(
        name="Other",
        parent_folder=Folder.get_root_folder(),
        content_type=Folder.ContentType.DOMAIN,
        create_iam_groups=True,
    )
    Folder.create_default_ug_and_ra(other)
    user = User.objects.create_user("reader@example.test")
    user.user_groups.add(UserGroup.objects.get(name="BI-UG-AUD", folder=other))
    seen = m.AppliedControl.objects.create(name="Seen", folder=other)

    answer = signed_in(user).get(
        "/api/guard/versions/",
        {"at": "applied-controls", "ids": f"{control.pk},{seen.pk}"},
    )

    assert list(answer.json()["versions"]) == [str(seen.pk)]


def test_a_field_that_the_reader_does_not_see_is_not_told(anna, control, monkeypatch):
    opened = tag(anna, "applied-controls", control)
    m.AppliedControl.objects.filter(pk=control.pk).update(status="active")
    shown = saves._shown
    monkeypatch.setattr(
        saves,
        "_shown",
        lambda *a: {k: v for k, v in shown(*a).items() if k != "status"},
    )
    answer = save(anna, "applied-controls", control, opened, status="deprecated")
    [change] = stale(answer)["changes"]
    assert "stored" not in change
    assert "active" not in answer.content.decode().replace("is_active", "")


@pytest.mark.parametrize(
    "at",
    [
        "",
        "nothing-here",
        "chat/sessions",
        "../admin",
        "iam/current-user",
        "guard/versions",
    ],
)
def test_an_address_without_records_has_no_tags(anna, at, control):
    answer = anna.get("/api/guard/versions/", {"at": at, "ids": str(control.pk)})
    assert answer.status_code == 404


def test_an_asset_has_a_tag_although_upstream_masks_it_in_its_own_way(
    anna, marta, domain
):
    asset = m.Asset.objects.create(name="Pump", folder=domain)
    opened = tag(anna, "assets", asset)
    assert save(marta, "assets", asset, description="Hers").status_code == 200
    stale(save(anna, "assets", asset, opened, description="His"))


def test_a_kind_of_record_that_is_only_shown_has_no_tag(anna, domain):
    from metrology.models import BuiltinMetricSample

    sample = BuiltinMetricSample.objects.first() or BuiltinMetricSample.objects.create(
        object=domain, date=date(2026, 1, 1), metrics={}
    )
    answer = anna.get(
        "/api/guard/versions/",
        {"at": "metrology/builtin-metric-samples", "ids": str(sample.pk)},
    )
    assert (answer.status_code, answer.json()) == (200, {"versions": {}})


def test_many_records_at_once_get_the_same_tags_with_few_queries(
    anna, marta, domain, risk, django_assert_max_num_queries
):
    controls = [
        m.AppliedControl.objects.create(name=f"C{i}", folder=domain) for i in range(20)
    ]
    controls[3].owner.add(m.Actor.objects.get(user=anna.user))
    save(marta, "applied-controls", controls[4], status="active")
    risks = [
        m.RiskScenario.objects.create(
            name=f"R{i}", risk_assessment=risk.risk_assessment
        )
        for i in range(20)
    ]
    risks[5].applied_controls.set(controls[:3])
    for at, rows in (("applied-controls", controls), ("risk-scenarios", risks)):
        one_by_one = {str(row.pk): tag(anna, at, row) for row in rows}
        ids = ",".join([*one_by_one, "nonsense", str(domain.pk)])
        with django_assert_max_num_queries(MOST_QUERIES[at]):
            answer = anna.get("/api/guard/versions/", {"at": at, "ids": ids})
        assert answer.json()["versions"] == one_by_one


def test_at_most_100_records_at_once(anna, control):
    ids = ",".join([str(control.pk)] * 101)
    answer = anna.get("/api/guard/versions/", {"at": "applied-controls", "ids": ids})
    assert answer.status_code == 400


def test_the_tags_need_a_person_who_is_signed_in(control):
    answer = APIClient().get(
        "/api/guard/versions/", {"at": "applied-controls", "ids": str(control.pk)}
    )
    assert answer.status_code == 401


# The mode


@pytest.mark.parametrize(
    "rules, status, logged",
    [
        ({}, 200, True),
        ({"guard.stale_save": "report"}, 200, True),
        ({"guard.stale_save": "off"}, 200, False),
        ({"guard.stale_save": "enforce"}, 409, False),
        ({"guard.stale_save": "refuse"}, 409, False),
    ],
)
def test_the_mode(anna, control, settings, rules, status, logged):
    opened = tag(anna, "applied-controls", control)
    m.AppliedControl.objects.filter(pk=control.pk).update(status="active")
    settings.GUARD_RULES = rules
    with capture_logs() as logs:
        answer = save(anna, "applied-controls", control, opened, status="deprecated")
    assert answer.status_code == status
    found = [e for e in logs if e["event"] == "guard.would_refuse"]
    assert bool(found) is logged
    assert all("active" not in str(e) for e in found)  # field names only


def test_upstreams_own_tests_are_not_refused(anna, control, settings):
    opened = tag(anna, "applied-controls", control)
    m.AppliedControl.objects.filter(pk=control.pk).update(status="active")
    settings.GUARD_REPORT_ONLY = True
    answer = save(anna, "applied-controls", control, opened, status="deprecated")
    assert answer.status_code == 200


def test_connecting_twice_changes_nothing():
    before = upstream_serializers.BaseModelSerializer.update
    saves.connect()
    assert upstream_serializers.BaseModelSerializer.update is before
