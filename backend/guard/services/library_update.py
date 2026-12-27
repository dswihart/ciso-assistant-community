"""An update of a library is done completely or not at all, and what is locked stays (AD-12).

This holds for every door that updates or loads a library, also the library builder and a library
that is updated because another one needs it:
- An update that ends with an error leaves nothing behind, in no library.
- When a risk matrix changes, the stored levels of the risks are calculated again. A locked risk
  assessment is not changed, so then the update is refused.
- A locked audit keeps its scores, its results, its scale and its groups. An update that would
  change one of them is refused.

The rule library_confirm belongs to a page that shows an update before it is made.

These end when upstream does the same.
"""

import functools
from operator import or_

from django.db.models import Q
from rest_framework.response import Response

from guard import upstream
from guard.policy import records
from guard.policy.modes import mode
from guard.services.whole import number, undo, whole, would_undo
from guard.upstream import (
    ComplianceAssessment,
    EscalationThreshold,
    FearedEvent,
    KillChain,
    OperatingMode,
    OperationalScenario,
    PostureAssessment,
    RequirementAssessment,
    RiskAssessment,
    RiskMatrix,
    RiskScenario,
    StrategicScenario,
    risk_scoring,
)

# What upstream says before it has begun. There is nothing to undo then.
NOT_BEGUN = ("libraryHasNoUpdate", "This library has already been loaded.")


# For every door: completely or not at all


class _Ended(Exception):
    """An error that upstream gives back as a text and then forgets."""


def _whole_change(change):
    @functools.wraps(change)
    def wrapped(library, *args, **kwargs):
        how = mode("library_whole")
        if how != "enforce":
            answer = change(library, *args, **kwargs)
            if how == "report" and answer not in (None, *NOT_BEGUN):
                would_undo("library_whole", library=library.urn)
            return answer
        try:
            with whole():
                answer = change(library, *args, **kwargs)
                if answer is not None:
                    undo()
            return answer
        except _Ended as end:
            return str(end)

    return wrapped


def _tells_the_error(update_mapping_sets):
    @functools.wraps(update_mapping_sets)
    def wrapped(updater):
        error = update_mapping_sets(updater)
        how = mode("library_whole")
        if error is not None and how == "enforce":
            raise _Ended(error)
        if error is not None and how == "report":
            would_undo("library_whole", library=updater.old_library.urn)
        return error

    return wrapped


# For every door: a locked audit stays as it is

WORK = ("is_scored", "is_score_overridden", *records.VALUES)
GROUPS = "selected_implementation_groups"
SCALE = ("min_score", "max_score", "scores_definition", "score_scale_preset")


def _locked_audits_stay(update_frameworks):
    """Compares the locked audits before and after the update, and refuses when one would change."""

    @functools.wraps(update_frameworks)
    def wrapped(updater):
        how = mode("library_locked")
        if how == "off":
            return update_frameworks(updater)
        urns = [framework["urn"].lower() for framework in updater.new_frameworks]
        where = Q(framework__urn__in=urns, is_locked=True)
        before = _locked(where)
        answer = update_frameworks(updater)
        after = _locked(where)
        audits, parts = set(), []
        for part, rows in before.items():
            # A row that is gone is a matter of guard/policy/records.py.
            changed = {
                row[0] for pk, row in rows.items() if row != after[part].get(pk, row)
            }
            if changed:
                audits |= changed
                parts.append(part)
        if audits and how == "report":
            would_undo("library_locked", audits=len(audits))
        elif audits:
            it = "it" if len(audits) == 1 else "them"
            records.refuse(
                "guard.locked_update",
                f"{number(len(audits), 'locked audit')} would change"
                f" ({', '.join(parts)}). Unlock {it} first. Nothing was changed.",
            )
        return answer

    return wrapped


def _locked(where) -> dict:
    """The parts of the locked audits. The first value of each row is the id of its audit."""
    audits = ComplianceAssessment.objects.filter(where)
    postures = PostureAssessment.objects.filter(where)
    work = RequirementAssessment.objects.filter(compliance_assessment__in=audits)
    return {
        "scores or results": {
            row[0]: row[1:]
            for row in work.values_list("pk", "compliance_assessment_id", *WORK)
        },
        "score scale": {row[0]: row for row in audits.values_list("pk", *SCALE)},
        "groups": {
            row[0]: row
            for model in (audits, postures)
            for row in model.values_list("pk", GROUPS)
        },
    }


# For every door: the levels follow the risk matrix

KINDS = ("inherent", "current", "residual")


def _levels_follow(update_matrices):
    @functools.wraps(update_matrices)
    def wrapped(updater):
        answer = update_matrices(updater)
        if mode("library_levels") != "off":
            urns = [matrix["urn"].lower() for matrix in updater.new_matrices]
            for matrix in RiskMatrix.objects.filter(urn__in=urns):
                _calculate_levels(matrix)
        return answer

    return wrapped


def _calculate_levels(matrix) -> None:
    enforced = mode("library_levels") == "enforce"
    risks = RiskScenario.objects.filter(risk_assessment__risk_matrix=matrix)
    risks = risks.select_related("risk_assessment__risk_matrix").order_by("pk")
    lost, new = [], []
    for risk in risks.select_for_update(of=("self",)):
        try:
            levels = {f"{kind}_level": _level(risk, kind) for kind in KINDS}
        except LookupError:
            lost.append(risk)
            continue
        if any(getattr(risk, name) != level for name, level in levels.items()):
            new.append(risk)
    locked = [risk for risk in new if risk.risk_assessment.is_locked]
    name = records._short(matrix)
    impacts = len(matrix.json_definition["impact"])
    values = EscalationThreshold.objects.filter(
        asset_assessment__bia__risk_matrix=matrix, quali_impact__gte=impacts
    ).count()
    studies = _studies_outside(matrix)
    tolerances = RiskAssessment.objects.filter(
        risk_matrix=matrix, risk_tolerance__gte=len(matrix.json_definition["risk"])
    ).count()
    if not enforced:
        if lost or new or values or studies or tolerances:
            gone = len(lost) + values + studies + tolerances
            would_undo("library_levels", lost=gone, stale=len(new))
        return
    if lost:
        records.refuse(
            "guard.level_gone",
            f'{number(len(lost), "risk")} in the matrix "{name}" would have a probability or'
            " an impact that no longer exists. Rate them again first. Nothing was changed.",
        )
    if values:
        records.refuse(
            "guard.level_gone",
            f'{number(values, "threshold")} of an impact analysis with the matrix "{name}"'
            " would have an impact that no longer exists. Change them first. Nothing was"
            " changed.",
        )
    if studies:
        records.refuse(
            "guard.level_gone",
            f"{studies} EBIOS RM risk {'study' if studies == 1 else 'studies'} with the"
            f' matrix "{name}" would have a gravity or a likelihood that no longer exists.'
            " Rate it again first. Nothing was changed.",
        )
    if tolerances:
        records.refuse(
            "guard.level_gone",
            f'{number(tolerances, "risk assessment")} with the matrix "{name}" would have'
            " a risk tolerance that no longer exists. Choose it again first. Nothing was"
            " changed.",
        )
    if locked:
        records.refuse(
            "guard.locked_levels",
            f"{number(len(locked), 'risk')} in a locked risk assessment would get another"
            " level. Unlock the assessment first. Nothing was changed.",
        )
    for risk in new:
        # The save of upstream calculates, logs and refreshes the figures of the day.
        risk.save(update_fields=[f"{kind}_level" for kind in KINDS])


def _studies_outside(matrix) -> int:
    """How many studies have a rating that is not on the scales of the matrix."""
    impacts = len(matrix.json_definition["impact"])
    chances = len(matrix.json_definition["probability"])
    found = set()
    for model, way, limit, names in (
        (FearedEvent, "", impacts, ("gravity",)),
        (StrategicScenario, "", impacts, ("gravity_forced",)),
        (OperationalScenario, "", chances, ("likelihood", "likelihood_forced")),
        (
            OperatingMode,
            "operational_scenario__",
            chances,
            ("likelihood", "computed_likelihood"),
        ),
        (
            KillChain,
            "operating_mode__operational_scenario__",
            chances,
            ("success_probability", "technical_difficulty"),
        ),
    ):
        study = f"{way}ebios_rm_study"
        outside = functools.reduce(or_, [Q(**{f"{n}__gte": limit}) for n in names])
        rows = model.objects.filter(outside, **{f"{study}__risk_matrix": matrix})
        found |= set(rows.values_list(f"{study}_id", flat=True))
    return len(found)


def _level(risk, kind) -> int:
    chance = getattr(risk, f"{kind}_proba")
    impact = getattr(risk, f"{kind}_impact")
    if chance < 0 or impact < 0:
        return -1
    return risk_scoring(chance, impact, risk.risk_assessment.risk_matrix)


# Upstream's own address


def _preview_first(update):
    """The button of upstream updates at once, with a GET. The preview takes its place."""

    @functools.wraps(update)
    def wrapped(view, request, *args, **kwargs):
        how = mode("library_confirm")
        if how == "report":
            would_undo("library_confirm")
        if how != "enforce":
            return update(view, request, *args, **kwargs)
        text = (
            "Open the preview of this update and confirm it there. Nothing was changed."
        )
        body = {"error": text, "code": "guard.preview_first", "detail": text}
        return Response(body, status=409)

    return wrapped


def connect() -> None:
    for module, name, rule in (
        ("core.models", "LibraryUpdater.update_frameworks", _locked_audits_stay),
        ("core.models", "LibraryUpdater.update_risk_matrices", _levels_follow),
        (
            "core.models",
            "LibraryUpdater.update_requirement_mapping_sets",
            _tells_the_error,
        ),
        # Around the rules of guard/policy/records.py, so that their refusal undoes everything.
        ("core.models", "LoadedLibrary.update", _whole_change),
        ("core.models", "StoredLibrary.load", _whole_change),
        ("library.views", "LoadedLibraryViewSet._update", _preview_first),
    ):
        upstream.wrap(module, name, rule)
