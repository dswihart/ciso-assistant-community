"""A record moves to another domain together with everything that belongs to it.

The parts listed in PARTS get the domain of their record in the same transaction. A batch move is
done for all chosen records or for none.
"""

import functools

from auditlog.registry import auditlog
from django.apps import apps
from django.db.models.signals import post_save, pre_save
from rest_framework.response import Response

from guard import upstream
from guard.policy.modes import mode
from guard.services.whole import number, undo, whole, would_undo
from guard.upstream import Folder

# What moves: the kind of its parts, and the way from the part to the record. Not listed: parts
# that upstream moves itself, such as the requirements of an audit and the risks of a risk
# assessment.
_AUDIT = "compliance_assessment"
_ANSWER = f"requirement_assessment__{_AUDIT}"
_CONTROL = {"core.Comment": "applied_control"}
_STUDY = "ebios_rm_study"
PARTS = {
    "core.ComplianceAssessment": {
        "core.Answer": _ANSWER,
        "core.AnswerAttachment": f"answer__{_ANSWER}",
        "core.RequirementAssignment": _AUDIT,
        "core.RequirementAssignmentEvent": f"assignment__{_AUDIT}",
        "core.Comment": _ANSWER,
    },
    "core.RiskAssessment": {"core.Comment": "risk_scenario__risk_assessment"},
    "core.FindingsAssessment": {
        "core.Finding": "findings_assessment",
        "core.Comment": "finding__findings_assessment",
    },
    "core.Finding": {"core.Comment": "finding"},
    "core.AppliedControl": _CONTROL,
    "core.Policy": _CONTROL,
    "core.TaskTemplate": {
        "core.TaskNode": "task_template",
        "core.Comment": "task_template",
    },
    "core.Evidence": {"core.EvidenceRevision": "evidence"},
    "core.Incident": {"core.TimelineEntry": "incident"},
    "core.ValidationFlow": {"core.FlowEvent": "validation_flow"},
    "core.QuickFormResponse": {
        "core.Answer": "response",
        "core.AnswerAttachment": "answer__response",
        "core.QuickFormApplication": "response",
        "core.QuickFormOutcome": "response",
    },
    "core.ObjectClassification": {"core.ClassificationLevel": "object_classification"},
    "resilience.BusinessImpactAnalysis": {
        "resilience.AssetAssessment": "bia",
        "resilience.EscalationThreshold": "asset_assessment__bia",
    },
    "doc_management.DocumentContainer": {
        "doc_management.ManagedDocument": "container",
        "doc_management.DocumentRevision": "document__container",
        "doc_management.DocumentAttachment": "document__container",
        "doc_management.DocumentEdit": "revision__document__container",
    },
    "ebios_rm.EbiosRMStudy": {
        "ebios_rm.FearedEvent": _STUDY,
        "ebios_rm.RoTo": _STUDY,
        "ebios_rm.Stakeholder": _STUDY,
        "ebios_rm.StrategicScenario": _STUDY,
        "ebios_rm.AttackPath": _STUDY,
        "ebios_rm.OperationalScenario": _STUDY,
        "ebios_rm.OperatingMode": f"operational_scenario__{_STUDY}",
        "ebios_rm.KillChain": f"operating_mode__operational_scenario__{_STUDY}",
    },
    "privacy.Processing": {
        f"privacy.{name}": "processing"
        for name in (
            "Purpose",
            "PersonalData",
            "DataSubject",
            "DataRecipient",
            "DataContractor",
            "DataTransfer",
            "DpiaRequirementChange",
        )
    },
    "tprm.Entity": {"tprm.EntityScore": "entity"},
    "metrology.Dashboard": {"metrology.DashboardWidget": "dashboard"},
}


def before_save(sender, instance, raw=False, update_fields=None, **kwargs):
    instance._guard_came_from = None
    if raw or instance._state.adding:
        return
    if update_fields is not None and not {"folder", "folder_id"} & set(update_fields):
        return
    rows = sender._base_manager.filter(pk=instance.pk)
    before = rows.values_list("folder_id", flat=True).first()
    if before is not None and before != instance.folder_id:
        instance._guard_came_from = before


def after_save(sender, instance, raw=False, **kwargs):
    """Upstream saves a record and its parts in one transaction, and this belongs to it."""
    before = getattr(instance, "_guard_came_from", None)
    instance._guard_came_from = None
    how = mode("move_whole")
    if before is None or raw or how == "off":
        return
    # A supplier's people read what is in their workspace. Upstream hands over the audit with its
    # answers and leaves the comments of the domain where they are.
    for_a_supplier = instance.folder.content_type == Folder.ContentType.ENCLAVE
    for label, way in PARTS[sender._meta.label].items():
        if for_a_supplier and label == "core.Comment":
            continue
        model = apps.get_model(label)
        # A part that somebody has put elsewhere stays there.
        rows = model._base_manager.filter(**{way: instance.pk}, folder_id=before)
        if how == "report":
            if left := rows.count():
                would_undo("move_whole", kind=label, left_behind=left)
            continue
        rows = list(rows)
        for row in rows:
            row.folder_id = instance.folder_id
        if auditlog.contains(model):
            upstream.bulk_update_with_log(model, rows, ["folder"])
        else:  # upstream keeps no log of this kind
            model._base_manager.bulk_update(rows, ["folder"], batch_size=500)


def _all_or_none(batch_action):
    @functools.wraps(batch_action)
    def wrapped(view, request, *args, **kwargs):
        data = request.data if hasattr(request.data, "get") else {}
        how = mode("move_whole")
        if data.get("action") != "change_folder" or how == "off":
            return batch_action(view, request, *args, **kwargs)
        if how == "report":
            answer = batch_action(view, request, *args, **kwargs)
            if _failed(answer):
                would_undo("move_whole", records=len(_failed(answer)))
            return answer
        with whole():
            answer = batch_action(view, request, *args, **kwargs)
            if _failed(answer) or answer.status_code >= 400:
                undo()
                return _nothing_moved(answer)
        return answer

    return wrapped


def _failed(answer) -> list:
    return answer.data.get("failed", []) if isinstance(answer.data, dict) else []


def _nothing_moved(answer) -> Response:
    failed = _failed(answer)
    if not failed:
        return answer
    text = (
        f"Nothing was moved, because {number(len(failed), 'record')} could not be moved."
        " (guard.move_undone)"
    )
    others = [{**record, "error": text} for record in answer.data["succeeded"]]
    body = {
        "succeeded": [],
        "failed": [*failed, *others],
        "code": "guard.move_undone",
        "detail": text,
    }
    return Response(body, status=answer.status_code)


def connect() -> None:
    for label, parts in PARTS.items():
        model = apps.get_model(label)
        for part, way in parts.items():
            # Asks no database. A name that upstream has changed ends the start here, and not
            # the first move of somebody.
            apps.get_model(part)._base_manager.filter(**{f"{way}__folder": None})
        pre_save.connect(before_save, model, dispatch_uid="guard.move")
        post_save.connect(after_save, model, dispatch_uid="guard.move")
    upstream.wrap("core.views", "BaseModelViewSet.batch_action", _all_or_none)
