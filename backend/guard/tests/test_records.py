"""AD-9: a change of the catalogue takes no work out of an audit. AD-11: an import moves nothing."""

import ast
import inspect
import io
import json
from uuid import uuid4

import openpyxl
import pytest
import yaml
from django.core.files.base import ContentFile
from django.db import connection, transaction
from django.db.models import CASCADE
from django.db.models.signals import pre_delete, pre_save
from rest_framework.test import APIClient

from core import models as m
from guard import context
from guard.policy import records
from iam.models import Folder, User, UserGroup
from tprm.models import Contract, Entity, EntityAssessment, Representative, Solution

pytestmark = pytest.mark.django_db


# An installation to try the rules on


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
    return new_domain("Domain")


@pytest.fixture
def other():
    return new_domain("Other")


def new_domain(name):
    return Folder.objects.create(
        name=name,
        parent_folder=Folder.get_root_folder(),
        content_type=Folder.ContentType.DOMAIN,
    )


def urn(kind, name):
    return f"urn:guard:risk:{kind}:{name.lower()}"


def question(name, *options, urns=True, **more):
    """A question with answer options. The option Yes makes the requirement compliant."""
    own = urn("req_node", f"test:{name}")
    choices = [
        {
            "value": option,
            "add_score": 10 if option == "Yes" else 1,
            "compute_result": "compliant" if option == "Yes" else "non_compliant",
            **({"urn": f"{own}:choice:{option.lower()}"} if urns else {}),
        }
        for option in options
    ]
    return {
        own: {"type": "unique_choice", "text": f"{name}?", "choices": choices, **more}
    }


def requirement(ref_id, *questions, **more):
    asked = {key: value for one in questions for key, value in one.items()}
    return {
        "urn": urn("req_node", f"test:{ref_id}"),
        "ref_id": ref_id,
        "name": f"Requirement {ref_id}",
        "assessable": True,
        "depth": 1,
        **({"questions": asked} if asked else {}),
        **more,
    }


def framework(name, *requirements, **more):
    return {
        "urn": urn("framework", name),
        "ref_id": name,
        "name": f"Framework {name}",
        "requirement_nodes": list(requirements),
        **more,
    }


def store(version, *requirements, name="test", needs=(), objects=None, **more):
    """Put a version of a library into the store, as an upload does."""
    content = {
        "urn": urn("library", name),
        "ref_id": name,
        "name": f"Library {name}",
        "description": "For tests",
        "locale": "en",
        "version": version,
        "provider": "guard",
        "packager": "guard",
        "objects": objects or {"framework": framework(name, *requirements, **more)},
        **({"dependencies": [urn("library", n) for n in needs]} if needs else {}),
    }
    stored, error = m.StoredLibrary.store_library_content(
        yaml.safe_dump(content).encode()
    )
    assert error is None
    return stored


def load(*args, **kwargs):
    assert store(*args, **kwargs).load() is None


def loaded(name="test"):
    return m.LoadedLibrary.objects.get(urn=urn("library", name))


def is_loaded(name="test"):
    return m.LoadedLibrary.objects.filter(urn=urn("library", name)).exists()


def update(client, action=None, name="test"):
    address = f"/api/loaded-libraries/{loaded(name).pk}/update/"
    return client.get(address, {"action": action} if action else {})


def audit_in(folder, name="test", **fields):
    audit = m.ComplianceAssessment.objects.create(
        name=f"Audit {uuid4()}",
        framework=m.Framework.objects.get(urn=urn("framework", name)),
        folder=folder,
        **fields,
    )
    audit.create_requirement_assessments()
    return audit


def row(audit, ref_id):
    return audit.requirement_assessments.get(requirement__ref_id=ref_id)


def choose(audit, name, option):
    """Answer a question of an audit, as the audit page does."""
    answer = m.Answer.objects.get(
        requirement_assessment__compliance_assessment=audit,
        question__urn=urn("req_node", f"test:{name}"),
    )
    answer.selected_choices.set([answer.question.choices.get(value=option)])
    answer.requirement_assessment.compute_score_and_result()
    return answer


def lock(audit):
    audit.is_locked = True
    audit.save()


def assert_refused(answer, *words, code="guard.assessed_work", status=400, key="error"):
    assert answer.status_code == status, answer.content
    text = answer.json()[key]
    for word in (code, "Nothing was changed", *words):
        assert word in text, text


# AD-9: which work holds a requirement in place


def fields(**values):
    def put(row):
        for name, value in values.items():
            setattr(row, name, value)
        row.save()

    return put


def link(model, name, **more):
    return lambda row: getattr(row, name).add(
        model.objects.create(
            name=f"Made by a person {uuid4()}", folder=row.folder, **more
        )
    )


WORK = {
    "status": fields(status="in_progress"),
    "result": fields(result="compliant"),
    "extended_result": fields(extended_result="good_practice"),
    "score": fields(score=0, is_scored=True),
    "documentation_score": fields(documentation_score=0),
    "target_score": fields(target_score=3),
    "observation": fields(observation="Seen"),
    "respondent_alignment": fields(respondent_alignment="yes"),
    "review_state": fields(review_state="accepted"),
    "evidences": link(m.Evidence, "evidences"),
    "applied_controls": link(m.AppliedControl, "applied_controls"),
    "security_exceptions": link(m.SecurityException, "security_exceptions"),
    "comments": lambda row: row.comments.create(body="Why?", folder=row.folder),
    "findings": lambda row: row.findings.create(name="Gap", folder=row.folder),
    "validation": lambda row: m.ValidationFlow.objects.create(
        folder=row.folder
    ).set_items("requirement_assessments", [row]),
}


@pytest.mark.parametrize("kind", WORK)
def test_an_update_may_not_drop_a_requirement_with_work(client, domain, kind):
    load(1, requirement("A.1"), requirement("A.2"))
    audit = audit_in(domain)
    WORK[kind](row(audit, "A.2"))
    store(2, requirement("A.1", description="New text"))

    assert_refused(update(client), "A.2", "1 audit")

    # All of it is undone, not only the delete.
    assert row(audit, "A.2")
    assert loaded().version == 1
    assert row(audit, "A.1").requirement.description is None


def test_an_update_may_drop_a_requirement_that_nobody_touched(client, domain):
    load(1, requirement("A.1"), requirement("A.2"))
    audit = audit_in(domain)
    WORK["result"](row(audit, "A.1"))
    store(2, requirement("A.1", description="New text"), requirement("A.3"))

    assert update(client).json() == {"status": "success"}

    found = audit.requirement_assessments.values_list("requirement__ref_id", "result")
    assert set(found) == {("A.1", "compliant"), ("A.3", "not_assessed")}
    assert row(audit, "A.1").requirement.description == "New text"
    assert loaded().version == 2


def test_the_message_counts_the_audits(client, domain, other):
    load(1, requirement("A.1"), requirement("A.2"))
    for folder in domain, other, other:
        WORK["evidences"](row(audit_in(folder), "A.2"))
    audit_in(domain)  # nobody has worked on this one
    store(2, requirement("A.1"))

    assert_refused(update(client), "3 audits")


def test_an_update_may_not_drop_a_row_of_a_locked_audit(client, domain):
    load(1, requirement("A.1"), requirement("A.2"))
    audit = audit_in(domain)
    lock(audit)
    store(2, requirement("A.1"))

    assert_refused(update(client), "A.2", "locked audit")
    assert audit.requirement_assessments.count() == 2


def test_an_update_may_not_drop_a_requirement_that_a_finding_names(client, domain):
    """The audit can be gone and the finding still open."""
    load(1, requirement("A.1"), requirement("A.2"))
    finding = m.Finding.objects.create(
        name="Gap",
        folder=domain,
        requirement_node=m.RequirementNode.objects.get(ref_id="A.2"),
    )
    store(2, requirement("A.1"))

    assert_refused(update(client), "A.2", "finding")
    finding.refresh_from_db()
    assert finding.requirement_node.ref_id == "A.2"


# AD-9: answers


def with_text(answer):
    answer.value = "As agreed"
    answer.save()


def with_choice(answer):
    answer.selected_choices.add(answer.question.choices.first())


def with_file(answer):
    answer.attachments.create(
        file=ContentFile(b"x", name="x.txt"), filename="x.txt", folder=answer.folder
    )


@pytest.mark.parametrize("left", [[question("Q1", "Yes", "No")], []])
@pytest.mark.parametrize(
    "fill, code",
    [
        (with_text, "guard.assessed_work"),
        (with_choice, "guard.chosen_answer"),
        (with_file, "guard.assessed_work"),
    ],
)
def test_an_update_may_not_drop_a_question_with_an_answer(
    client, domain, fill, code, left
):
    load(
        1, requirement("A.1", question("Q1", "Yes", "No"), question("Q2", "Yes", "No"))
    )
    audit = audit_in(domain)
    answers = m.Answer.objects.filter(
        requirement_assessment__compliance_assessment=audit
    )
    fill(answers.get(question__text="Q2?"))
    store(2, requirement("A.1", *left))

    assert_refused(update(client), "A.1", "Q2?", code=code)
    assert answers.count() == 2


def test_an_update_may_drop_a_question_without_an_answer(client, domain):
    load(
        1, requirement("A.1", question("Q1", "Yes", "No"), question("Q2", "Yes", "No"))
    )
    audit = audit_in(domain)
    choose(audit, "Q1", "Yes")
    store(2, requirement("A.1", question("Q1", "Yes", "No")))

    assert update(client).status_code == 200
    # The one question that is left has its answer, so the requirement has its result.
    assert row(audit, "A.1").answers.count() == 1
    assert row(audit, "A.1").result == "compliant"


def test_an_update_may_not_drop_an_empty_answer_of_a_locked_audit(client, domain):
    load(
        1, requirement("A.1", question("Q1", "Yes", "No"), question("Q2", "Yes", "No"))
    )
    lock(audit_in(domain))
    store(2, requirement("A.1", question("Q1", "Yes", "No")))

    assert_refused(update(client), "A.1", "Q2?", "locked audit")


def test_an_update_may_not_drop_a_chosen_option(client, domain):
    load(1, requirement("A.1", question("Q1", "Yes", "Partly", "No")))
    answer = choose(audit_in(domain), "Q1", "Partly")
    store(2, requirement("A.1", question("Q1", "Yes", "No")))

    assert_refused(update(client), "Partly", "Q1?", "A.1", code="guard.chosen_answer")
    assert [choice.value for choice in answer.selected_choices.all()] == ["Partly"]


def with_a_foreign_choice(audit, name, option):
    """An option of another question. The app's own forms do not allow that, old data can hold it."""
    answer = choose(audit, name, "Yes")
    answer.selected_choices.set([m.QuestionChoice.objects.get(value=option)])
    return answer


def test_an_update_may_not_take_a_chosen_option_out_of_an_answer(client, domain):
    """Upstream clears an option that does not fit the question. Nothing is deleted then."""
    load(1, requirement("A.1", question("Q1", "Yes", "No"), question("Q2", "Later")))
    answer = with_a_foreign_choice(audit_in(domain), "Q1", "Later")
    store(2, requirement("A.1", question("Q1", "Yes", "No"), question("Q2", "Later")))

    assert_refused(update(client), "Later", "Q1?", "A.1", code="guard.chosen_answer")
    assert [choice.value for choice in answer.selected_choices.all()] == ["Later"]
    assert loaded().version == 1


def with_two_choices(answer):
    answer.selected_choices.set(answer.question.choices.all())


@pytest.mark.parametrize(
    "old, new, fill",
    [
        ("text", "unique_choice", with_text),
        ("unique_choice", "text", with_choice),
        ("multiple_choice", "text", with_choice),
        ("multiple_choice", "unique_choice", with_two_choices),
        ("text", "number", with_text),
        ("file", "text", with_file),
    ],
)
def test_an_update_may_not_hide_an_answer_behind_another_type(
    client, domain, old, new, fill
):
    """Nothing is deleted then. The answer stays in the database and nobody sees it."""
    load(1, requirement("A.1", question("Q1", "Yes", "No", type=old)))
    audit = audit_in(domain)
    answer = m.Answer.objects.get(requirement_assessment=row(audit, "A.1"))
    fill(answer)
    store(2, requirement("A.1", question("Q1", "Yes", "No", type=new)))

    assert_refused(update(client), "Q1?", "A.1", "1 answer")
    answer.question.refresh_from_db()
    assert answer.question.type == old
    assert loaded().version == 1


@pytest.mark.parametrize(
    "old, new, fill",
    [
        ("text", "unique_choice", None),
        ("unique_choice", "text", None),
        ("unique_choice", "multiple_choice", with_choice),
        ("multiple_choice", "unique_choice", with_choice),
    ],
)
def test_an_update_may_change_a_type_when_every_answer_still_shows(
    client, domain, old, new, fill
):
    load(1, requirement("A.1", question("Q1", "Yes", "No", type=old)))
    audit = audit_in(domain)
    answer = m.Answer.objects.get(requirement_assessment=row(audit, "A.1"))
    if fill:
        fill(answer)
    store(2, requirement("A.1", question("Q1", "Yes", "No", type=new)))

    assert update(client).json() == {"status": "success"}
    answer.question.refresh_from_db()
    assert answer.question.type == new
    assert answer.selected_choices.count() == bool(fill)


def test_a_question_of_a_form_keeps_its_type_too():
    form = m.QuickForm.objects.create(name="Form", urn=urn("quick_form", "test"))
    page = form.pages.create(name="Page", urn=urn("quick_form_page", "test"))
    asked = page.questions.create(urn=urn("question", "test"), text="Q1?", type="text")
    response = m.QuickFormResponse.objects.create(quick_form=form, name="Request")
    m.Answer.objects.create(response=response, question=asked, value="Yes please")

    asked.type = "date"
    with pytest.raises(records.Refused, match="Q1?"):
        asked.save()
    asked.type, asked.text = "text", "New text"
    asked.save()


@pytest.mark.parametrize("fill", [WORK["result"], WORK["evidences"], None])
def test_an_update_may_not_close_a_requirement_with_work(client, domain, fill):
    """A requirement that is not assessable is left out of the audit. The last case: an audit
    that is locked, without work on this requirement."""
    load(1, requirement("A.1"), requirement("A.2"))
    audit = audit_in(domain)
    if fill:
        fill(row(audit, "A.2"))
    else:
        lock(audit)
    store(2, requirement("A.1"), requirement("A.2", assessable=False))

    assert_refused(update(client), "A.2", "not assessable")
    assert row(audit, "A.2").requirement.assessable is True
    assert loaded().version == 1


def test_an_update_may_close_a_requirement_that_nobody_touched(client, domain):
    load(1, requirement("A.1"), requirement("A.2"))
    audit = audit_in(domain)
    WORK["result"](row(audit, "A.1"))
    store(2, requirement("A.1"), requirement("A.2", assessable=False))

    assert update(client).json() == {"status": "success"}
    assert row(audit, "A.2").requirement.assessable is False


def test_people_may_still_change_and_clear_their_answer(client, domain):
    load(1, requirement("A.1", question("Q1", "Yes", "No"), question("Q2", "Later")))
    answer = with_a_foreign_choice(audit_in(domain), "Q1", "Later")

    choose(answer.requirement_assessment.compliance_assessment, "Q1", "No")
    assert [choice.value for choice in answer.selected_choices.all()] == ["No"]
    answer.selected_choices.clear()
    assert not answer.selected_choices.exists()


def test_an_update_may_drop_an_option_that_nobody_chose(client, domain):
    load(1, requirement("A.1", question("Q1", "Yes", "Partly", "No")))
    answer = choose(audit_in(domain), "Q1", "Yes")
    store(2, requirement("A.1", question("Q1", "Yes", "No")))

    assert update(client).status_code == 200
    assert [choice.value for choice in answer.selected_choices.all()] == ["Yes"]
    assert answer.question.choices.count() == 2


def test_the_message_says_when_options_have_no_urn(client, domain):
    """Upstream replaces such options at each update, also when the text is the same."""
    load(1, requirement("A.1", question("Q1", "Yes", "No", urns=False)))
    audit = audit_in(domain)
    store(2, requirement("A.1", question("Q1", "Yes", "No", urns=False)))
    assert update(client).status_code == 200

    answer = choose(audit, "Q1", "Yes")
    store(3, requirement("A.1", question("Q1", "Yes", "No", urns=False)))

    assert_refused(update(client), "Q1?", "A.1", "URN", code="guard.chosen_answer")
    assert answer.selected_choices.count() == 1


def test_a_form_that_somebody_filled_in_keeps_its_answer():
    """Forms have no audit, and their questions belong to the catalogue too."""
    form = m.QuickForm.objects.create(name="Form", urn=urn("quick_form", "test"))
    page = form.pages.create(name="Page", urn=urn("quick_form_page", "test"))
    asked = page.questions.create(urn=urn("question", "test"), text="Q1?", type="text")
    response = m.QuickFormResponse.objects.create(quick_form=form, name="Request")
    m.Answer.objects.create(response=response, question=asked)

    m.QuickFormPage.objects.filter(quick_form=form).delete()
    assert not m.Answer.objects.exists()

    page = form.pages.create(name="Page", urn=urn("quick_form_page", "test"))
    asked = page.questions.create(urn=urn("question", "test"), text="Q1?", type="text")
    m.Answer.objects.create(response=response, question=asked, value="Yes please")
    with pytest.raises(records.Refused, match="Q1?"), transaction.atomic():
        m.QuickFormPage.objects.filter(quick_form=form).delete()
    assert m.Answer.objects.get().value == "Yes please"


# AD-9: an update writes scores and results without a signal


SCALE = {"min_score": 0, "max_score": 100}
NEW_SCALE = {"min_score": 0, "max_score": 10}


def test_a_new_scale_may_not_empty_scores(client, domain):
    load(1, requirement("A.1"), requirement("A.2"), **SCALE)
    audit = audit_in(domain)
    fields(score=50, documentation_score=30, is_scored=True)(row(audit, "A.1"))
    store(2, requirement("A.1"), requirement("A.2"), **NEW_SCALE)

    assert update(client).json()["error"] == "score_change_detected"
    assert_refused(update(client, "reset"), "1 requirement", "Clamp", "Rule of Three")

    audit.refresh_from_db()
    assert audit.max_score == 100
    assert (row(audit, "A.1").score, row(audit, "A.1").documentation_score) == (50, 30)


@pytest.mark.parametrize(
    "action, scores", [("clamp", (10, 10)), ("rule_of_three", (5, 3))]
)
def test_a_new_scale_may_convert_scores(client, domain, action, scores):
    load(1, requirement("A.1"), **SCALE)
    audit = audit_in(domain)
    fields(score=50, documentation_score=30, is_scored=True)(row(audit, "A.1"))
    store(2, requirement("A.1"), **NEW_SCALE)

    assert update(client, action).status_code == 200
    assert (row(audit, "A.1").score, row(audit, "A.1").documentation_score) == scores


def test_a_reset_is_fine_when_there_is_no_score(client, domain):
    load(1, requirement("A.1"), **SCALE)
    audit = audit_in(domain)
    fields(result="compliant")(row(audit, "A.1"))
    store(2, requirement("A.1"), **NEW_SCALE)

    assert update(client, "reset").status_code == 200
    audit.refresh_from_db()
    assert audit.max_score == 10


@pytest.mark.parametrize("locked", [False, True])
def test_a_new_question_leaves_the_result_in_place(client, domain, locked):
    load(1, requirement("A.1", question("Q1", "Yes", "No")))
    audit = audit_in(domain)
    choose(audit, "Q1", "Yes")
    if locked:
        lock(audit)
    store(
        2, requirement("A.1", question("Q1", "Yes", "No"), question("Q2", "Yes", "No"))
    )

    assert update(client).status_code == 200

    now = row(audit, "A.1")
    assert (now.result, now.score, now.is_scored) == ("compliant", 10, True)
    assert now.answers.count() == 2


def test_the_result_follows_the_answers_again_after_the_update(client, domain):
    load(1, requirement("A.1", question("Q1", "Yes", "No")))
    audit = audit_in(domain)
    choose(audit, "Q1", "Yes")
    store(
        2, requirement("A.1", question("Q1", "Yes", "No"), question("Q2", "Yes", "No"))
    )
    assert update(client).status_code == 200

    choose(audit, "Q2", "No")

    assert row(audit, "A.1").result == "partially_compliant"


def test_a_locked_audit_is_not_computed_again(client, domain):
    """An option can count differently in the new version."""
    load(1, requirement("A.1", question("Q1", "Yes", "No")))
    finished, running = audit_in(domain), audit_in(domain)
    for audit in finished, running:
        choose(audit, "Q1", "No")
    lock(finished)
    changed = question("Q1", "Yes", "No")
    changed[urn("req_node", "test:Q1")]["choices"][1]["compute_result"] = "compliant"
    hidden = question(
        "Q2",
        "Yes",
        "No",
        depends_on={
            "question": urn("req_node", "test:Q1"),
            "answers": [urn("req_node", "test:Q1") + ":choice:yes"],
            "condition": "any",
        },
    )
    store(2, requirement("A.1", changed, hidden))

    assert update(client).status_code == 200
    assert row(running, "A.1").result == "compliant"
    assert row(finished, "A.1").result == "non_compliant"


# AD-9: every way into the catalogue


def test_a_library_that_needs_a_refused_one_stays_as_it_was(client, domain):
    load(1, requirement("A.1"), requirement("A.2"), name="base")
    load(1, requirement("B.1"), name="top", needs=["base"])
    WORK["result"](row(audit_in(domain, "base"), "A.2"))
    store(2, requirement("A.1"), name="base")
    store(2, requirement("B.1"), requirement("B.2"), name="top", needs=["base"])

    assert_refused(update(client, name="top"), "A.2")

    assert (loaded("base").version, loaded("top").version) == (1, 1)
    assert not m.RequirementNode.objects.filter(ref_id="B.2").exists()


def publish(client, draft, **data):
    return client.post(f"/api/library-drafts/{draft.pk}/publish/", data, format="json")


def test_publishing_from_the_editor_may_not_drop_a_requirement_with_work(
    client, domain
):
    draft = m.LibraryDraft.objects.create(
        name="Own framework",
        packager="guard",
        ref_id="test",
        content={
            "framework": framework("test", requirement("A.1"), requirement("A.2"))
        },
    )
    assert publish(client, draft).status_code == 200
    audit = audit_in(domain)
    WORK["observation"](row(audit, "A.2"))

    draft.refresh_from_db()
    dropped = draft.content["framework"]["requirement_nodes"].pop()
    draft.save()
    answer = publish(client, draft, bump_version=True)

    assert_refused(answer, "A.2", status=422, key="detail")
    draft.refresh_from_db()
    assert (draft.version, draft.last_published_version) == (1, 1)
    assert not m.StoredLibrary.objects.filter(
        urn=urn("library", "test"), version=2
    ).exists()
    assert row(audit, "A.2").observation == "Seen"

    draft.content["framework"]["requirement_nodes"].append(
        dropped | {"name": "New name"}
    )
    draft.save()
    assert publish(client, draft, bump_version=True).status_code == 200
    assert row(audit, "A.2").requirement.name == "New name"


def test_loading_over_an_old_framework_may_not_drop_work(client, domain):
    """Upstream takes over a framework that has no library, and drops what the file lacks."""
    load(1, requirement("A.1"), requirement("A.2"))
    audit = audit_in(domain)
    WORK["result"](row(audit, "A.2"))
    m.Framework.objects.filter(pk=audit.framework_id).update(library=None)
    loaded().delete()
    new = store(2, requirement("A.1"))

    answer = client.post(f"/api/stored-libraries/{new.pk}/import/")

    assert_refused(answer, "A.2")
    assert row(audit, "A.2").result == "compliant"
    assert not is_loaded()

    WORK["result"](row(audit, "A.1"))
    fields(result="not_assessed")(row(audit, "A.2"))
    assert client.post(f"/api/stored-libraries/{new.pk}/import/").status_code == 200
    assert row(audit, "A.1").result == "compliant"


CONTROLS = {
    "reference_controls": [
        {
            "urn": urn("reference_control", "test:c1"),
            "ref_id": "C1",
            "name": "Backups",
            "category": "technical",
        }
    ]
}


def test_removing_a_library_does_not_take_applied_controls_along(client, domain):
    """Upstream only looks for audits and risks before it removes a library."""
    load(1, objects=CONTROLS)
    control = m.AppliedControl.objects.create(
        name="Our backups",
        folder=domain,
        reference_control=m.ReferenceControl.objects.get(name="Backups"),
    )
    stored = m.StoredLibrary.objects.get(urn=urn("library", "test"))

    with transaction.atomic():
        answer = client.post(f"/api/stored-libraries/{stored.pk}/unload/")
    assert answer.status_code == 409
    with transaction.atomic():
        answer = client.delete(f"/api/loaded-libraries/{loaded().pk}/")
    assert answer.status_code == 400
    assert "guard.control_in_use" in answer.content.decode()
    control.refresh_from_db()

    control.delete()
    assert client.post(f"/api/stored-libraries/{stored.pk}/unload/").status_code == 200
    assert not is_loaded()


@pytest.mark.parametrize("name", ["frameworks", "requirement-nodes"])
def test_deleting_a_catalogue_object_by_hand_follows_the_same_rule(
    client, domain, name
):
    load(1, requirement("A.1"))
    audit = audit_in(domain)
    WORK["result"](row(audit, "A.1"))
    pk = {
        "frameworks": audit.framework_id,
        "requirement-nodes": row(audit, "A.1").requirement_id,
    }[name]

    with transaction.atomic():
        answer = client.delete(f"/api/{name}/{pk}/")
    assert answer.status_code == 400
    assert "guard.assessed_work" in answer.content.decode()

    fields(result="not_assessed")(row(audit, "A.1"))
    assert client.delete(f"/api/{name}/{pk}/").status_code == 204


def test_people_may_still_delete_their_own_work(client, domain, other):
    load(1, requirement("A.1", question("Q1", "Yes", "No")))
    in_domain, in_other = audit_in(domain), audit_in(other)
    for audit in in_domain, in_other:
        choose(audit, "Q1", "Yes")
        WORK["evidences"](row(audit, "A.1"))

    address = f"/api/compliance-assessments/{in_domain.pk}/"
    assert client.delete(address).status_code == 204
    assert client.delete(f"/api/folders/{other.pk}/").status_code == 204

    assert not m.RequirementAssessment.objects.exists()
    assert not m.Answer.objects.exists()
    assert m.Framework.objects.exists()


def test_report_only_logs_and_lets_through(client, domain, settings, monkeypatch):
    settings.GUARD_REPORT_ONLY = True
    said = []
    monkeypatch.setattr(
        records.logger, "warning", lambda event, **facts: said.append((event, facts))
    )
    load(1, requirement("A.1"), requirement("Secret"))
    audit = audit_in(domain)
    WORK["result"](row(audit, "Secret"))
    store(2, requirement("A.1"))

    assert update(client).status_code == 200

    assert audit.requirement_assessments.count() == 1
    assert said and all(event == "guard.would_refuse" for event, _ in said)
    assert said[0][1]["rule"] == "guard.assessed_work"
    assert "Secret" not in repr(said)


# AD-11: imports


def load_file(client, folder, model, rows, conflict="update"):
    text = io.StringIO()
    for line in [rows[0].keys(), *(one.values() for one in rows)]:
        text.write(",".join(map(str, line)) + "\n")
    return client.post(
        "/api/data-wizard/load-file/",
        data=text.getvalue().encode(),
        content_type="application/octet-stream",
        HTTP_CONTENT_DISPOSITION="attachment; filename=rows.csv",
        HTTP_X_MODEL_TYPE=model,
        HTTP_X_FOLDER_ID=str(folder.pk),
        HTTP_X_ON_CONFLICT=conflict,
    )


def workbook(**sheets):
    book = openpyxl.Workbook()
    book.remove(book.active)
    for name, rows in sheets.items():
        sheet = book.create_sheet(name)
        for line in [list(rows[0]), *(list(one.values()) for one in rows)]:
            sheet.append([str(value) for value in line])
    file = io.BytesIO()
    book.save(file)
    return file.getvalue()


def mapped_import(client, folder, model, sheet, rows, dry_run=False):
    step = {
        "model_type": model,
        "options": {"on_conflict": "update"},
        "sheets": [
            {
                "source": "Rows",
                "target": sheet,
                "header_row": 1,
                "columns": {name: name for name in rows[0]},
            }
        ],
    }
    return client.post(
        "/api/data-wizard/mapping/import/",
        {
            "file": ContentFile(workbook(Rows=rows), name="rows.xlsx"),
            "mapping": json.dumps({"steps": [step]}),
            "options": json.dumps({"folder_id": str(folder.pk)}),
            "dry_run": json.dumps(dry_run),
        },
        format="multipart",
    )


def results_of(answer):
    assert answer.status_code == 200, answer.content
    return answer.json()["results"]


@pytest.fixture(params=["report", "enforce"])
def one_stops_all(request, settings):
    """On enforce one refused row keeps the whole file out: guard/services/imports.py."""
    settings.GUARD_RULES = {**settings.GUARD_RULES, "import_whole": request.param}
    return request.param == "enforce"


def reasons(results):
    return " ".join(error["error"] for error in results["errors"])


def assessment_of_findings(folder):
    return m.FindingsAssessment.objects.create(name=f"Test {uuid4()}", folder=folder)


def test_an_import_does_not_move_a_record(client, domain, other, one_stops_all):
    first = m.Asset.objects.create(name="First", folder=domain)
    second = m.Asset.objects.create(name="Second", folder=other)
    rows = [
        {"internal_id": first.pk, "name": "First", "description": "New text"},
        {"internal_id": second.pk, "name": "Second", "description": "New text"},
        {"internal_id": "", "name": "Third", "description": "New text"},
    ]

    results = results_of(load_file(client, other, "Asset", rows))

    # The refused row says why. The others are saved, or the whole file stays out.
    saved = 0 if one_stops_all else 1
    assert (results["failed"], results["updated"]) == (1, saved)
    assert results["created"] == saved
    assert "guard.import_move" in reasons(results)
    assert "another domain" in reasons(results)
    assert ("Nothing was imported" in reasons(results)) is one_stops_all
    first.refresh_from_db()
    second.refresh_from_db()
    assert (first.folder, first.description or "") == (domain, "")
    assert second.folder == other
    assert (second.description == "New text") is not one_stops_all
    assert m.Asset.objects.filter(name="Third").count() == saved


def test_an_export_of_findings_can_be_imported_again_without_a_move(client, domain):
    """Without a target upstream makes a new assessment, and would put the findings there."""
    old = assessment_of_findings(domain)
    finding = m.Finding.objects.create(
        name="Gap", folder=domain, findings_assessment=old
    )
    rows = [{"internal_id": finding.pk, "name": "Gap", "findings_assessment": old.name}]

    results = results_of(load_file(client, domain, "FindingsAssessment", rows))

    assert "another findings assessment" in results["errors"][0]["error"]
    finding.refresh_from_db()
    assert finding.findings_assessment == old


@pytest.mark.parametrize("dry_run", [True, False])
def test_the_mapped_import_does_not_move_a_record(
    client, domain, other, dry_run, one_stops_all
):
    """It takes its mode from the body, and it shows the refusal in a trial run too."""
    vendor = Entity.objects.create(name="Vendor", ref_id="V1", folder=domain)
    rival = Entity.objects.create(name="Rival", ref_id="V2", folder=other)
    rows = [
        {"ref_id": "V1", "name": "Vendor", "description": "New text"},
        {"ref_id": "V2", "name": "Rival", "description": "New text"},
    ]

    answer = mapped_import(client, other, "TPRM", "Entities", rows, dry_run)

    assert answer.status_code == 200, answer.content
    (step,) = answer.json()["steps"]
    results = step["results"]["entities"]
    undone = one_stops_all and not dry_run  # a trial shows what upstream would do
    assert (results["failed"], results["updated"]) == (1, 0 if undone else 1), results
    assert "guard.import_move" in reasons(results)
    vendor.refresh_from_db()
    rival.refresh_from_db()
    assert vendor.folder == domain
    assert (rival.description == "New text") is not (dry_run or one_stops_all)


def test_the_vendor_import_does_not_move_a_record(client, domain, other, one_stops_all):
    """It finds its records by reference in every domain."""
    vendor = Entity.objects.create(name="Vendor", ref_id="V1", folder=domain)
    rival = Entity.objects.create(name="Rival", ref_id="V2", folder=other)
    solution = Solution.objects.create(
        name="Cloud", ref_id="S1", provider_entity=vendor
    )
    person = Representative.objects.create(email="a@example.test", entity=vendor)
    contract = Contract.objects.create(
        name="Contract", ref_id="K1", folder=domain, provider_entity=vendor
    )
    file = workbook(
        Entities=[
            {"ref_id": "V1", "name": "Vendor", "description": "New text"},
            {"ref_id": "V2", "name": "Rival", "description": "New text"},
        ],
        Solutions=[{"ref_id": "S1", "name": "Cloud", "provider_entity_ref_id": "V2"}],
        Contracts=[
            {"ref_id": "K1", "name": "Contract", "provider_entity_ref_id": "V1"}
        ],
        Representatives=[{"email": "a@example.test", "provider_entity_ref_id": "V2"}],
    )

    answer = client.post(
        "/api/data-wizard/load-file/",
        data=file,
        content_type="application/octet-stream",
        HTTP_CONTENT_DISPOSITION="attachment; filename=vendors.xlsx",
        HTTP_X_MODEL_TYPE="TPRM",
        HTTP_X_FOLDER_ID=str(other.pk),
        HTTP_X_ON_CONFLICT="update",
    )

    results = results_of(answer)
    for name in "entities", "contracts":
        assert "guard.import_move" in reasons(results[name]), results[name]
    for name in "solutions", "representatives":  # here upstream has a rule of its own
        assert "immutable" in reasons(results[name]), results[name]
    assert results["entities"]["updated"] == (0 if one_stops_all else 1)
    for record in vendor, rival, solution, person, contract:
        record.refresh_from_db()
    assert (vendor.folder, rival.folder, contract.folder) == (domain, other, domain)
    assert (solution.provider_entity, person.entity) == (vendor, vendor)
    assert (rival.description == "New text") is not one_stops_all


def test_the_vendor_import_does_not_take_an_audit_along(client, domain, one_stops_all):
    """A row can name an audit that exists. Upstream would move it into an area of its own."""
    load(1, requirement("A.1"))
    audit = audit_in(domain)
    audit.ref_id = "AUD-1"
    audit.save()
    file = workbook(
        Entities=[{"ref_id": "V1", "name": "Vendor"}],
        EntityAssessments=[
            {"entity_ref_id": "V1", "name": "Review", "audit_ref_id": "AUD-1"}
        ],
    )

    answer = client.post(
        "/api/data-wizard/load-file/",
        data=file,
        content_type="application/octet-stream",
        HTTP_CONTENT_DISPOSITION="attachment; filename=vendors.xlsx",
        HTTP_X_MODEL_TYPE="TPRM",
        HTTP_X_FOLDER_ID=str(domain.pk),
    )

    results = results_of(answer)["entity_assessments"]
    assert "guard.import_move" in reasons(results)
    audit.refresh_from_db()
    assert audit.folder == domain
    assert not EntityAssessment.objects.exists()
    assert Entity.objects.filter(ref_id="V1").exists() is not one_stops_all


@pytest.fixture
def through_an_import():
    mark = context.import_door.set(True)
    yield
    context.import_door.reset(mark)


def test_a_finding_stays_in_its_assessment(domain, through_an_import):
    old, new = assessment_of_findings(domain), assessment_of_findings(domain)
    finding = m.Finding.objects.create(
        name="Gap", folder=domain, findings_assessment=old
    )

    finding.findings_assessment = new
    with pytest.raises(records.Refused, match="another findings assessment"):
        finding.save()
    finding.findings_assessment = None
    with pytest.raises(records.Refused):
        finding.save()

    loose = m.Finding.objects.create(name="Loose", folder=domain)
    loose.findings_assessment = new
    loose.save()


def test_a_domain_stays_in_its_parent(domain, other, through_an_import):
    inner = Folder.objects.create(
        name="Inner", parent_folder=domain, content_type=Folder.ContentType.DOMAIN
    )
    inner.parent_folder = other
    with pytest.raises(records.Refused, match="another domain"):
        inner.save()


def test_a_save_that_leaves_the_home_alone_passes(domain, other, through_an_import):
    asset = m.Asset.objects.create(name="First", folder=domain)
    asset.folder_id = str(domain.pk)  # upstream also assigns ids as text
    asset.description = "New text"
    asset.save()

    asset.folder = other
    asset.name = "Second"
    asset.save(update_fields=["name"])  # writes no domain
    asset.refresh_from_db()
    assert (asset.folder, asset.name) == (domain, "Second")
    asset.folder = other
    with pytest.raises(records.Refused):
        asset.save(update_fields=["folder"])


def test_people_may_still_move_a_record(client, domain, other):
    asset = m.Asset.objects.create(name="First", folder=domain)
    answer = client.patch(
        f"/api/assets/{asset.pk}/", {"folder": str(other.pk)}, format="json"
    )
    assert answer.status_code == 200
    asset.refresh_from_db()
    assert asset.folder == other

    batch = {"action": "change_folder", "ids": [str(asset.pk)], "value": str(domain.pk)}
    answer = client.post("/api/assets/batch-action/", batch, format="json")
    assert answer.status_code == 200
    asset.refresh_from_db()
    assert asset.folder == domain


@pytest.mark.parametrize("dry_run", [True, False])
def test_the_chat_import_does_not_move_a_record(client, domain, other, dry_run):
    """The trial run of the chat is sent after the middleware is done, so it needs its own mark."""
    from chat.importer import run_import

    class Document:
        id = uuid4()
        filename = "controls.xlsx"
        content_type = (
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )

        class file:
            @staticmethod
            def open(mode="rb"):
                rows = [
                    {"internal_id": moved.pk, "name": "Backups"},
                    {"internal_id": kept.pk, "name": "Alarm"},
                ]
                return io.BytesIO(workbook(Sheet1=rows))

    moved = m.AppliedControl.objects.create(name="Backups", folder=domain)
    kept = m.AppliedControl.objects.create(name="Alarm", folder=other)
    columns = {"internal_id": "internal_id", "name": "name"}

    report = run_import(
        client, Document, columns, "applied_control", str(other.pk), dry_run
    )

    assert (report["failed"], report["updated"]) == (1, 1)
    assert "guard.import_move" in report["errors"][0]
    moved.refresh_from_db()
    assert moved.folder == domain
    assert context.import_door.get() is False


# The seam: what a new upstream version could change


def test_each_field_and_link_of_a_requirement_is_sorted():
    """A new one has to be sorted: is it work that an update may not take away?"""
    not_work = {
        # what the row is
        *(
            "id",
            "created_at",
            "updated_at",
            "folder",
            "compliance_assessment",
            "requirement",
        ),
        # planning
        *("eta", "due_date", "assignments", "task_templates"),
        # settings, and what the app fills in
        *("selected", "is_scored", "is_score_overridden", "mapping_inference"),
        # has a rule of its own
        "answers",
    }
    found = {field.name for field in m.RequirementAssessment._meta.get_fields()}
    assert found == {*records.VALUES, *records.LINKS} | not_work
    assert set(WORK) == {*records.VALUES, *records.LINKS, "validation"}


def deleted_with(model):
    """Every model whose rows go when a row of this one goes."""
    found, todo = set(), [model]
    while todo:
        for relation in todo.pop()._meta.related_objects:
            if relation.related_model not in found and (
                getattr(relation, "on_delete", None) is CASCADE
            ):
                found.add(relation.related_model)
                todo.append(relation.related_model)
    return {model._meta.label for model in found}


def test_everything_that_goes_with_a_library_is_sorted():
    """A new model has to be sorted: does it hold work of people?"""
    catalogue = {
        *("core.Framework", "core.RequirementNode", "core.RequirementNodeAttachment"),
        *(
            "core.Question",
            "core.QuestionChoice",
            "core.QuickForm",
            "core.QuickFormPage",
        ),
        *("core.Threat", "core.ReferenceControl", "core.RiskMatrix", "core.AuditGuide"),
        *("core.RequirementMappingSet", "core.RequirementMapping"),
        *("metrology.MetricDefinition", "sec_intel.CWE", "sec_intel.SecurityAdvisory"),
        *("sec_intel.Tactic", "sec_intel.Technique", "sec_intel.TTPCatalog"),
    }
    # These go with a domain, never with a library.
    of_a_domain = {
        *("tprm.EntityAssessment", "tprm.Solution", "resilience.AssetAssessment"),
    }
    guarded = {model._meta.label for model in records.KEEP} - of_a_domain
    # Goes only together with an audit, a requirement or an answer that a rule lets go.
    part_of_an_audit = {
        *("core.ComplianceAssessment", "core.Comment", "core.AnswerAttachment"),
        *("core.RequirementAssignment", "core.RequirementAssignmentEvent"),
        *("core.AuditPreparation", "core.AuditPreparationRole", "core.AuditRehearsal"),
        *("core.AuditPreparationSession", "core.AuditPreparationSetAside"),
    }
    # Upstream itself keeps a library with techniques that a threat model uses.
    protected = {"threat_modeling.ThreatModelNode", "threat_modeling.ThreatModelEdge"}
    # They hold the results of checks, and each result has a rule.
    around_a_result = {"automation.PostureAssessment", "automation.PostureRun"}
    found = deleted_with(m.LoadedLibrary)
    assert found == catalogue | guarded | part_of_an_audit | protected | around_a_result


def bulk_writes(source, models=("RequirementAssessment", "Answer")):
    """Calls that write rows of these models and send no signal."""
    found = []
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
            written = ast.unparse(node.func).removesuffix(f".{node.func.attr}")
            if node.func.attr in (
                "bulk_update",
                "update",
                "_raw_delete",
                "clear",
                "set",
            ):
                if written.split(".")[0] in models:
                    found.append(f"{written.split('.')[0]}.{node.func.attr}")
    return sorted(found)


def test_a_library_update_has_no_new_write_without_a_signal():
    """records.py looks at what these calls did to the values. A new one needs a look."""
    import library.builder
    import library.framework_editor
    import library.live
    import library.utils
    import library.views

    assert bulk_writes(inspect.getsource(m.LibraryUpdater)) == [
        "RequirementAssessment.bulk_update"
    ]
    assert bulk_writes(inspect.getsource(m._sync_questions_from_data)) == []
    for module in (
        library.builder,
        library.framework_editor,
        library.live,
        library.utils,
        library.views,
    ):
        assert bulk_writes(inspect.getsource(module)) == [], module.__name__


def test_an_import_has_no_new_write_without_a_signal():
    """before_save does not see an update(). These two move nothing: one belongs to a risk
    that the same import has just made, the other counts how often a mapping is used."""
    import chat.importer
    import data_wizard.mapping
    import data_wizard.views

    def written(module):
        source = inspect.getsource(module)
        assert "bulk_" not in source and "_raw_" not in source
        return sorted(
            field.arg
            for call in ast.walk(ast.parse(source))
            if isinstance(call, ast.Call) and not call.args
            if getattr(call.func, "attr", None) == "update"
            for field in call.keywords
        )

    assert written(data_wizard.views) == ["operational_scenario"]
    assert written(data_wizard.mapping) == ["last_used_at", "use_count"]
    assert written(chat.importer) == []


def importers(cls):
    for child in cls.__subclasses__():
        yield child
        yield from importers(child)


def test_the_home_of_every_record_that_an_import_writes():
    from data_wizard.views import RecordConsumer

    models = {one.SERIALIZER_CLASS.Meta.model for one in importers(RecordConsumer)}
    models |= {Entity, Solution, Representative, Contract, EntityAssessment}
    only_a_domain = set()
    homes = {}
    for model in models:
        names = [field.name for field in records.homes(model)]
        if names == ["folder"]:
            only_a_domain.add(model._meta.label)
        else:
            homes[model._meta.label] = names
    assert homes == {
        "core.Finding": ["folder", "findings_assessment"],
        "core.RiskScenario": ["folder", "risk_assessment"],
        "iam.Folder": ["parent_folder"],
        "metrology.CustomMetricSample": ["folder", "metric_instance"],
        "privacy.DataContractor": ["folder", "processing"],
        "privacy.DataRecipient": ["folder", "processing"],
        "privacy.DataSubject": ["folder", "processing"],
        "privacy.DataTransfer": ["folder", "processing"],
        "privacy.PersonalData": ["folder", "processing"],
        "privacy.Purpose": ["folder", "processing"],
        "resilience.AssetAssessment": ["folder", "asset", "bia"],
        "resilience.EscalationThreshold": ["folder", "asset_assessment"],
        "tprm.EntityAssessment": ["folder", "entity"],
        "tprm.Representative": ["entity"],
        "tprm.Solution": ["provider_entity", "recipient_entity"],
    }
    assert only_a_domain == {
        *("core.AppliedControl", "core.Asset", "core.Evidence", "core.Incident"),
        *(
            "core.Perimeter",
            "core.Policy",
            "core.ReferenceControl",
            "core.SecurityException",
        ),
        *(
            "core.TaskTemplate",
            "core.Threat",
            "core.Vulnerability",
            "ebios_rm.ElementaryAction",
        ),
        *("iam.User", "metrology.MetricInstance", "privacy.Processing"),
        *("resilience.BusinessImpactAnalysis", "tprm.Contract", "tprm.Entity"),
    }


def test_the_rules_are_connected_once():
    def count():
        return len(pre_delete.receivers), len(pre_save.receivers)

    before = count(), m.LoadedLibrary.update, m.StoredLibrary.load
    records.connect()
    assert (count(), m.LoadedLibrary.update, m.StoredLibrary.load) == before


# On PostgreSQL only: a save during an update


@pytest.mark.skipif("connection.vendor != 'postgresql'")
@pytest.mark.django_db(transaction=True)
def test_nobody_can_save_a_requirement_while_its_library_is_updated(monkeypatch):
    """The update writes back what it read at its start. A save in between would be lost."""
    from threading import Thread

    from django.db import OperationalError, connections

    load(1, requirement("A.1"))
    audit = audit_in(new_domain("Domain"))
    pk = row(audit, "A.1").pk
    store(2, requirement("A.1", description="New text"))
    found = []

    def somebody_else():
        try:
            with connection.cursor() as cursor:
                cursor.execute("SET lock_timeout = '200ms'")
                cursor.execute(
                    "UPDATE core_requirementassessment SET observation = 'x' WHERE id = %s",
                    [pk],
                )
            found.append("saved")
        except OperationalError:
            found.append("had to wait")
        finally:
            connections.close_all()

    real = m.LibraryUpdater.update_library

    def with_somebody_else(self):
        thread = Thread(target=somebody_else)
        thread.start()
        thread.join()
        return real(self)

    monkeypatch.setattr(m.LibraryUpdater, "update_library", with_somebody_else)
    assert loaded().update() is None
    assert found == ["had to wait"]
