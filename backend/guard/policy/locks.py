"""What is locked stays as it is, whichever door is used (AD-7), and a sync loses no rating.

- A locked risk assessment and a locked audit take no change: not in the record itself, not in
  its risks, requirements, answers and links, and not by adding or deleting one of them.
- A requirement of an audit does not move to another audit.
- An assessment that an accepted validation has locked is not unlocked before the validation is
  revoked.
- A locked assessment is not deleted, also not together with something above it, such as an
  EBIOS RM study or the assessment of a supplier. Only a whole domain takes it along.
- A sync never replaces a rating with "not rated".
- Who works on a locked audit does not change either. This rule, locked_assignments, has a
  switch of its own, because some people lock an audit first and close its assignments later.
  On enforce, a campaign with a locked audit does not start: upstream starts all or nothing.

Unlocking needs the right to change the assessment. Accepting or
revoking a risk acceptance may write the treatment of a risk that is in a locked assessment, and
nothing else (AD-8).

Each rule has a mode, see guard/policy/modes.py.

This ends when upstream has the same rules.

The rules listen to Django's save, delete and link signals, and stand around the upstream functions
that are named in connect().
"""

import functools
from contextvars import ContextVar
from typing import NamedTuple

from django.db import transaction
from django.db.models import QuerySet
from django.db.models.signals import m2m_changed, pre_delete, pre_save

from guard import upstream
from guard.context import actor
from guard.policy import records
from guard.policy.modes import logger, mode, would_refuse
from guard.upstream import (
    Answer,
    AnswerAttachment,
    ComplianceAssessment,
    Folder,
    RequirementAssessment,
    RequirementAssignment,
    RiskAssessment,
    RiskScenario,
    RoleAssignment,
    ValidationFlow,
)

LOCKED_RISKS = "guard.locked_risk_assessment"
LOCKED_AUDIT = "guard.locked_audit"
LOCKED_DELETE = "guard.locked_delete"
APPROVED_LOCK = "guard.approved_lock"
FIXED_AUDIT = "guard.fixed_audit"
KEPT_RATING = "guard.sync_keeps_rating"
LOCKED_ASSIGNMENTS = "locked_assignments"

# True while a risk acceptance writes its effect to the risks it covers (AD-8).
approval_effect: ContextVar[bool] = ContextVar("guard_approval_effect", default=False)


def refuse(rule: str, text: str, **about) -> None:
    now = mode(rule)
    if now == "report":
        would_refuse(rule=rule, **about)
    elif now == "enforce":
        raise records.Refused(f"{text} Nothing was changed. ({rule})", code=rule)


# What stands in the database, and what a save would change


def stored(instance) -> dict | None:
    """The saved row. Within a transaction it is held, so that two decisions wait in line."""
    if instance._state.adding:
        return None
    rows = type(instance)._base_manager.filter(pk=instance.pk)
    if transaction.get_connection().in_atomic_block:
        rows = rows.select_for_update()
    return rows.values(*(f.attname for f in instance._meta.concrete_fields)).first()


def changed(instance, before: dict, update_fields=None) -> set[str]:
    """The names of the fields that this save would change. The time stamp does not count."""
    return {
        field.name
        for field in instance._meta.concrete_fields
        if field.name != "updated_at"
        and (update_fields is None or {field.name, field.attname} & set(update_fields))
        and _differs(field, getattr(instance, field.attname), before[field.attname])
    }


def _differs(field, new, old) -> bool:
    if hasattr(new, "resolve_expression"):
        return True  # the database would calculate it
    return new != old and field.to_python(new) != old  # it can be a text


class _Begun:
    """Waits in the list of things to do after the commit, and does nothing there. Django
    empties that list at the end of each transaction, also when it fails."""

    def __init__(self, key):
        self.key = key

    def __call__(self):
        pass


def begin(instance) -> None:
    """This record was made or locked just now. Whoever did it may finish: a form is saved
    first and its links after that, and an import makes a record and then what belongs to it."""
    if transaction.get_connection().in_atomic_block:
        transaction.on_commit(_Begun(instance.pk))


def begun() -> set:
    waiting = transaction.get_connection().run_on_commit
    return {entry[1].key for entry in waiting if isinstance(entry[1], _Begun)}


def started_at(origin) -> type:
    """The model of the record that somebody asked to delete."""
    return origin.model if isinstance(origin, QuerySet) else type(origin)


def goes_with_a_domain(origin) -> bool:
    """Somebody deletes a whole domain. An enclave is a folder as well, but it belongs to the
    assessment of one supplier and goes with that."""
    if started_at(origin) is not Folder:
        return False
    enclave = Folder.ContentType.ENCLAVE
    if isinstance(origin, QuerySet):
        return not origin.filter(content_type=enclave).exists()
    return origin.content_type != enclave


# Locked assessments


class Part(NamedTuple):
    whole: type
    link: str  # the field that leads to the assessment
    back: str  # from the assessment back to what that field holds


WHOLES = {RiskAssessment: LOCKED_RISKS, ComplianceAssessment: LOCKED_AUDIT}
PARTS = {
    RiskScenario: Part(RiskAssessment, "risk_assessment_id", "pk"),
    RequirementAssessment: Part(ComplianceAssessment, "compliance_assessment_id", "pk"),
    Answer: Part(
        ComplianceAssessment, "requirement_assessment_id", "requirement_assessments"
    ),
    AnswerAttachment: Part(
        ComplianceAssessment, "answer_id", "requirement_assessments__answers"
    ),
}


def _is_locked(whole, **where) -> bool:
    locked = whole._base_manager.filter(is_locked=True, **where)
    return locked.exclude(pk__in=begun()).exists()


def _in_locked(sender, links) -> bool:
    part = PARTS[sender]
    links = [link for link in links if link is not None]
    return bool(links) and _is_locked(part.whole, **{f"{part.back}__in": links})


def _refuse_locked(whole, name="", **about) -> None:
    kind = str(whole._meta.verbose_name).lower()
    what = f'The {kind} "{name}"' if name else f"This {kind}"
    refuse(WHOLES[whole], f"{what} is locked. Unlock it first.", **about)


def _name_for_reader(rule, whole, ids) -> str:
    """The name of the locked assessment, when the answer goes to somebody who may read it. One
    request can reach many assessments, and the person has to know which one to unlock."""
    person = actor()
    if person is None or mode(rule) != "enforce":
        return ""
    found = whole._base_manager.filter(
        pk__in=RoleAssignment.get_viewable_object_ids(person, whole)
    ).filter(pk__in=ids, is_locked=True)
    return found.exclude(pk__in=begun()).values_list("name", flat=True).first() or ""


def before_whole_save(sender, instance, raw=False, update_fields=None, **kwargs):
    before = None if raw else stored(instance)
    if before is None or not before["is_locked"]:
        if instance.is_locked:
            begin(instance)
        return
    if instance.pk in begun():
        return
    new = changed(instance, before, update_fields)
    if "is_locked" in new and not instance.is_locked:
        _keep_approved_lock(instance)
    elif new - {"is_locked"}:
        name = _name_for_reader(WHOLES[sender], sender, [instance.pk])
        _refuse_locked(sender, name, id=str(instance.pk), fields=sorted(new))


def _keep_approved_lock(instance):
    accepted = ValidationFlow.Status.ACCEPTED
    if ValidationFlow.containing(instance).filter(status=accepted).exists():
        refuse(
            APPROVED_LOCK,
            "An accepted validation has locked this assessment. The approver has to revoke"
            " the validation first.",
            id=str(instance.pk),
        )


def before_whole_delete(sender, instance, origin=None, **kwargs):
    if not goes_with_a_domain(origin) and _is_locked(sender, pk=instance.pk):
        what = str(sender._meta.verbose_name).lower()
        refuse(
            LOCKED_DELETE,
            f"A locked {what} is not deleted. Unlock it first.",
            id=str(instance.pk),
        )


def before_assignment_save(sender, instance, raw=False, update_fields=None, **kwargs):
    if raw:
        return
    before = stored(instance)
    new = {"new"} if before is None else changed(instance, before, update_fields)
    audits = {instance.compliance_assessment_id}
    if before is not None:
        audits.add(before["compliance_assessment_id"])
    if new and _is_locked(ComplianceAssessment, pk__in=audits):
        _refuse_assignment(instance, new, audits)


def _refuse_assignment(assignment, new, audits=()):
    """Two rules can say no here, and only one of them answers: the one that refuses, or the
    first that reports.

    The status of an assignment also decides about the open reviews of its requirements. So that
    status is a part of the audit itself."""
    rules = [LOCKED_ASSIGNMENTS]
    review = RequirementAssessment.ReviewState
    if (
        "status" in new
        and assignment.requirement_assessments.filter(
            review_state__in=(review.CHANGES_REQUESTED, review.RESUBMITTED)
        ).exists()
    ):
        rules.insert(0, LOCKED_AUDIT)
    rule = min(rules, key=lambda rule: ("enforce", "report", "off").index(mode(rule)))
    audits = audits or [assignment.compliance_assessment_id]
    name = _name_for_reader(rule, ComplianceAssessment, audits)
    what = f'The audit "{name}"' if name else "This audit"
    refuse(
        rule,
        f"{what} is locked. Unlock it before you change who works on it, or how far they are.",
        id=str(assignment.pk),
        fields=sorted(new),
    )


def before_assignment_delete(sender, instance, origin=None, **kwargs):
    if origin is None or started_at(origin) is sender:
        if _is_locked(ComplianceAssessment, pk=instance.compliance_assessment_id):
            _refuse_assignment(instance, {"deleted"})


def before_assignment_link(
    sender, instance, action, reverse, pk_set=None, field=None, **kwargs
):
    owners = linked_owners(instance, action, reverse, pk_set, field)
    for assignment in RequirementAssignment.objects.filter(pk__in=owners):
        if _is_locked(ComplianceAssessment, pk=assignment.compliance_assessment_id):
            _refuse_assignment(assignment, {field.name})


def before_part_save(sender, instance, raw=False, update_fields=None, **kwargs):
    # A change of the catalogue has its own rules, in guard/policy/records.py.
    if raw or records._catalogue_changes.get():
        return
    part = PARTS[sender]
    before = stored(instance)
    if before is None:
        new, links = {"new"}, [getattr(instance, part.link)]
    else:
        new = changed(instance, before, update_fields)
        links = [before[part.link], getattr(instance, part.link)]
    if not new:
        return
    if sender is RequirementAssessment and "compliance_assessment" in new:
        refuse(
            FIXED_AUDIT,
            "A requirement does not move to another audit.",
            id=str(instance.pk),
        )
    if not _in_locked(sender, links):
        return
    if sender is RiskScenario and before is not None and approval_effect.get():
        if mode(LOCKED_RISKS) == "enforce":
            _only_the_treatment(instance, before)
        return
    _refuse_locked(part.whole, id=str(instance.pk), fields=sorted(new))


def _only_the_treatment(scenario, before):
    """Saving a risk also calculates its levels again. Under a lock they stay as they were."""
    for field in scenario._meta.concrete_fields:
        if field.name not in ("treatment", "updated_at"):
            setattr(scenario, field.attname, before[field.attname])


def before_part_delete(sender, instance, origin=None, **kwargs):
    if origin is None or started_at(origin) in PARTS:
        part = PARTS[sender]
        if _in_locked(sender, [getattr(instance, part.link)]):
            _refuse_locked(part.whole, id=str(instance.pk), fields=["deleted"])


def before_link(
    sender, instance, action, reverse, pk_set=None, owner=None, field=None, **kwargs
):
    """`owner` is the model that has the links. They can also be set from the other side."""
    if records._catalogue_changes.get():
        return
    owners = linked_owners(instance, action, reverse, pk_set, field)
    if not owners:
        return
    if owner in WHOLES:
        whole, locked = owner, _is_locked(owner, pk__in=owners)
    else:
        part = PARTS[owner]
        rows = owner._base_manager.filter(pk__in=owners)
        whole = part.whole
        locked = _in_locked(owner, rows.values_list(part.link, flat=True))
    if locked:
        _refuse_locked(whole, field=field.name)


def linked_owners(instance, action, reverse, pk_set, field) -> set:
    """The records whose links are about to change. Empty when nothing would change."""
    if action in ("pre_add", "pre_remove"):
        if not pk_set:
            return set()
        return set(pk_set) if reverse else {instance.pk}
    if action != "pre_clear":
        return set()
    here, there = field.m2m_field_name(), field.m2m_reverse_field_name()
    rows = field.remote_field.through._base_manager.filter(
        **{there if reverse else here: instance.pk}
    )
    return set(rows.values_list(f"{here}_id", flat=True))


# Rules around single functions of upstream


def _asks_the_lock(change):
    """For the sync of an audit and for suggested controls: the lock is asked before they begin."""

    @functools.wraps(change)
    def wrapped(record, *args, **kwargs):
        is_audit = isinstance(record, ComplianceAssessment)
        audit = record.pk if is_audit else record.compliance_assessment_id
        trial = args[0] if args else kwargs.get("dry_run", is_audit)
        if not trial and _is_locked(ComplianceAssessment, pk=audit):
            _refuse_locked(ComplianceAssessment, id=str(record.pk))
        return change(record, *args, **kwargs)

    return wrapped


def _marks_its_effect(set_state):
    """Accepting and revoking write the treatment of the risks. That is also right under a lock."""

    @functools.wraps(set_state)
    def wrapped(acceptance, state):
        mark = approval_effect.set(True)
        try:
            return set_state(acceptance, state)
        finally:
            approval_effect.reset(mark)

    return wrapped


# A sync loses no rating

RATINGS = ("current_proba", "current_impact", "inherent_proba", "inherent_impact")


def _skips_without_residual(sync):
    """A sync says: what was planned is now the present state. Without a residual rating nothing
    was planned, so the risk is left out, also in the preview, until it has one."""

    @functools.wraps(sync)
    def wrapped(scenario, reset_residual=False, dry_run=True):
        now = mode(KEPT_RATING)
        loses = any(
            getattr(scenario, f"current_{name}") >= 0
            and getattr(scenario, f"residual_{name}") < 0
            for name in ("proba", "impact")
        )
        if now != "off" and loses and sync(scenario, reset_residual, True):
            if now == "enforce":
                logger.info("guard.sync_skipped", id=str(scenario.pk))
                return []
            if not dry_run:
                would_refuse(rule=KEPT_RATING, id=str(scenario.pk))
        return sync(scenario, reset_residual, dry_run)

    return wrapped


def _keeps_ratings(set_level):
    """The same for a sync from an EBIOS RM study."""

    @functools.wraps(set_level)
    def wrapped(risk_scenario, impact, likelihood):
        now = mode(KEPT_RATING)
        before = {name: getattr(risk_scenario, name) for name in RATINGS}
        set_level(risk_scenario, impact, likelihood)
        for name, value in before.items():
            if now == "off" or not value >= 0 > getattr(risk_scenario, name):
                continue
            if now == "enforce":
                setattr(risk_scenario, name, value)
            else:
                would_refuse(rule=KEPT_RATING, id=str(risk_scenario.pk))

    return wrapped


def connect() -> None:
    """Called by GuardConfig.ready(). A second call changes nothing."""
    for model in WHOLES:
        pre_save.connect(before_whole_save, model, dispatch_uid="guard.lock")
        pre_delete.connect(before_whole_delete, model, dispatch_uid="guard.lock")
    for model in PARTS:
        pre_save.connect(before_part_save, model, dispatch_uid="guard.lock")
        pre_delete.connect(before_part_delete, model, dispatch_uid="guard.lock")
    assignment = {"sender": RequirementAssignment, "dispatch_uid": "guard.lock"}
    pre_save.connect(before_assignment_save, **assignment)
    pre_delete.connect(before_assignment_delete, **assignment)
    for field in RequirementAssignment._meta.many_to_many:
        m2m_changed.connect(
            functools.partial(before_assignment_link, field=field),
            field.remote_field.through,
            weak=False,
            dispatch_uid="guard.lock",
        )
    for model in (*WHOLES, *PARTS):
        for field in model._meta.many_to_many:
            m2m_changed.connect(
                functools.partial(before_link, owner=model, field=field),
                field.remote_field.through,
                weak=False,
                dispatch_uid="guard.lock",
            )
    for module, name, rule in (
        (
            "core.models",
            "ComplianceAssessment.sync_to_applied_controls",
            _asks_the_lock,
        ),
        (
            "core.models",
            "RequirementAssessment.create_applied_controls_from_suggestions",
            _asks_the_lock,
        ),
        ("core.models", "RiskAcceptance.set_state", _marks_its_effect),
        # It deletes the audit before it reaches BaseModelViewSet, where records.py has this rule.
        (
            "tprm.views",
            "EntityAssessmentViewSet.perform_destroy",
            records._tells_the_batch_why,
        ),
        (
            "core.models",
            "RiskScenario.sync_to_applied_controls",
            _skips_without_residual,
        ),
        ("ebios_rm.helpers", "_set_risk_level", _keeps_ratings),
    ):
        upstream.wrap(module, name, rule)
