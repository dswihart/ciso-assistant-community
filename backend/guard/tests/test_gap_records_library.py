"""What a new version of a library hides without deleting it (AD-9).

Upstream itself hides requirements and questions while people work: groups are selected, and a
question can depend on another answer. So these updates are not refused. The tests hold what
matters: everything that somebody gave is still stored, and it shows again when the condition is
met again.
"""

import pytest
from django.db.models import ProtectedError
from django.utils import timezone

from automation.models import PostureAssessment, PostureResult, PostureRun
from core import models as m
from core.cel_service import build_cel_context
from guard.tests.test_records import (  # noqa: F401
    NEW_SCALE,
    SCALE,
    WORK,
    assert_refused,
    audit_in,
    choose,
    client,
    domain,
    fields,
    load,
    loaded,
    lock,
    question,
    requirement,
    row,
    store,
    update,
    urn,
)
from sec_intel.models import Technique, TTPCatalog
from threat_modeling.models import ThreatModel, ThreatModelNode

# ruff: noqa: F811

pytestmark = pytest.mark.django_db


def groups(*names):
    return {
        "implementation_groups_definition": [
            {"ref_id": name, "name": f"Group {name}"} for name in names
        ]
    }


def shown(audit):
    rows = audit.get_requirement_assessments(include_non_assessable=False)
    return [row.requirement.ref_id for row in rows]


def stored(audit):
    """All that people gave in this audit."""
    rows = audit.requirement_assessments.values_list(
        "requirement__ref_id",
        "status",
        "result",
        "score",
        "documentation_score",
        "is_scored",
        "observation",
    )
    answers = m.Answer.objects.filter(
        requirement_assessment__compliance_assessment=audit
    ).values_list("question__urn", "value", "selected_choices__value")
    return set(rows), {(asked, str(value), chosen) for asked, value, chosen in answers}


@pytest.mark.parametrize("locked", [False, True])
def test_a_requirement_that_goes_to_another_group_keeps_its_work(
    client, domain, locked
):
    load(
        1,
        requirement("A.1", implementation_groups=["G1"]),
        requirement("A.2", implementation_groups=["G1"]),
        **groups("G1", "G2"),
    )
    audit = audit_in(domain, selected_implementation_groups=["G1"])
    WORK["result"](row(audit, "A.2"))
    WORK["observation"](row(audit, "A.2"))
    if locked:
        lock(audit)
    before = stored(audit)
    store(
        2,
        requirement("A.1", implementation_groups=["G1"]),
        requirement("A.2", implementation_groups=["G2"]),
        **groups("G1", "G2"),
    )

    assert update(client).json() == {"status": "success"}

    audit.refresh_from_db()
    assert stored(audit) == before
    assert shown(audit) == ["A.1"]
    audit.selected_implementation_groups = ["G1", "G2"]
    assert shown(audit) == ["A.1", "A.2"]


def test_a_group_that_is_gone_takes_no_work_along(client, domain):
    load(
        1,
        requirement("A.1", implementation_groups=["G1"]),
        requirement("A.2", implementation_groups=["G2"]),
        **groups("G1", "G2"),
    )
    part = audit_in(domain, selected_implementation_groups=["G1", "G2"])
    only = audit_in(domain, selected_implementation_groups=["G2"])
    for audit in part, only:
        WORK["result"](row(audit, "A.2"))
    before = stored(part), stored(only)
    store(
        2,
        requirement("A.1", implementation_groups=["G1"]),
        requirement("A.2", implementation_groups=["G3"]),
        **groups("G1", "G3"),
    )

    assert update(client).json() == {"status": "success"}

    part.refresh_from_db()
    only.refresh_from_db()
    assert (stored(part), stored(only)) == before
    assert (part.selected_implementation_groups, shown(part)) == (["G1"], ["A.1"])
    # Without a group the audit shows everything.
    assert (only.selected_implementation_groups, shown(only)) == ([], ["A.1", "A.2"])


def test_a_requirement_with_a_new_visibility_rule_keeps_its_work(client, domain):
    load(1, requirement("A.1"), requirement("A.2"))
    audit = audit_in(domain)
    WORK["result"](row(audit, "A.2"))
    before = stored(audit)
    store(2, requirement("A.1"), requirement("A.2", visibility_expression="false"))

    assert update(client).json() == {"status": "success"}

    audit = m.ComplianceAssessment.objects.get(pk=audit.pk)
    assert stored(audit) == before
    assert build_cel_context(audit)[1] == {urn("req_node", "test:A.2").lower()}
    # The next version can take the rule back.
    store(3, requirement("A.1"), requirement("A.2"))
    assert update(client).json() == {"status": "success"}
    assert build_cel_context(audit)[1] == set()
    assert stored(audit) == before


@pytest.mark.parametrize("locked", [False, True])
def test_a_question_with_a_new_condition_keeps_its_answer(client, domain, locked):
    load(
        1, requirement("A.1", question("Q1", "Yes", "No"), question("Q2", "Yes", "No"))
    )
    audit = audit_in(domain)
    choose(audit, "Q1", "No")
    choose(audit, "Q2", "Yes")
    if locked:
        lock(audit)
    before = stored(audit)
    own = urn("req_node", "test:Q1")
    condition = {"question": own, "answers": [f"{own}:choice:yes"], "condition": "any"}
    store(
        2,
        requirement(
            "A.1",
            question("Q1", "Yes", "No"),
            question("Q2", "Yes", "No", depends_on=condition),
        ),
    )

    assert update(client).json() == {"status": "success"}

    assert stored(audit) == before
    assert row(audit, "A.1").get_visible_questions_counts() == (1, 1)
    if not locked:
        choose(audit, "Q1", "Yes")
        assert row(audit, "A.1").get_visible_questions_counts() == (2, 2)
        assert row(audit, "A.1").result == "compliant"


def test_an_update_may_not_close_a_requirement_with_an_answer(client, domain):
    """As long as the second question is open there is no result, only the answer."""
    asked = question("Q1", "Yes", "No"), question("Q2", "Yes", "No")
    load(1, requirement("A.1", *asked))
    audit = audit_in(domain)
    choose(audit, "Q1", "Yes")
    assert row(audit, "A.1").result == "not_assessed"
    store(2, requirement("A.1", *asked, assessable=False))

    assert_refused(update(client), "A.1", "not assessable")
    assert row(audit, "A.1").requirement.assessable is True


def test_a_scale_of_its_own_leaves_the_score_of_a_requirement(client, domain):
    load(1, requirement("A.1"), **SCALE)
    audit = audit_in(domain)
    fields(score=50, documentation_score=30, is_scored=True)(row(audit, "A.1"))
    before = stored(audit)
    store(2, requirement("A.1", min_score=0, max_score=10), **SCALE)

    assert update(client).json() == {"status": "success"}
    assert stored(audit) == before


@pytest.mark.parametrize("action", ["clamp", "rule_of_three", "reset"])
def test_an_audit_with_a_scale_of_its_own_keeps_its_scores(client, domain, action):
    load(1, requirement("A.1"), **SCALE)
    audit = audit_in(domain, min_score=0, max_score=60)
    fields(score=50, documentation_score=30, is_scored=True)(row(audit, "A.1"))
    before = stored(audit)
    store(2, requirement("A.1"), **NEW_SCALE)

    assert update(client, action).json() == {"status": "success"}
    assert stored(audit) == before


# Which other records hold work on the catalogue


def posture_of(domain, **values):
    assessment = PostureAssessment.objects.create(
        name="Servers",
        folder=domain,
        framework=m.Framework.objects.get(urn=urn("framework", "test")),
    )
    return PostureResult.objects.create(
        run=PostureRun.objects.create(
            posture_assessment=assessment, started_at=timezone.now()
        ),
        requirement=m.RequirementNode.objects.get(ref_id="A.2"),
        asset=m.Asset.objects.create(name="Server", folder=domain),
        timestamp=timezone.now(),
        **values,
    )


@pytest.mark.parametrize("values", [{"result": "fail"}, {"message": "Not reachable"}])
def test_an_update_may_not_drop_a_requirement_with_a_posture_result(
    client, domain, values
):
    load(1, requirement("A.1"), requirement("A.2"))
    result = posture_of(domain, **values)
    store(2, requirement("A.1"))

    assert_refused(update(client), "A.2", "1 posture result")
    result.refresh_from_db()
    assert loaded().version == 1


def test_an_update_may_drop_a_requirement_that_was_never_checked(client, domain):
    load(1, requirement("A.1"), requirement("A.2"))
    posture_of(domain)
    store(2, requirement("A.1"))

    assert update(client).json() == {"status": "success"}
    assert not PostureResult.objects.exists()


def test_people_may_still_delete_a_posture_assessment(domain):
    load(1, requirement("A.1"), requirement("A.2"))
    posture_of(domain, result="fail").run.posture_assessment.delete()
    assert not PostureResult.objects.exists()


def test_an_assignment_stays_when_its_requirement_goes(client, domain):
    """It belongs to the audit. An assignment alone is planning, and no work."""
    load(1, requirement("A.1"), requirement("A.2"))
    audit = audit_in(domain)
    assignment = m.RequirementAssignment.objects.create(
        compliance_assessment=audit, folder=domain, status="in_progress"
    )
    assignment.requirement_assessments.set(audit.requirement_assessments.all())
    store(2, requirement("A.1"))

    assert update(client).json() == {"status": "success"}
    left = assignment.requirement_assessments.values_list("requirement__ref_id")
    assert list(left) == [("A.1",)]


def test_upstream_keeps_a_library_that_a_threat_model_uses(domain):
    """So records.py needs no rule for the nodes. An update never deletes a technique."""
    load(1, requirement("A.1"))
    catalog = TTPCatalog.objects.create(
        name="Catalog", urn=urn("ttp_catalog", "test"), library=loaded()
    )
    technique = Technique.objects.create(
        name="Technique",
        urn=urn("technique", "test"),
        library=loaded(),
        catalog=catalog,
    )
    model = ThreatModel.objects.create(name="Model", folder=domain, catalog=catalog)
    node = ThreatModelNode.objects.create(threat_model=model, technique=technique)

    with pytest.raises(ProtectedError):
        loaded().delete()
    node.refresh_from_db()
    assert node.technique == technique
