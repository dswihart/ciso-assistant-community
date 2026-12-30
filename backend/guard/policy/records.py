"""What may not happen to a record, whichever door is used (AD-7).

- A change of the catalogue takes no work out of an audit (AD-9). This ends when upstream
  retires requirements instead of deleting them. The same goes for a domain that is deleted:
  it takes no work of another domain along.
- An import moves no existing record (AD-11). This ends when upstream's import finds a record
  by its id and leaves it where it is.

The rules listen to Django's save and delete signals. The few upstream functions that write
without a signal, or that would hide the reason, are wrapped in connect().
"""

import functools
from contextvars import ContextVar
from operator import or_

import structlog
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import CASCADE, Count, Q, QuerySet
from django.db.models.signals import m2m_changed, pre_delete, pre_save
from django.utils.text import Truncator
from rest_framework.exceptions import ValidationError as AnswerWithReason

from guard import context, upstream
from guard.upstream import (
    Answer,
    AppliedControl,
    AssetAssessment,
    EntityAssessment,
    Folder,
    Framework,
    LoadedLibrary,
    PostureResult,
    Question,
    QuestionChoice,
    QuickForm,
    QuickFormPage,
    ReferenceControl,
    RequirementAssessment,
    RequirementNode,
    Solution,
    ValidationFlowItem,
)

logger = structlog.get_logger(__name__)

# True while a library is updated, published or loaded.
_catalogue_changes: ContextVar[bool] = ContextVar(
    "guard_catalogue_changes", default=False
)


class Refused(ValidationError):
    """A rule of this file said no. The text is one that a person can act on."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # A save hands on nothing but the first argument. As a bare text it would become a list,
        # and the pages can only show an answer that says where the text belongs.
        self.args = ({"non_field_errors": self.messages}, *self.args[1:])


def refuse(code: str, text: str) -> None:
    if settings.GUARD_REPORT_ONLY:
        logger.warning("guard.would_refuse", rule=code)
        return
    # The code stands in the text as well: upstream passes on nothing but the text.
    raise Refused(f"{text} ({code})", code=code)


# AD-9: a change of the catalogue

# A delete that starts at one of these takes no work of people along. This lists where a delete
# may not start, so deleting an audit or a domain works as before. A domain can hold a framework
# or a control that another domain uses: see _is_in_another_domain.
CATALOGUE = (
    LoadedLibrary,
    Framework,
    RequirementNode,
    Question,
    QuestionChoice,
    QuickForm,
    QuickFormPage,
    ReferenceControl,
)

# Work on a requirement: a value that is no longer the first one, or a link. A score at the
# lowest value counts too. Upstream fills it in when scoring is switched on, and then nobody
# can tell it from a score that somebody gave.
VALUES = {
    "status": ~Q(status=RequirementAssessment.Status.TODO),
    "result": ~Q(result=RequirementAssessment.Result.NOT_ASSESSED),
    "extended_result": Q(extended_result__gt=""),
    "score": Q(score__isnull=False),
    "documentation_score": Q(documentation_score__isnull=False),
    "target_score": Q(target_score__isnull=False),
    "observation": Q(observation__gt=""),
    "respondent_alignment": Q(respondent_alignment__gt=""),
    "review_state": Q(review_state__gt=""),
}
LINKS = (
    "evidences",
    "applied_controls",
    "security_exceptions",
    "comments",
    "findings",
)
IN_A_VALIDATION = Q(
    pk__in=ValidationFlowItem.objects.filter(
        content_type__app_label="core", content_type__model="requirementassessment"
    ).values("object_id")
)
WORK = functools.reduce(
    or_,
    [
        *VALUES.values(),
        *(Q(**{f"{name}__isnull": False}) for name in LINKS),
        IN_A_VALIDATION,
    ],
)


def before_delete(sender, instance, origin=None, **kwargs):
    model = origin.model if isinstance(origin, QuerySet) else type(origin)
    if issubclass(model, CATALOGUE) or (
        issubclass(model, Folder) and _is_in_another_domain(instance, origin)
    ):
        KEEP[sender](instance)


def _is_in_another_domain(row, origin) -> bool:
    """Does this row stand outside the domains that are deleted?"""
    if type(row) not in DOMAIN:
        return False  # a part of the catalogue, and its answers are asked themselves
    if not hasattr(origin, "guard_domains"):  # one delete asks for each of its rows
        folders = origin if isinstance(origin, QuerySet) else [origin]
        origin.guard_domains = {
            pk
            for folder in folders
            for pk in folder.get_sub_folders(include_self=True).values_list(
                "pk", flat=True
            )
        }
    # A service can be named in many contracts, so there can be many lines for one row.
    lines = type(row).objects.filter(pk=row.pk).values_list(*DOMAIN[type(row)])
    stands_in = {pk for line in lines for pk in line} - {None}
    return not stands_in <= origin.guard_domains


def _refuse_delete(code, what, why, more=""):
    refuse(
        code,
        f"This change would delete {what}, which {why}.{more} Nothing was changed.",
    )


def _keep_requirement_assessment(row):
    rows = RequirementAssessment.objects.filter(requirement=row.requirement_id)
    if rows.filter(WORK, pk=row.pk).exists():
        audits = rows.filter(WORK).values("compliance_assessment").distinct().count()
        why = f"has work in {_number(audits, 'audit')}"
    elif rows.filter(pk=row.pk, compliance_assessment__is_locked=True).exists():
        why = "is part of a locked audit"
    else:
        return
    _refuse_delete("guard.assessed_work", _requirement(row.requirement), why)


def _keep_requirement(requirement):
    findings = requirement.findings.count()
    if findings:
        why = f"is named in {_number(findings, 'finding')}"
        _refuse_delete("guard.assessed_work", _requirement(requirement), why)


def _keep_answer(answer):
    answers = Answer.objects.filter(question=answer.question_id)
    given = answers.filter(Answer.answered_q()).distinct()
    if given.filter(pk=answer.pk).exists():
        why = f"has {_number(given.count(), 'answer')}"
    elif answers.filter(
        pk=answer.pk, requirement_assessment__compliance_assessment__is_locked=True
    ).exists():
        why = "is part of a locked audit"
    else:
        return
    _refuse_delete("guard.assessed_work", _question(answer.question), why)


def _keep_choice(choice):
    """The link between an answer and an option goes without a signal, so look at the option."""
    answers = choice.choice_answers.count()
    if answers:
        _refuse_delete(
            "guard.chosen_answer",
            f'option "{_short(choice.value)}" of {_question(choice.question)}',
            f"is chosen in {_number(answers, 'answer')}",
            "" if choice.urn else " An update replaces every option that has no URN.",
        )


def _keep_control(control):
    """A control of the company, made from a control of the library."""
    model = control.reference_control
    controls = model.appliedcontrol_set.count()
    _refuse_delete(
        "guard.control_in_use",
        f'reference control "{_short(model)}"',
        f"is used by {_number(controls, 'applied control')}",
    )


def _keep_posture_result(result):
    """The result of a check on a server or another asset."""
    results = PostureResult.objects.filter(requirement=result.requirement_id)
    given = results.filter(
        ~Q(result=PostureResult.Result.NOT_CHECKED) | Q(message__gt="")
    )
    if given.filter(pk=result.pk).exists():
        why = f"has {_number(given.count(), 'posture result')}"
        _refuse_delete("guard.assessed_work", _requirement(result.requirement), why)


def _keep_vendor_work(row):
    """Only asked when a domain goes: the supplier stands there, the work on it does not."""
    _refuse_delete(
        "guard.vendor_work",
        f'{str(row._meta.verbose_name).lower()} "{_short(row)}"',
        "belongs to another domain",
        " Move the supplier to that domain first.",
    )


def _keep_service(row):
    """The same for a service that another domain provides, receives or names in its work."""
    _refuse_delete(
        "guard.vendor_work",
        f'{str(row._meta.verbose_name).lower()} "{_short(row)}"',
        "another domain uses",
        " Move its supplier, or the company that receives it, to that domain first.",
    )


def _keep_asset_assessment(row):
    """The same for an asset and an impact analysis."""
    _refuse_delete(
        "guard.assessed_work",
        f'the assessment of asset "{_short(row.asset)}"',
        f'is part of the impact analysis "{_short(row.bia)}" of another domain',
    )


KEEP = {
    RequirementAssessment: _keep_requirement_assessment,
    RequirementNode: _keep_requirement,
    Answer: _keep_answer,
    QuestionChoice: _keep_choice,
    AppliedControl: _keep_control,
    PostureResult: _keep_posture_result,
    EntityAssessment: _keep_vendor_work,
    Solution: _keep_service,
    AssetAssessment: _keep_asset_assessment,
}

# Where the domain of a row with work is written. A part of an audit stands where the audit
# stands, because its own field can be old.
DOMAIN = {
    RequirementAssessment: ("compliance_assessment__folder",),
    Answer: (
        "requirement_assessment__compliance_assessment__folder",
        "response__folder",
    ),
    AppliedControl: ("folder",),
    PostureResult: ("run__posture_assessment__folder",),
    EntityAssessment: ("folder",),
    Solution: (
        "provider_entity__folder",
        "recipient_entity__folder",
        "contracts__folder",
        "entity_assessments__folder",
    ),
    AssetAssessment: ("bia__folder",),
}


def _requirement(requirement) -> str:
    return f'requirement "{_short(requirement.display_short)}"'


def _question(question) -> str:
    text = f'question "{_short(question.text)}"'
    node = question.requirement_node  # None in a form
    return f"{text} of {_requirement(node)}" if node else text


def _short(text) -> str:
    return Truncator(str(text)).chars(80)


def _number(count, what) -> str:
    return f"{count} {what}" if count == 1 else f"{count} {what}s"


def before_unlink(instance, action, reverse, pk_set, **kwargs):
    """An update also takes an option out of an answer when it does not fit the question. The
    option stays, so before_delete never hears of it. People may change their answer as before."""
    if action != "pre_remove" or reverse or not _catalogue_changes.get():
        return
    choice = instance.selected_choices.filter(pk__in=pk_set).first()
    if choice:
        refuse(
            "guard.chosen_answer",
            f'This change would take the chosen option "{_short(choice.value)}" out of the'
            f" answer to {_question(instance.question)}. Answer it again first."
            " Nothing was changed.",
        )


def before_retype(sender, instance, raw=False, update_fields=None, **kwargs):
    """Upstream keeps the answer when a question gets another type, but no longer shows it."""
    if raw or instance._state.adding:
        return
    if update_fields is not None and "type" not in update_fields:
        return
    old = Question.objects.filter(pk=instance.pk).values_list("type", flat=True).first()
    if old in (None, instance.type):
        return
    one, many = Question.Type.UNIQUE_CHOICE, Question.Type.MULTIPLE_CHOICE
    given = Answer.objects.filter(question=instance)
    if (old, instance.type) == (one, many):
        return  # the chosen option stays
    if (old, instance.type) == (many, one):
        given = given.annotate(chosen=Count("selected_choices")).filter(chosen__gt=1)
    else:
        given = given.filter(Answer.answered_q()).distinct()
    answers = given.count()
    if answers:
        refuse(
            "guard.assessed_work",
            f"This change would turn {_question(instance)} into another type of question"
            f" and hide {_number(answers, 'answer')}. Nothing was changed.",
        )


# Where a part of the catalogue belongs.
PARTS = {
    RequirementNode: ("framework",),
    Question: ("requirement_node", "page"),
    QuestionChoice: ("question",),
}


def before_edit(sender, instance, raw=False, update_fields=None, **kwargs):
    """An edit by hand. Work does not follow a part of the catalogue to another place, and a
    requirement that is not assessable is left out of the audit."""
    if raw or instance._state.adding:
        return
    saved = sender.objects.filter(pk=instance.pk).first()
    if saved is None:
        return

    def changes(name):
        field = sender._meta.get_field(name)
        if update_fields is not None and not {name, field.attname} & set(update_fields):
            return False
        new = field.to_python(getattr(instance, field.attname))
        return new != getattr(saved, field.attname)

    if any(changes(name) for name in PARTS[sender]):
        _keep_in_place(saved)
    if sender is RequirementNode and saved.assessable and changes("assessable"):
        _keep_assessable([saved.pk])


def _keep_in_place(part):
    locked = Q(requirement_assessment__compliance_assessment__is_locked=True)
    if isinstance(part, RequirementNode):
        what, code = _requirement(part), "guard.assessed_work"
        used = _worked_on([part.pk])
    elif isinstance(part, Question):
        what, code = _question(part), "guard.assessed_work"
        used = Answer.objects.filter(Answer.answered_q() | locked, question=part)
    else:
        what, code = f'option "{_short(part.value)}"', "guard.chosen_answer"
        used = part.choice_answers
    if used.exists():
        refuse(
            code,
            f"This change would move {what} to another place, and an audit or a form has"
            " work on it or is locked. Nothing was changed.",
        )


def _keep_assessable(requirements):
    """Upstream leaves such a requirement out of the audit, its progress and its reports."""
    row = _worked_on(requirements).first() if requirements else None
    if row:
        refuse(
            "guard.assessed_work",
            f"This change would make {_requirement(row.requirement)} not assessable,"
            " and an audit has work on it or is locked. Nothing was changed.",
        )


def _worked_on(requirements):
    """An answer counts here as well. As long as others are missing, there is no result."""
    given = Answer.objects.filter(
        Answer.answered_q(), requirement_assessment__requirement__in=requirements
    )
    return RequirementAssessment.objects.filter(
        WORK
        | Q(compliance_assessment__is_locked=True)
        | Q(pk__in=given.values("requirement_assessment")),
        requirement__in=requirements,
    )


# AD-9: what upstream does without a signal


def _keeps_values(update):
    """An update writes scores and results with bulk_update. So compare before and after."""

    @functools.wraps(update)
    def wrapped(library, strategy=None):
        rows = RequirementAssessment.objects.filter(
            requirement__framework__library=library
        )
        with transaction.atomic():
            # The update writes back what it reads now. A save in between would be lost. An
            # answer that is being saved is not seen before its save is done. The audit page
            # writes in the same order: the requirement, then its answers.
            answers = Answer.objects.filter(
                Q(question__requirement_node__framework__library=library)
                | Q(question__page__quick_form__library=library)
            )
            for held in rows, answers:
                held = held.select_for_update(of=("self",)).order_by("pk")
                list(held.values_list("pk"))
            before = _values(rows)
            nodes = RequirementNode.objects.filter(framework__library=library)
            open_before = set(_open(nodes))
            answer = update(library, strategy)
            emptied = {pk for _, pk in before - _values(rows)}
            if emptied:
                instead = (
                    ' Choose "Clamp" or "Rule of Three".' if strategy == "reset" else ""
                )
                refuse(
                    "guard.assessed_work",
                    f"This change would empty the assessment of"
                    f" {_number(len(emptied), 'requirement')}.{instead} Nothing was changed.",
                )
            _keep_assessable(open_before - set(_open(nodes)))
        return answer

    return wrapped


def _open(nodes):
    return nodes.filter(assessable=True).values_list("pk", flat=True)


def _values(rows) -> set:
    return {
        (name, pk)
        for name, filled in VALUES.items()
        for pk in rows.filter(filled).values_list("pk", flat=True)
    }


def _keeps_result(recompute):
    """A new question has no answer yet, so upstream would call the requirement not assessed.

    During an update it keeps result and score until somebody answers. A locked audit is not
    computed again at all.
    """

    @functools.wraps(recompute)
    def wrapped(row):
        if not _catalogue_changes.get() or settings.GUARD_REPORT_ONLY:
            return recompute(row)
        if row.compliance_assessment.is_locked:
            return None
        result, score, is_scored = row.result, row.score, row.is_scored
        recompute(row)
        no_result = RequirementAssessment.Result.NOT_ASSESSED
        if (row.result == no_result and result != no_result) or (
            row.score is None and score is not None
        ):
            row.result, row.score, row.is_scored = result, score, is_scored
        return None

    return wrapped


def _tells_why(change):
    """Give a refusal back as a text. Upstream shows such a text, and hides an exception.

    A library can change the ones that it needs. A refusal there passes through, so that the
    outer change is undone as well.
    """

    @functools.wraps(change)
    def wrapped(library, *args, **kwargs):
        if _catalogue_changes.get():
            return change(library, *args, **kwargs)
        mark = _catalogue_changes.set(True)
        try:
            return change(library, *args, **kwargs)
        except Refused as refusal:
            return refusal.message
        finally:
            _catalogue_changes.reset(mark)

    return wrapped


def _tells_the_batch_why(destroy):
    """When many records are deleted at once, the answer carries the reason as text. One record
    alone gets the same answer as before."""

    @functools.wraps(destroy)
    def wrapped(view, instance):
        try:
            return destroy(view, instance)
        except Refused as refusal:
            why = {"non_field_errors": refusal.messages}
            raise AnswerWithReason(why) from refusal

    return wrapped


# AD-11: an import


@functools.cache
def homes(model) -> tuple:
    """Where a record lives: its domain, and each record that takes it along when it goes."""
    return tuple(
        field
        for field in model._meta.concrete_fields
        if field.is_relation
        and field.remote_field.on_delete is CASCADE
        and not issubclass(field.related_model, CATALOGUE)
    )


def before_save(sender, instance, raw=False, update_fields=None, **kwargs):
    if raw or instance._state.adding or not context.import_door.get():
        return
    written = [
        field
        for field in homes(sender)
        if update_fields is None or {field.name, field.attname} & set(update_fields)
    ]
    if not written:
        return
    rows = sender._base_manager.filter(pk=instance.pk)
    saved = rows.values(*(field.attname for field in written)).first() or {}
    for field in written:
        new = field.to_python(getattr(instance, field.attname))  # it can be a text
        if saved.get(field.attname) not in (None, new):
            home = field.related_model
            place = "domain" if home is Folder else str(home._meta.verbose_name).lower()
            refuse(
                "guard.import_move",
                f"An import does not move a record to another {place}. The record stays as"
                " it was. Correct the row, or move the record by hand first.",
            )


def _is_an_import(run):
    """The trial run of the chat is sent when the middleware is done, and its mark is gone."""

    @functools.wraps(run)
    def wrapped(*args, **kwargs):
        mark = context.import_door.set(True)
        try:
            return run(*args, **kwargs)
        finally:
            context.import_door.reset(mark)

    return wrapped


def connect() -> None:
    """Called by GuardConfig.ready(). A second call changes nothing."""
    for model in KEEP:
        pre_delete.connect(before_delete, sender=model, dispatch_uid="guard.keep")
    pre_save.connect(before_retype, sender=Question, dispatch_uid="guard.keep")
    for model in PARTS:
        pre_save.connect(before_edit, sender=model, dispatch_uid="guard.edit")
    pre_save.connect(before_save, dispatch_uid="guard.import_move")
    m2m_changed.connect(
        before_unlink,
        sender=Answer.selected_choices.through,
        dispatch_uid="guard.chosen_answer",
    )
    upstream.wrap(
        "core.models",
        "LoadedLibrary.update",
        lambda update: _tells_why(_keeps_values(update)),
    )
    upstream.wrap("core.models", "StoredLibrary.load", _tells_why)
    upstream.wrap(
        "core.models", "RequirementAssessment.recompute_assessment", _keeps_result
    )
    upstream.wrap(
        "core.views", "BaseModelViewSet.perform_destroy", _tells_the_batch_why
    )
    upstream.wrap("chat.importer", "run_import", _is_an_import)
