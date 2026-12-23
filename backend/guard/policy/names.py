"""The overview of supplier assessments names no hidden supplier and no hidden service.

A name from a domain that this person may not see becomes the dash that stands for "none".
"""

import functools

from guard import upstream
from guard.upstream import Entity, RoleAssignment, Solution


def _names_only_what_is_visible(metrics):
    @functools.wraps(metrics)
    def wrapped(view, request):
        response = metrics(view, request)
        rows = response.data

        def visible(model):
            seen = RoleAssignment.get_viewable_object_ids(request.user, model)
            return model.objects.filter(pk__in=seen)

        suppliers = {str(pk) for pk in visible(Entity).values_list("pk", flat=True)}
        services = {}
        for assessment, name in (
            visible(Solution)
            .filter(entity_assessments__in=[r["entity_assessment_id"] for r in rows])
            .values_list("entity_assessments", "name")
        ):
            services.setdefault(assessment, []).append(name)
        for row in rows:
            row["solutions"] = ",".join(services.get(row["entity_assessment_id"], "-"))
            if row["entity_id"] not in suppliers:
                row["provider"], row["tier"] = "-", None
        return response

    return wrapped


def connect() -> None:
    """Called by GuardConfig.ready(). A second call changes nothing."""
    upstream.wrap(
        "tprm.views", "EntityAssessmentViewSet.metrics", _names_only_what_is_visible
    )
