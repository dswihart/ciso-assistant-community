"""A locked risk assessment and a locked audit take no change, through no door (AD-7).

A sync never replaces a rating with "not rated".
These tests set the rules to enforce.
"""

import json
from contextlib import contextmanager
from uuid import uuid4

import pytest
from django.apps import apps
from django.contrib.auth.models import Permission
from django.core.exceptions import ValidationError
from django.db import connection, transaction
from rest_framework.test import APIClient
from structlog.testing import capture_logs

from core import models as m
from core.views import RequirementAssignmentViewSet
from ebios_rm import helpers as ebios
from ebios_rm.models import EbiosRMStudy
from guard.policy import locks
from iam.models import Folder, Role, RoleAssignment, User, UserGroup
from tprm.models import Entity, EntityAssessment

pytestmark = pytest.mark.django_db

LOCK_RULES = (
    locks.LOCKED_RISKS,
    locks.LOCKED_AUDIT,
    locks.LOCKED_DELETE,
    locks.APPROVED_LOCK,
    locks.FIXED_AUDIT,
    locks.KEPT_RATING,
)
MATRIX = {
    "probability": [
        {"id": i, "abbreviation": n[0], "name": n, "description": n}
        for i, n in enumerate(("Low", "Medium", "High"))
    ],
    "impact": [
        {"id": i, "abbreviation": n[0], "name": n, "description": n}
        for i, n in enumerate(("Low", "Medium", "High"))
    ],
    "risk": [
        {"id": i, "abbreviation": n[0], "name": n, "description": n, "hexcolor": "#fff"}
        for i, n in enumerate(("Low", "Medium", "High"))
    ],
    "grid": [[0, 0, 1], [0, 1, 2], [1, 2, 2]],
}


@pytest.fixture(autouse=True)
def rules(settings):
    settings.GUARD_RULES = {
        **settings.GUARD_RULES,
        **dict.fromkeys(LOCK_RULES, "enforce"),
        locks.LOCKED_ASSIGNMENTS: "report",
    }
    return settings.GUARD_RULES


@pytest.fixture
def client():
    """An administrator who is signed in."""
    user = User.objects.create_superuser("admin@example.test")
    user.user_groups.add(UserGroup.objects.get(name="BI-UG-ADM"))
    client = APIClient()
    client.force_authenticate(user)
    client.user = user
    return client


@pytest.fixture
def domain():
    return Folder.objects.create(
        name="Domain",
        parent_folder=Folder.get_root_folder(),
        content_type=Folder.ContentType.DOMAIN,
    )


def assessment_in(folder, **fields):
    return m.RiskAssessment.objects.create(
        name=f"Assessment {uuid4()}",
        folder=folder,
        risk_matrix=m.RiskMatrix.objects.create(name="Matrix", json_definition=MATRIX),
        **fields,
    )


def risk_in(assessment, name="Fire", **fields):
    return m.RiskScenario.objects.create(
        name=name, risk_assessment=assessment, **fields
    )


def audit_in(folder):
    framework = m.Framework.objects.create(name=f"Framework {uuid4()}", folder=folder)
    for ref_id in ("R1", "R2"):
        node = m.RequirementNode.objects.create(
            framework=framework,
            ref_id=ref_id,
            urn=f"urn:guard:{uuid4()}",
            assessable=True,
            folder=folder,
        )
        m.Question.objects.create(
            requirement_node=node,
            urn=f"urn:guard:{uuid4()}",
            text="Why?",
            type="text",
            folder=folder,
        )
    audit = m.ComplianceAssessment.objects.create(
        name=f"Audit {uuid4()}", framework=framework, folder=folder
    )
    audit.create_requirement_assessments()
    return audit


def lock(record):
    """Without a signal, and so without the time that a form has for its links."""
    type(record).objects.filter(pk=record.pk).update(is_locked=True)
    record.refresh_from_db()
    connection.run_on_commit = []
    return record


def control_in(folder, **fields):
    return m.AppliedControl.objects.create(name=f"C {uuid4()}", folder=folder, **fields)


def values(record):
    """The saved row, without the time stamp."""
    row = type(record).objects.filter(pk=record.pk).values().first()
    if row:
        row.pop("updated_at")
    return row


def patch(client, address, data):
    return client.patch(address, data, format="json")


def batch(client, model, **data):
    return client.post(f"/api/{model}/batch-action/", data, format="json")


@contextmanager
def refused(words="guard."):
    with pytest.raises(ValidationError, match=words), transaction.atomic():
        yield


def assert_refused(answer, code, status=400):
    assert answer.status_code == status, answer.content
    assert code in answer.content.decode(), answer.content


@pytest.fixture
def risk(domain):
    """A rated risk in a locked assessment."""
    risk = risk_in(assessment_in(domain), current_proba=2, current_impact=2)
    lock(risk.risk_assessment)
    risk.refresh_from_db()
    return risk


@pytest.fixture
def row(domain):
    """A requirement of a locked audit."""
    audit = audit_in(domain)
    row = audit.requirement_assessments.first()
    lock(audit)
    return m.RequirementAssessment.objects.get(pk=row.pk)


# Risk assessments


def test_no_new_risk(client, risk):
    answer = client.post(
        "/api/risk-scenarios/",
        {"name": "Late", "risk_assessment": str(risk.risk_assessment_id)},
        format="json",
    )
    assert_refused(answer, locks.LOCKED_RISKS)
    assert m.RiskScenario.objects.count() == 1


def test_no_risk_from_an_import(risk):
    """What each import does in the end: a new record, and links."""
    with refused("Unlock it first"):
        risk_in(risk.risk_assessment, "Imported")
    with refused("Unlock it first"):
        risk.threats.add(m.Threat.objects.create(name="T", folder=risk.folder))


def test_no_risk_leaves(client, risk):
    assert_refused(client.delete(f"/api/risk-scenarios/{risk.pk}/"), locks.LOCKED_RISKS)
    answer = batch(client, "risk-scenarios", action="delete", ids=[str(risk.pk)])
    assert answer.json()["succeeded"] == []
    assert locks.LOCKED_RISKS in json.dumps(answer.json()["failed"])
    with refused():
        m.RiskScenario.objects.filter(pk=risk.pk).delete()
    assert m.RiskScenario.objects.filter(pk=risk.pk).exists()


def test_no_risk_moves_in_or_out(domain, risk):
    other = risk_in(assessment_in(domain), "Flood")
    before = values(risk), values(other)
    away, here = other.risk_assessment, risk.risk_assessment
    risk.risk_assessment, other.risk_assessment = away, here
    for moved in (risk, other):
        with refused():
            moved.save()
    assert (values(risk), values(other)) == before


def test_no_change_of_a_risk(client, risk):
    before = values(risk)
    risk.treatment = "avoid"
    with refused():
        risk.save()
    batch(
        client,
        "risk-scenarios",
        action="change_field",
        field="treatment",
        value="avoid",
        ids=[str(risk.pk)],
    )
    assert values(risk) == before


def test_no_link_from_either_side(domain, risk):
    control = control_in(domain)
    for change in (
        lambda: risk.applied_controls.add(control),
        lambda: control.risk_scenarios.add(risk),
    ):
        with refused():
            change()
    m.RiskScenario.applied_controls.through.objects.create(
        riskscenario=risk, appliedcontrol=control
    )
    for change in (
        lambda: risk.applied_controls.remove(control),
        lambda: risk.applied_controls.clear(),
        lambda: control.risk_scenarios.clear(),
        lambda: risk.applied_controls.set([]),
    ):
        with refused():
            change()
    assert list(risk.applied_controls.all()) == [control]


def test_a_refused_link_says_so_where_the_page_can_show_it(client, domain):
    """A page that was opened before the lock can still send its form. A list would not be shown."""
    work = lock(audit_in(domain)).requirement_assessments.first()
    links = {"requirement_assessments": [str(work.pk)]}
    new = {"name": "New", "folder": str(domain.pk), **links}
    evidence = m.Evidence.objects.create(name="Old", folder=domain)
    for answer in (
        client.post("/api/evidences/", new, format="json"),
        patch(client, f"/api/evidences/{evidence.pk}/", links),
        patch(client, f"/api/applied-controls/{control_in(domain).pk}/", links),
    ):
        assert_refused(answer, "guard.locked_audit")
        assert len(answer.json()["non_field_errors"]) == 1
    assert not m.Evidence.objects.filter(name="New").exists()


def test_no_change_of_the_assessment_itself(client, risk):
    assessment = risk.risk_assessment
    before = values(assessment)
    assessment.name = "New"
    with refused():
        assessment.save()
    with refused():
        assessment.authors.add(client.user.actor)
    assert values(assessment) == before


def test_a_save_without_a_change_is_fine(risk):
    risk.save()
    risk.risk_assessment.save()


def test_no_sync_and_no_ebios_sync(client, domain, risk, rules):
    rules["locked"] = "report"  # it would answer first
    m.RiskScenario.objects.filter(pk=risk.pk).update(
        residual_proba=0, residual_impact=0
    )
    m.RiskScenario.applied_controls.through.objects.create(
        riskscenario=risk, appliedcontrol=control_in(domain, status="active")
    )
    before = values(risk)
    for address in (
        f"/api/risk-scenarios/{risk.pk}/sync-to-actions/",
        f"/api/risk-assessments/{risk.risk_assessment_id}/sync-to-actions/",
    ):
        answer = client.post(f"{address}?dry_run=false", {}, format="json")
        assert_refused(answer, "riskAssessmentLocked", status=403)  # upstream's own rule
    risk.refresh_from_db()
    for record in (risk, risk.risk_assessment):
        with refused(locks.LOCKED_RISKS):
            record.sync_to_applied_controls(dry_run=False)
    with refused():
        ebios.sync_risk_assessment(risk.risk_assessment, {})
    assert values(risk) == before
    assert risk.applied_controls.count() == 1


def test_unlock_change_and_lock_again(client, risk):
    address = f"/api/risk-assessments/{risk.risk_assessment_id}/"
    assert patch(client, address, {"is_locked": False}).status_code == 200
    one = f"/api/risk-scenarios/{risk.pk}/"
    assert patch(client, one, {"name": "Flood"}).status_code == 200
    # The form sends the lock, the text and the links in one go.
    answer = patch(
        client,
        address,
        {"is_locked": True, "name": "Final", "authors": [str(client.user.actor.pk)]},
    )
    assert answer.status_code == 200, answer.content
    assessment = m.RiskAssessment.objects.get(pk=risk.risk_assessment_id)
    assert (assessment.is_locked, assessment.name) == (True, "Final")
    assert assessment.authors.count() == 1


def test_an_assessment_that_is_made_locked_can_be_filled(domain):
    """The import of a domain does this, in one transaction."""
    connection.run_on_commit = []
    with transaction.atomic():
        assessment = assessment_in(domain, is_locked=True)
        risk = risk_in(assessment)
        risk.threats.add(m.Threat.objects.create(name="T", folder=domain))
    connection.run_on_commit = []  # as the end of the transaction does
    with refused():
        risk_in(assessment, "Late")


@pytest.mark.django_db(transaction=True)
def test_the_end_of_a_transaction_ends_the_time_to_finish():
    with transaction.atomic():
        transaction.on_commit(locks._Begun("done"))
        assert locks.begun() == {"done"}
    assert locks.begun() == set()
    with pytest.raises(RuntimeError), transaction.atomic():
        transaction.on_commit(locks._Begun("failed"))
        raise RuntimeError
    assert locks.begun() == set()


def test_deleting(client, domain, risk):
    address = f"/api/risk-assessments/{risk.risk_assessment_id}/"
    assert_refused(client.delete(address), locks.LOCKED_DELETE)
    answer = batch(
        client, "risk-assessments", action="delete", ids=[str(risk.risk_assessment_id)]
    )
    assert locks.LOCKED_DELETE in json.dumps(answer.json()["failed"])
    # A whole domain goes as before, and so does an open assessment.
    other = risk_in(assessment_in(domain), "Flood")
    assert (
        client.delete(f"/api/risk-assessments/{other.risk_assessment_id}/").status_code
        == 204
    )
    domain.delete()
    assert not m.RiskScenario.objects.exists()


def test_the_study_of_a_locked_assessment_stays(client, domain, risk, rules):
    rules["modules"] = "report"  # EBIOS RM is off today
    study = EbiosRMStudy.objects.create(
        name="Study", folder=domain, risk_matrix=risk.risk_assessment.risk_matrix
    )
    assessments = m.RiskAssessment.objects.filter(pk=risk.risk_assessment_id)
    assessments.update(ebios_rm_study=study)
    address = f"/api/ebios-rm/studies/{study.pk}/"
    assert_refused(client.delete(address), locks.LOCKED_DELETE)
    assert m.RiskScenario.objects.filter(pk=risk.pk).exists()
    assessments.update(is_locked=False)
    assert client.delete(address).status_code == 204
    assert not assessments.exists()


@pytest.fixture
def supplier(domain):
    """An assessment of a supplier, with its locked audit in an enclave."""
    enclave = Folder.objects.create(
        name="Enclave", parent_folder=domain, content_type=Folder.ContentType.ENCLAVE
    )
    audit = audit_in(domain)
    m.ComplianceAssessment.objects.filter(pk=audit.pk).update(folder=enclave)
    return EntityAssessment.objects.create(
        name="Supplier",
        folder=domain,
        entity=Entity.objects.create(name="Entity", folder=domain),
        compliance_assessment=lock(audit),
    )


def test_an_enclave_is_not_a_domain(client, domain, supplier, rules):
    rules["modules"] = "report"  # third parties are off today
    audit = supplier.compliance_assessment
    address = f"/api/entity-assessments/{supplier.pk}/"
    assert_refused(client.delete(address), locks.LOCKED_DELETE)
    answer = batch(
        client, "entity-assessments", action="delete", ids=[str(supplier.pk)]
    )
    assert locks.LOCKED_DELETE in json.dumps(answer.json()["failed"])
    enclaves = Folder.objects.filter(pk=audit.folder_id)
    for start in (enclaves.get(), enclaves):
        with refused():
            start.delete()
    assert m.ComplianceAssessment.objects.filter(pk=audit.pk).exists()
    assert EntityAssessment.objects.filter(pk=supplier.pk).exists()
    # The enclave goes with its domain, and with an assessment that is open.
    m.ComplianceAssessment.objects.filter(pk=audit.pk).update(is_locked=False)
    assert client.delete(address).status_code == 204
    assert not enclaves.all().exists()


@pytest.mark.parametrize("many", [False, True])
def test_a_domain_takes_its_enclaves_along(domain, supplier, many):
    (Folder.objects.filter(pk=domain.pk) if many else domain).delete()
    assert not m.ComplianceAssessment.objects.exists()


def test_an_open_assessment_works_as_before(client, domain):
    assessment = assessment_in(domain)
    answer = client.post(
        "/api/risk-scenarios/",
        {"name": "Fire", "risk_assessment": str(assessment.pk)},
        format="json",
    )
    assert answer.status_code == 201, answer.content
    address = f"/api/risk-scenarios/{answer.json()['id']}/"
    data = {"name": "Flood", "applied_controls": [str(control_in(domain).pk)]}
    assert patch(client, address, data).status_code == 200
    assert client.delete(address).status_code == 204


# Audits


def test_no_change_of_a_requirement(client, row):
    before = values(row)
    audit = row.compliance_assessment
    client.post(
        f"/api/compliance-assessments/{audit.pk}/update_requirement/",
        {"urn": row.requirement.urn, "result": "compliant"},
        format="json",
    )
    batch(
        client,
        "requirement-assessments",
        action="change_field",
        field="result",
        value="compliant",
        ids=[str(row.pk)],
    )
    patch(client, f"/api/requirement-assessments/{row.pk}/", {"result": "compliant"})
    row.observation = "Late"
    with refused("Unlock it first"):
        row.save()
    assert values(row) == before


def test_no_change_of_an_answer(row, domain):
    answer = row.answers.get()
    answer.value = "Late"
    with refused():
        answer.save()
    with refused():
        answer.delete()
    with refused():
        m.AnswerAttachment.objects.create(
            answer=answer, filename="a.txt", folder=domain
        )
    answer.refresh_from_db()
    assert answer.value is None


def test_no_requirement_leaves(client, row):
    client.delete(f"/api/requirement-assessments/{row.pk}/")
    batch(client, "requirement-assessments", action="delete", ids=[str(row.pk)])
    with refused():
        row.delete()
    assert m.RequirementAssessment.objects.filter(pk=row.pk).exists()


def test_no_sync_of_a_locked_audit(client, row, domain, rules):
    rules["locked"] = "report"  # it would answer first
    through = m.RequirementAssessment.applied_controls.through
    through.objects.create(
        requirementassessment=row, appliedcontrol=control_in(domain, status="active")
    )
    address = f"/api/compliance-assessments/{row.compliance_assessment_id}"
    before = values(row)
    answer = client.post(f"{address}/syncToActions/?dry_run=false", {}, format="json")
    assert_refused(answer, "auditLocked", status=403)  # upstream's own rule
    with refused(locks.LOCKED_AUDIT):
        row.compliance_assessment.sync_to_applied_controls(dry_run=False)
    assert values(row) == before


def test_no_suggested_control_is_left_behind(row, domain):
    row.requirement.reference_controls.add(
        m.ReferenceControl.objects.create(name="Lock the door", folder=domain)
    )
    with refused():
        row.create_applied_controls_from_suggestions()
    assert row.create_applied_controls_from_suggestions(dry_run=True)
    assert not m.AppliedControl.objects.exists()


@pytest.fixture
def assignment(row, client):
    made = m.RequirementAssignment.objects.create(
        compliance_assessment=row.compliance_assessment, folder=row.folder
    )
    m.RequirementAssignment.requirement_assessments.through.objects.create(
        requirementassignment=made, requirementassessment=row
    )
    made.actor.add(client.user.actor)
    return made


@pytest.mark.parametrize("move", RequirementAssignmentViewSet.TRANSITIONS)
def test_an_assignment_changes_no_locked_requirement(client, row, assignment, move):
    """For each move that upstream knows, and each review state."""
    old, new = move
    address = f"/api/requirement-assignments/{assignment.pk}/set_status/"
    data = {"status": new, "reviewer_observation": "Please"}
    rows = m.RequirementAssessment.objects.filter(pk=row.pk)
    for state in {"", *m.RequirementAssessment.ReviewState.values}:
        rows.update(review_state=state)
        m.RequirementAssignment.objects.filter(pk=assignment.pk).update(status=old)
        before = values(row)
        answer = client.post(address, data, format="json")
        assert values(row) == before, state
        assignment.refresh_from_db()
        if state in ("changes_requested", "resubmitted"):
            assert_refused(answer, locks.LOCKED_AUDIT)
            assert assignment.status == old
        else:
            assert answer.status_code == 200, answer.content
            assert assignment.status == new


def set_status(client, assignment, status):
    address = f"/api/requirement-assignments/{assignment.pk}/set_status/"
    data = {"status": status, "reviewer_observation": "Please"}
    return client.post(address, data, format="json")


def test_nobody_is_assigned_in_a_locked_audit(client, row, assignment, rules):
    address = "/api/requirement-assignments/"
    one = f"{address}{assignment.pk}/"
    audit = row.compliance_assessment
    other = audit.requirement_assessments.exclude(pk=row.pk).get()
    new = {
        "compliance_assessment": str(audit.pk),
        "folder": str(row.folder_id),
        "requirement_assessments": [str(other.pk)],
        "actor": [str(client.user.actor.pk)],
    }
    many = {"ids": [str(assignment.pk)]}
    other_person = User.objects.create_user("other@example.test").actor
    before = values(assignment)
    rules[locks.LOCKED_ASSIGNMENTS] = "enforce"
    for answer in (
        set_status(client, assignment, "in_progress"),
        patch(client, one, {"actor": [str(other_person.pk)]}),
        patch(client, one, {"requirement_assessments": [str(other.pk)]}),
        client.post(address, new, format="json"),
        client.post(
            address, {**new, "compliance_assessment": audit.pk.int}, format="json"
        ),
        client.delete(one),
    ):
        assert_refused(answer, locks.LOCKED_ASSIGNMENTS)
    answer = batch(client, "requirement-assignments", action="delete", **many)
    assert answer.json()["succeeded"] == []
    assert locks.LOCKED_ASSIGNMENTS in json.dumps(answer.json()["failed"])
    with refused(locks.LOCKED_ASSIGNMENTS):  # what an import does in the end
        m.RequirementAssignment.objects.create(
            compliance_assessment=audit, folder=row.folder
        )
    assert values(assignment) == before
    assert assignment.actor.count() == assignment.requirement_assessments.count() == 1

    rules[locks.LOCKED_ASSIGNMENTS] = "report"
    assert set_status(client, assignment, "in_progress").status_code == 200
    rules[locks.LOCKED_ASSIGNMENTS] = "enforce"
    m.ComplianceAssessment.objects.update(is_locked=False)
    assert set_status(client, assignment, "draft").status_code == 200
    assert client.post(address, new, format="json").status_code == 201


@pytest.mark.parametrize(
    ("audit_rule", "assignment_rule", "refuses", "reports"),
    [
        ("report", "report", None, locks.LOCKED_AUDIT),
        ("off", "report", None, locks.LOCKED_ASSIGNMENTS),
        ("report", "off", None, locks.LOCKED_AUDIT),
        ("off", "off", None, None),
        ("enforce", "report", locks.LOCKED_AUDIT, None),
        ("report", "enforce", locks.LOCKED_ASSIGNMENTS, None),
        ("enforce", "enforce", locks.LOCKED_AUDIT, None),
    ],
)
def test_only_one_rule_answers_for_an_open_review(
    client, row, assignment, rules, audit_rule, assignment_rule, refuses, reports
):
    m.RequirementAssessment.objects.update(review_state="resubmitted")
    m.RequirementAssignment.objects.update(status="submitted")
    rules[locks.LOCKED_AUDIT] = audit_rule
    rules[locks.LOCKED_ASSIGNMENTS] = assignment_rule
    with capture_logs() as logs:
        answer = set_status(client, assignment, "closed")
    if refuses:
        assert_refused(answer, refuses)
        assert answer.content.decode().count("Nothing was changed") == 1
    else:
        assert answer.status_code == 200, answer.content
    lines = [one["rule"] for one in logs if one["event"] == "guard.would_refuse"]
    assert lines == ([reports] if reports else [])


@pytest.fixture
def campaign(client, domain, rules):
    """Two audits that wait for the start, one of them locked. Each has an assignment."""
    rules["modules"] = (
        "report"  # campaigns are switched off, and that rule answers first
    )
    made = m.Campaign.objects.create(name="Yearly", folder=domain)
    for name in "Open one", "Locked one":
        audit = audit_in(domain)
        given = m.RequirementAssignment.objects.create(
            compliance_assessment=audit, folder=domain
        )
        given.actor.add(client.user.actor)
        type(audit).objects.filter(pk=audit.pk).update(
            name=name, campaign=made, status="planned", is_locked=name == "Locked one"
        )
    connection.run_on_commit = []
    return made


def start(client, campaign):
    return client.post(f"/api/campaigns/{campaign.pk}/start/", {}, format="json")


@pytest.mark.parametrize("rule", [locks.LOCKED_ASSIGNMENTS, locks.LOCKED_AUDIT])
def test_a_campaign_does_not_start_with_a_locked_audit(client, campaign, rules, rule):
    """All of it or nothing, and the answer tells which audit has to be unlocked."""
    rules.update({locks.LOCKED_ASSIGNMENTS: "report", locks.LOCKED_AUDIT: "report"})
    rules[rule] = "enforce"
    answer = start(client, campaign)
    assert_refused(answer, rule)
    assert "Locked one" in answer.content.decode()
    assert "Open one" not in answer.content.decode()
    states = m.RequirementAssignment.objects.values_list("status", flat=True)
    assert set(states) == {"draft"}
    states = m.ComplianceAssessment.objects.values_list("status", flat=True)
    assert set(states) == {"planned"}
    assert not m.RequirementAssignmentEvent.objects.exists()

    m.ComplianceAssessment.objects.update(is_locked=False)
    answer = start(client, campaign)
    assert (answer.status_code, answer.json()["started"]) == (200, 2)


def test_a_campaign_starts_in_report_mode(client, campaign, rules):
    rules.update({locks.LOCKED_ASSIGNMENTS: "report", locks.LOCKED_AUDIT: "report"})
    answer = start(client, campaign)
    assert (answer.status_code, answer.json()["started"]) == (200, 2)


def test_the_name_of_a_locked_audit_is_only_for_its_readers(client, campaign, rules):
    """Somebody who may start the campaign, and may not read the audits in it."""
    rules[locks.LOCKED_ASSIGNMENTS] = "enforce"
    elsewhere = Folder.objects.create(
        name="Elsewhere",
        parent_folder=Folder.get_root_folder(),
        content_type=Folder.ContentType.DOMAIN,
    )
    m.Campaign.objects.filter(pk=campaign.pk).update(folder=elsewhere)
    role = Role.objects.create(name="Starts campaigns", folder=Folder.get_root_folder())
    names = "view_campaign", "add_campaign", "change_campaign", "view_folder"
    role.permissions.set(Permission.objects.filter(codename__in=names))
    person = User.objects.create_user("starter@example.test")
    given = RoleAssignment.objects.create(
        user=person, role=role, folder=Folder.get_root_folder(), is_recursive=True
    )
    given.perimeter_folders.add(elsewhere)
    client.force_authenticate(person)
    answer = start(client, campaign)
    assert_refused(answer, "This audit is locked.")
    assert "Locked one" not in answer.content.decode()


def test_an_assignment_of_an_open_audit(client, row, assignment):
    m.ComplianceAssessment.objects.update(is_locked=False)
    m.RequirementAssessment.objects.update(review_state="resubmitted")
    m.RequirementAssignment.objects.update(status="submitted")
    address = f"/api/requirement-assignments/{assignment.pk}/set_status/"
    assert client.post(address, {"status": "closed"}, format="json").status_code == 200
    row.refresh_from_db()
    assert row.review_state == "accepted"


def test_no_requirement_moves_to_another_audit(client, domain):
    here = audit_in(domain).requirement_assessments.first()
    there = audit_in(domain)
    answer = patch(
        client,
        f"/api/requirement-assessments/{here.pk}/",
        {"compliance_assessment": str(there.pk)},
    )
    assert_refused(answer, "immutable", status=403)  # upstream's own rule
    here.compliance_assessment = there
    with refused(locks.FIXED_AUDIT):
        here.save()
    here.refresh_from_db()
    assert here.compliance_assessment_id != there.pk


def test_an_open_audit_works_as_before(client, domain):
    row = audit_in(domain).requirement_assessments.first()
    address = f"/api/requirement-assessments/{row.pk}/"
    question = row.answers.get().question
    data = {
        "result": "compliant",
        "applied_controls": [str(control_in(domain).pk)],
        "answers": {question.urn: "Because"},
    }
    assert patch(client, address, data).status_code == 200
    audit = f"/api/compliance-assessments/{row.compliance_assessment_id}/"
    assert patch(client, audit, {"is_locked": True}).status_code == 200
    connection.run_on_commit = []
    assert patch(client, address, {"result": "non_compliant"}).status_code == 400
    assert patch(client, audit, {"is_locked": False}).status_code == 200
    assert patch(client, address, {"result": "non_compliant"}).status_code == 200


@pytest.mark.parametrize("make", [assessment_in, audit_in])
def test_the_lock_of_an_accepted_validation(client, domain, make):
    record = lock(make(domain))
    name = (
        "risk_assessments"
        if isinstance(record, m.RiskAssessment)
        else "compliance_assessments"
    )
    flow = m.ValidationFlow.objects.create(folder=domain)
    flow.set_items(name, [record])
    m.ValidationFlow.objects.filter(pk=flow.pk).update(status="accepted")
    address = f"/api/{name.replace('_', '-')}/{record.pk}/"
    assert_refused(patch(client, address, {"is_locked": False}), locks.APPROVED_LOCK)
    m.ValidationFlow.objects.filter(pk=flow.pk).update(status="revoked")
    assert patch(client, address, {"is_locked": False}).status_code == 200


# A risk acceptance writes the treatment of its risks, also under a lock


def acceptance_of(client, *risks):
    acceptance = m.RiskAcceptance.objects.create(
        name="Accept fire", folder=risks[0].folder, approver=client.user
    )
    acceptance.risk_scenarios.set(risks)
    return acceptance


def decide(client, acceptance, step):
    connection.run_on_commit = []  # each request has its own transaction
    data = {} if step == "submit" else {"justification": "Rare"}
    address = f"/api/risk-acceptances/{acceptance.pk}/{step}/"
    return client.post(address, data, format="json")


@pytest.mark.parametrize("mode", ["enforce", "report", "off"])
def test_accepting_and_revoking_under_a_lock(client, risk, rules, mode):
    rules.update(dict.fromkeys(LOCK_RULES, mode))
    acceptance = acceptance_of(client, risk)
    before = values(risk)
    with capture_logs() as logs:
        for step, treatment in (
            ("submit", before["treatment"]),
            ("accept", "accept"),
            ("revoke", "open"),
        ):
            answer = decide(client, acceptance, step)
            assert answer.status_code == 200, answer.content
            assert values(risk) == {**before, "treatment": treatment}
    assert not [line for line in logs if line["event"] == "guard.would_refuse"]
    acceptance.refresh_from_db()
    assert acceptance.state == "revoked"


def test_accepting_and_revoking_when_a_validation_holds_the_lock(client, risk):
    flow = m.ValidationFlow.objects.create(folder=risk.folder)
    flow.set_items("risk_assessments", [risk.risk_assessment])
    m.ValidationFlow.objects.filter(pk=flow.pk).update(status="accepted")
    acceptance = acceptance_of(client, risk)
    for step, treatment in (
        ("submit", "open"),
        ("accept", "accept"),
        ("revoke", "open"),
    ):
        assert decide(client, acceptance, step).status_code == 200
        assert values(risk)["treatment"] == treatment


def test_an_acceptance_of_a_locked_and_an_open_assessment(client, domain, risk):
    other = risk_in(assessment_in(domain), "Flood", current_proba=1, current_impact=1)
    acceptance = acceptance_of(client, risk, other)
    for step, treatment in (
        ("submit", "open"),
        ("accept", "accept"),
        ("revoke", "open"),
    ):
        assert decide(client, acceptance, step).status_code == 200
        assert {values(r)["treatment"] for r in (risk, other)} == {treatment}


def test_an_acceptance_writes_only_the_treatment_under_a_lock(client, risk):
    """Saving a risk calculates its level again, for example after a change of the matrix."""
    m.RiskScenario.objects.filter(pk=risk.pk).update(current_level=1)
    before = values(risk)
    acceptance = acceptance_of(client, risk)
    acceptance.set_state("accepted")
    assert values(risk) == {**before, "treatment": "accept"}
    # And only while it does so.
    risk.refresh_from_db()
    risk.treatment = "avoid"
    with refused(locks.LOCKED_RISKS):
        risk.save()
    address = f"/api/risk-scenarios/{risk.pk}/"
    assert_refused(patch(client, address, {"treatment": "avoid"}), "is locked")
    assert values(risk) == {**before, "treatment": "accept"}


def test_a_failed_decision_ends_the_permission_to_write(client, risk, monkeypatch):
    acceptance = acceptance_of(client, risk)

    def fails(scenario):
        raise RuntimeError("The database is gone.")

    monkeypatch.setattr(m.RiskScenario, "save", fails)
    with pytest.raises(RuntimeError), transaction.atomic():
        acceptance.set_state("accepted")
    assert locks.approval_effect.get() is False


# A sync loses no rating


def with_active_control(risk):
    risk.applied_controls.add(control_in(risk.folder, status="active"))
    return risk


@pytest.mark.parametrize(
    "residual",
    [{}, {"residual_proba": 0}, {"residual_impact": 0}],
    ids=["none", "half", "other half"],
)
def test_a_sync_leaves_a_risk_without_a_residual_rating(client, domain, residual):
    assessment = assessment_in(domain)
    rated = with_active_control(
        risk_in(assessment, current_proba=2, current_impact=2, **residual)
    )
    ready = with_active_control(
        risk_in(
            assessment,
            "Flood",
            current_proba=2,
            current_impact=2,
            residual_proba=0,
            residual_impact=0,
        )
    )
    address = f"/api/risk-assessments/{assessment.pk}/sync-to-actions/"
    for query in ("", "?dry_run=false"):
        answer = client.post(address + query, {"reset_residual": True}, format="json")
        assert [r["id"] for r in answer.json()["changes"]] == [str(ready.pk)]
    rated.refresh_from_db()
    ready.refresh_from_db()
    assert (rated.current_level, rated.applied_controls.count()) == (2, 1)
    assert (ready.current_level, ready.applied_controls.count()) == (0, 0)
    assert ready.residual_level == -1
    # The second sync, after the residual rating was reset.
    with_active_control(ready)
    client.post(f"{address}?dry_run=false", {}, format="json")
    ready.refresh_from_db()
    assert ready.current_level == 0


def test_a_risk_that_was_never_rated_still_syncs(domain):
    risk = with_active_control(risk_in(assessment_in(domain)))
    assert risk.sync_to_applied_controls(dry_run=False)
    assert risk.applied_controls.count() == 0


def test_an_ebios_sync_keeps_the_rating(domain):
    risk = risk_in(assessment_in(domain), current_proba=2, current_impact=2)
    ebios._set_risk_level(risk, -1, 1)
    assert (risk.current_proba, risk.current_impact) == (1, 2)
    ebios._set_risk_level(risk, 0, None)
    assert (risk.current_proba, risk.current_impact) == (1, 0)


# The switch


def test_report_changes_nothing_and_says_so(settings, client, risk, row, caplog):
    settings.GUARD_RULES = {}
    seen = []
    settings.GUARD_REPORT_ONLY = False
    original = locks.logger.warning
    try:
        locks.logger.warning = lambda event, **about: seen.append(
            (event, about["rule"])
        )
        risk_in(risk.risk_assessment, "Late")
        risk.treatment = "avoid"
        risk.save()
        row.result = "compliant"
        row.save()
        rated = with_active_control(
            risk_in(assessment_in(risk.folder), current_proba=2, current_impact=2)
        )
        rated.sync_to_applied_controls(dry_run=False)
        assert (
            client.delete(
                f"/api/risk-assessments/{risk.risk_assessment_id}/"
            ).status_code
            == 204
        )
    finally:
        locks.logger.warning = original
    assert rated.current_level == -1
    assert {event for event, _ in seen} == {"guard.would_refuse"}
    assert {rule for _, rule in seen} == {
        locks.LOCKED_RISKS,
        locks.LOCKED_AUDIT,
        locks.LOCKED_DELETE,
        locks.KEPT_RATING,
    }


def test_off_is_silent(settings, risk):
    settings.GUARD_RULES = {locks.LOCKED_RISKS: "off"}
    risk_in(risk.risk_assessment, "Late")


# The seam


def test_every_link_to_an_assessment_is_known():
    """A new model that hangs below an assessment has to be looked at."""
    below = {
        relation.related_model.__name__
        for whole in (*locks.WHOLES, *locks.PARTS)
        for relation in whole._meta.related_objects
        if relation.one_to_many and relation.on_delete.__name__ == "CASCADE"
    }
    assert below == {
        # In PARTS
        "Answer",
        "AnswerAttachment",
        "RequirementAssessment",
        "RiskScenario",
        # Work beside the assessment, not a part of what was approved
        *BESIDE,
    }
    assert apps.get_app_config("guard").ready


# Comments go on while an audit is locked. Assignments have a rule of their own.
BESIDE = {"Comment", "RequirementAssignment"}
