"""The rules that can be switched one by one, and what each switch does.

settings.GUARD_RULES gives each rule a mode:
  off      the rule is not asked
  report   a refusal is logged as guard.would_refuse and nothing changes
  enforce  the rule refuses. Every value that is not known means this

The rules for sign-in, shut addresses, the catalogue and moves by an import are not here. They
always refuse.
"""

import structlog
from django.conf import settings

from guard import context

RULES = (
    # guard/policy/locks.py
    "guard.locked_risk_assessment",
    "guard.locked_audit",
    "guard.locked_delete",
    "guard.approved_lock",
    "guard.fixed_audit",
    "guard.sync_keeps_rating",
    "locked_assignments",
    # guard/policy/saves.py
    "guard.stale_save",
    # guard/services
    "import_whole",
    "copy_whole",
    "move_whole",
    "library_whole",
    "library_levels",
    "library_locked",
    # Belongs to a page that shows an update before it is made.
    "library_confirm",
)
MODES = ("off", "report", "enforce")

logger = structlog.get_logger(__name__)


def mode(rule: str) -> str:
    rules = getattr(settings, "GUARD_RULES", {})
    if not isinstance(rules, dict):
        return "enforce"
    found = rules.get(rule, "report")
    if found == "off":
        return "off"
    # GUARD_REPORT_ONLY is on in guard.settings_upstream_tests only.
    if found == "report" or getattr(settings, "GUARD_REPORT_ONLY", False):
        return "report"
    return "enforce"


def would_refuse(**about) -> None:
    """The line for a rule in report mode. A record can be saved several times in one request,
    and a batch asks for each record: the same line is written once for each request."""
    seen = context.reported.get()
    line = tuple(sorted((name, str(value)) for name, value in about.items()))
    if seen is not None:
        if line in seen:
            return
        seen.add(line)
    logger.warning("guard.would_refuse", **about)


def problems():
    """For the start check. It names a switch with a wrong name or a wrong value."""
    rules = getattr(settings, "GUARD_RULES", {})
    if not isinstance(rules, dict):
        yield "GUARD_RULES must be a list of rules with a mode for each."
        return
    for name, value in rules.items():
        if name not in RULES:
            yield f"GUARD_RULES names {name}, and guard has no such rule."
        if value not in MODES:
            yield f"GUARD_RULES sets {name} to {value!r}. Use off, report or enforce."
    if rules.get("library_confirm") == "enforce":
        yield (
            "GUARD_RULES sets library_confirm to enforce, and that needs a preview page for"
            " updates. Use off or report."
        )
