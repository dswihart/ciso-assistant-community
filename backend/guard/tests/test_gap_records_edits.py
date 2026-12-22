"""AD-9 at the addresses for one object and for many: questions, options, requirements,
frameworks. And what the deletion of a domain leaves in the other domains."""

import pytest
from django.db import transaction

from core import models as m
from guard.policy import records
from guard.tests.test_records import (  # noqa: F401
    WORK,
    audit_in,
    choose,
    client,
    domain,
    load,
    lock,
    new_domain,
    other,
    question,
    requirement,
    row,
    urn,
    with_text,
)
from iam.models import Folder

# ruff: noqa: F811

pytestmark = pytest.mark.django_db


# One object


@pytest.fixture
def audit(domain):
    """Q1 is answered with Yes, Q2 has no answer. A.2 has nothing at all."""
    load(
        1,
        requirement("A.1", question("Q1", "Yes", "No"), question("Q2", "Yes", "No")),
        requirement("A.2"),
    )
    audit = audit_in(domain)
    choose(audit, "Q1", "Yes")
    return audit


def answer_to(audit, name):
    return m.Answer.objects.get(
        requirement_assessment__compliance_assessment=audit, question__text=f"{name}?"
    )


def delete(client, address):
    with transaction.atomic():
        return client.delete(address)


def patch(client, address, **values):
    with transaction.atomic():
        return client.patch(address, values, format="json")


def test_a_question_goes_only_without_an_answer(client, audit):
    given, empty = answer_to(audit, "Q1").question, answer_to(audit, "Q2").question

    answer = delete(client, f"/api/questions/{given.pk}/")
    assert answer.status_code == 400
    assert "guard." in answer.content.decode()
    assert answer_to(audit, "Q1").selected_choices.get().value == "Yes"

    assert delete(client, f"/api/questions/{empty.pk}/").status_code == 204
    assert row(audit, "A.1").answers.count() == 1


def test_an_option_goes_only_when_nobody_chose_it(client, audit):
    yes, no = answer_to(audit, "Q1").question.choices.order_by("-value")

    answer = delete(client, f"/api/question-choices/{yes.pk}/")
    assert answer.status_code == 400
    assert "guard.chosen_answer" in answer.content.decode()
    assert answer_to(audit, "Q1").selected_choices.get() == yes

    assert delete(client, f"/api/question-choices/{no.pk}/").status_code == 204


def test_a_question_of_a_locked_audit_stays(client, audit):
    empty = answer_to(audit, "Q2").question
    lock(audit)

    answer = delete(client, f"/api/questions/{empty.pk}/")
    assert answer.status_code == 400
    assert "guard.assessed_work" in answer.content.decode()
    assert answer_to(audit, "Q2")


def test_a_question_keeps_its_type_when_it_has_an_answer(client, audit):
    given, empty = answer_to(audit, "Q1").question, answer_to(audit, "Q2").question

    address = f"/api/questions/{given.pk}/"
    assert patch(client, address, type="text", text="New").status_code == 400
    given.refresh_from_db()
    assert (given.type, given.text) == ("unique_choice", "Q1?")

    address = f"/api/questions/{empty.pk}/"
    assert patch(client, address, type="text", text="New").status_code == 200


def test_a_question_with_an_answer_stays_at_its_requirement(client, audit):
    given, empty = answer_to(audit, "Q1").question, answer_to(audit, "Q2").question
    here, there = row(audit, "A.1").requirement, row(audit, "A.2").requirement

    address = f"/api/questions/{given.pk}/"
    assert patch(client, address, requirement_node=str(there.pk)).status_code == 400
    given.refresh_from_db()
    assert given.requirement_node == here

    address = f"/api/questions/{empty.pk}/"
    assert patch(client, address, requirement_node=str(there.pk)).status_code == 200


def test_a_chosen_option_stays_at_its_question(client, audit):
    """The answer would stay and lose its value."""
    yes, no = answer_to(audit, "Q1").question.choices.order_by("-value")
    there = answer_to(audit, "Q2").question

    address = f"/api/question-choices/{yes.pk}/"
    assert patch(client, address, question=str(there.pk)).status_code == 400
    yes.refresh_from_db()
    assert yes.question == answer_to(audit, "Q1").question

    address = f"/api/question-choices/{no.pk}/"
    assert patch(client, address, question=str(there.pk)).status_code == 200


def test_a_requirement_with_work_stays_in_its_framework(client, audit):
    foreign = m.Framework.objects.create(name="Other", urn=urn("framework", "other"))
    worked, empty = row(audit, "A.1").requirement, row(audit, "A.2").requirement

    address = f"/api/requirement-nodes/{worked.pk}/"
    answer = patch(client, address, framework=str(foreign.pk))
    assert answer.status_code == 400
    assert "guard.assessed_work" in answer.content.decode()
    worked.refresh_from_db()
    assert worked.framework == audit.framework

    address = f"/api/requirement-nodes/{empty.pk}/"
    assert patch(client, address, framework=str(foreign.pk)).status_code == 200


def test_a_requirement_with_work_stays_assessable(client, audit):
    worked, empty = row(audit, "A.1").requirement, row(audit, "A.2").requirement

    address = f"/api/requirement-nodes/{worked.pk}/"
    answer = patch(client, address, assessable=False)
    assert answer.status_code == 400
    assert "guard.assessed_work" in answer.content.decode()
    worked.refresh_from_db()
    assert worked.assessable is True
    assert patch(client, address, description="New text").status_code == 200

    address = f"/api/requirement-nodes/{empty.pk}/"
    assert patch(client, address, assessable=False).status_code == 200


def test_a_requirement_of_a_locked_audit_stays_assessable(client, audit):
    lock(audit)
    address = f"/api/requirement-nodes/{row(audit, 'A.2').requirement_id}/"
    assert patch(client, address, assessable=False).status_code == 400


def test_a_new_question_or_option_leaves_the_work_in_place(client, audit):
    """Q2 is answered first, so that the requirement has a result."""
    choose(audit, "Q2", "Yes")
    before = row(audit, "A.1").result, row(audit, "A.1").score
    assert before[0] == "compliant"
    node = row(audit, "A.1").requirement

    values = {
        "requirement_node": str(node.pk),
        "urn": urn("question", "q3"),
        "text": "Q3?",
        "type": "text",
        "folder": str(node.folder_id),
    }
    answer = client.post("/api/questions/", values, format="json")
    assert answer.status_code == 201, answer.content
    values = {
        "question": str(answer_to(audit, "Q1").question_id),
        "value": "Partly",
        "folder": str(node.folder_id),
    }
    answer = client.post("/api/question-choices/", values, format="json")
    assert answer.status_code == 201, answer.content

    assert (row(audit, "A.1").result, row(audit, "A.1").score) == before
    assert answer_to(audit, "Q1").selected_choices.get().value == "Yes"


def test_a_loaded_framework_is_not_edited_by_hand(client, audit):
    """Upstream refuses that, for each object with an URN."""
    before = audit.framework.max_score
    answer = patch(client, f"/api/frameworks/{audit.framework_id}/", max_score=5)
    assert answer.status_code == 403
    audit.framework.refresh_from_db()
    assert audit.framework.max_score == before


# Many objects


def batch(client, name, action, *objects, **more):
    data = {"action": action, "ids": [str(one.pk) for one in objects], **more}
    answer = client.post(f"/api/{name}/batch-action/", data, format="json")
    assert answer.status_code == 200, answer.content
    done = answer.json()
    return tuple([one["id"] for one in done[key]] for key in ("succeeded", "failed"))


@pytest.fixture
def own(domain):
    """A framework that somebody made by hand. Upstream skips objects with an URN in a batch."""
    framework = m.Framework.objects.create(name="Own", folder=domain)
    for name in "B.1", "B.2":
        node = m.RequirementNode.objects.create(
            framework=framework,
            ref_id=name,
            name=name,
            assessable=True,
            folder=domain,
        )
        asked = m.Question.objects.create(
            requirement_node=node,
            urn=urn("question", name),
            text=f"{name}?",
            type="unique_choice",
            folder=domain,
        )
        for value in "Yes", "No":
            m.QuestionChoice.objects.create(question=asked, value=value, folder=domain)
    return audit_of(framework, domain)


def audit_of(framework, folder):
    audit = m.ComplianceAssessment.objects.create(
        name=f"Audit in {folder}", framework=framework, folder=folder
    )
    audit.create_requirement_assessments()
    return audit


def test_a_batch_leaves_the_loaded_catalogue_alone(client, audit):
    answer = answer_to(audit, "Q1")
    for name, one in (
        ("frameworks", audit.framework),
        ("requirement-nodes", row(audit, "A.2").requirement),
        ("questions", answer.question),
        ("question-choices", answer.selected_choices.get()),
    ):
        assert batch(client, name, "delete", one) == ([], [str(one.pk)])
        one.refresh_from_db()


def test_a_batch_deletes_only_requirements_without_work(client, own):
    worked, empty = row(own, "B.1").requirement, row(own, "B.2").requirement
    m.Answer.objects.filter(question__requirement_node=worked).update(value="Text")

    done = batch(client, "requirement-nodes", "delete", worked, empty)

    assert done == ([str(empty.pk)], [str(worked.pk)])
    # Nothing of the refused one is gone.
    assert worked.questions.get().choices.count() == 2
    assert row(own, "B.1").answers.get().value == "Text"
    assert not m.RequirementNode.objects.filter(pk=empty.pk).exists()


def test_a_batch_deletes_no_framework_with_work(client, own):
    WORK["result"](row(own, "B.1"))
    before = m.Question.objects.count(), m.QuestionChoice.objects.count()

    done = batch(client, "frameworks", "delete", own.framework)

    assert done == ([], [str(own.framework_id)])
    assert (m.Question.objects.count(), m.QuestionChoice.objects.count()) == before
    assert own.requirement_assessments.count() == 2


def test_a_batch_deletes_no_chosen_option(client, own):
    answer = row(own, "B.1").answers.get()
    yes, no = answer.question.choices.order_by("-value")
    answer.selected_choices.add(yes)

    done = batch(client, "question-choices", "delete", yes, no)

    assert done == ([str(no.pk)], [str(yes.pk)])
    assert answer.selected_choices.get() == yes


def test_a_batch_changes_only_requirements_without_work(client, own):
    worked, empty = row(own, "B.1").requirement, row(own, "B.2").requirement
    WORK["result"](row(own, "B.1"))

    change = {"field": "assessable", "value": False}
    done = batch(client, "requirement-nodes", "change_field", worked, empty, **change)

    assert done == ([str(empty.pk)], [str(worked.pk)])
    worked.refresh_from_db()
    empty.refresh_from_db()
    assert (worked.assessable, empty.assessable) == (True, False)


def test_a_batch_moves_no_chosen_option(client, own):
    answer, there = row(own, "B.1").answers.get(), row(own, "B.2").answers.get()
    yes, no = answer.question.choices.order_by("-value")
    answer.selected_choices.add(yes)

    change = {"field": "question", "value": str(there.question_id)}
    done = batch(client, "question-choices", "change_field", yes, no, **change)

    assert done == ([str(no.pk)], [str(yes.pk)])
    yes.refresh_from_db()
    assert yes.question == answer.question


# A reference control goes, and applied controls were made from it


def test_a_reference_control_in_use_is_not_deleted(client, domain, other):
    model = m.ReferenceControl.objects.create(name="Backups", folder=domain)
    here, there = (
        m.AppliedControl.objects.create(
            name=folder.name, folder=folder, reference_control=model
        )
        for folder in (domain, other)
    )

    answer = delete(client, f"/api/reference-controls/{model.pk}/")
    assert answer.status_code == 400
    assert "guard.control_in_use" in answer.content.decode()
    assert "2 applied controls" in answer.content.decode()
    assert batch(client, "reference-controls", "delete", model) == ([], [str(model.pk)])
    with pytest.raises(records.Refused, match="Backups"), transaction.atomic():
        m.ReferenceControl.objects.filter(pk=model.pk).delete()
    here.refresh_from_db()
    there.refresh_from_db()
    assert here.reference_control == there.reference_control == model


def test_a_reference_control_that_nobody_uses_is_deleted(client, domain):
    model = m.ReferenceControl.objects.create(name="Backups", folder=domain)
    control = m.AppliedControl.objects.create(
        name="Here", folder=domain, reference_control=model
    )
    assert delete(client, f"/api/applied-controls/{control.pk}/").status_code == 204
    assert delete(client, f"/api/reference-controls/{model.pk}/").status_code == 204
    assert not m.ReferenceControl.objects.filter(pk=model.pk).exists()


# A domain goes, and another one used what it holds


def test_a_domain_does_not_take_the_controls_of_another_one_along(
    client, domain, other
):
    model = m.ReferenceControl.objects.create(name="Backups", folder=domain)
    here = m.AppliedControl.objects.create(
        name="Here", folder=domain, reference_control=model
    )
    there = m.AppliedControl.objects.create(
        name="There", folder=other, reference_control=model
    )

    answer = delete(client, f"/api/folders/{domain.pk}/")
    assert answer.status_code == 400
    assert "guard.control_in_use" in answer.content.decode()
    assert batch(client, "folders", "delete", domain) == ([], [str(domain.pk)])
    here.refresh_from_db()
    there.refresh_from_db()

    there.reference_control = None
    there.save()
    assert delete(client, f"/api/folders/{domain.pk}/").status_code == 204
    there.refresh_from_db()
    assert not m.AppliedControl.objects.filter(pk=here.pk).exists()


def test_a_domain_does_not_take_the_audits_of_another_one_along(
    client, own, domain, other
):
    """The framework stands in one domain, and the other domain works with it."""
    audit = audit_of(own.framework, other)
    WORK["result"](row(audit, "B.1"))
    WORK["result"](row(own, "B.1"))

    answer = delete(client, f"/api/folders/{domain.pk}/")
    assert answer.status_code == 400
    assert "guard.assessed_work" in answer.content.decode()
    assert row(audit, "B.1").result == "compliant"
    assert own.requirement_assessments.count() == 2

    audit.delete()
    assert delete(client, f"/api/folders/{domain.pk}/").status_code == 204


def test_a_domain_does_not_take_the_answers_of_another_one_along(
    client, own, domain, other
):
    given = row(audit_of(own.framework, other), "B.1").answers.get()
    with_text(given)

    assert delete(client, f"/api/folders/{domain.pk}/").status_code == 400
    given.refresh_from_db()
    assert given.value == "As agreed"


def test_a_domain_goes_with_everything_below_it(client, own, domain):
    """The inner domain is part of what goes. Rows follow their audit, also when their own
    field names another domain, as old data can."""
    inner = Folder.objects.create(
        name="Inner", parent_folder=domain, content_type=Folder.ContentType.DOMAIN
    )
    audit = audit_of(own.framework, inner)
    WORK["result"](row(audit, "B.1"))
    with_text(row(audit, "B.2").answers.get())
    model = m.ReferenceControl.objects.create(name="Backups", folder=domain)
    m.AppliedControl.objects.create(name="In", folder=inner, reference_control=model)
    elsewhere = new_domain("Elsewhere")
    audit.requirement_assessments.update(folder=elsewhere)
    m.Answer.objects.update(folder=elsewhere)

    assert delete(client, f"/api/folders/{domain.pk}/").status_code == 204
    assert not m.RequirementAssessment.objects.exists()
    assert not m.AppliedControl.objects.exists()


def test_the_work_stays_when_a_linked_evidence_goes_with_its_domain(
    client, audit, other
):
    """Evidence belongs to its own domain. The other one loses the link, and nothing else."""
    evidence = m.Evidence.objects.create(name="Report", folder=other)
    WORK["observation"](row(audit, "A.2"))
    row(audit, "A.2").evidences.add(evidence)

    assert delete(client, f"/api/folders/{other.pk}/").status_code == 204

    assert row(audit, "A.2").observation == "Seen"
    assert not row(audit, "A.2").evidences.exists()


def test_a_query_that_deletes_domains_follows_the_same_rule(domain, other):
    model = m.ReferenceControl.objects.create(name="Backups", folder=domain)
    m.AppliedControl.objects.create(name="There", folder=other, reference_control=model)
    domains = Folder.objects.filter(pk=domain.pk)
    with pytest.raises(records.Refused, match="Backups"), transaction.atomic():
        domains.delete()
    assert domains.exists()
