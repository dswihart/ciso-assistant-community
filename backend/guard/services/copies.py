"""A copy is complete or is not there.

Upstream makes the new record first and its parts and links after that, each on its own. The
same goes for the risks that a risk assessment takes over from its EBIOS RM study.
This ends when these actions of upstream run in one transaction.
"""

import functools

from django.db import transaction

from guard import upstream
from guard.policy.modes import mode
from guard.services.whole import undo, whole

# Policies are copied by the action of the applied controls.
COPIES = [
    ("core.views", "RiskAssessmentViewSet.duplicate"),
    ("core.views", "RiskAssessmentViewSet.convert_to_quantitative"),
    ("core.views", "RiskAssessmentViewSet.sync_from_ebios_rm"),
    ("core.views", "AppliedControlViewSet.duplicate"),
    ("core.views", "OrganisationObjectiveViewSet.duplicate"),
    ("ebios_rm.views", "EbiosRMStudyViewSet.duplicate"),
    ("portals.views", "PortalViewSet.duplicate"),
]


def _whole_copy(copy):
    @functools.wraps(copy)
    def wrapped(view, request, *args, **kwargs):
        # A copy that breaks off answers with an error of its own, so there is nothing to
        # report here.
        if mode("copy_whole") != "enforce":
            return copy(view, request, *args, **kwargs)
        with whole():
            answer = copy(view, request, *args, **kwargs)
            if answer.status_code >= 400:
                undo()
            elif transaction.get_rollback():
                raise RuntimeError("The copy was undone, and nobody said why.")
        return answer

    return wrapped


def connect() -> None:
    for module, name in COPIES:
        upstream.wrap(module, name, _whole_copy)
