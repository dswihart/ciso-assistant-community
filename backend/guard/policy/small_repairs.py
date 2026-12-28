"""Two small repairs of what upstream answers. They refuse nothing and show nobody more.

tier_search   the history of the tiers of an entity or a service has no name and no description, but
              upstream searched there, so each search was error 500. Now it looks at the note and the
              names of the tiers
import_cents  the import of controls from a table made the two amounts of a cost whole numbers. Now
              they keep their cents. Everything that was refused before is still refused

settings.GUARD_REPAIRS names the ones that are on. As in guard/policy/costs.py, the app also starts
without them: where upstream does not look as it did in 4.5.0, its own answer stays and the log has
one line, guard.repair_left_out.
"""

import functools
import inspect

from guard import upstream
from guard.policy.costs import is_on, left_out

HISTORIES = ("EntityTierChangeViewSet", "SolutionTierChangeViewSet")
UPSTREAM_SEARCH = ["name", "description"]
TIER_NAMES = ["tier__name", "previous_tier__name"]

# The amounts in a cost, and the columns they come from.
AMOUNTS = {"build": "cost_build_fixed", "run": "cost_run_fixed"}


# The search


def _search_fields(view) -> list[str]:
    """The rows stay the ones that this person may see. The name of a tier that is hidden from them
    is not in the answer, so it is not searched either."""
    Tier = upstream.optional("tprm.models", "Tier")
    user = getattr(view.request, "user", None)
    if Tier is None or user is None:
        return ["note"]
    seen = upstream.RoleAssignment.get_viewable_object_ids(user, Tier)
    if Tier.objects.exclude(pk__in=seen).exists():
        return ["note"]
    return ["note", *TIER_NAMES]


def _repair_search() -> None:
    for name in HISTORIES:
        cls = upstream.optional("tprm.views", name)
        found = getattr(cls, "search_fields", None)
        if isinstance(found, property) and found.fget is _search_fields:
            continue
        fields = (
            {field.name for field in cls.model._meta.get_fields()} if cls else set()
        )
        needed = {"note", "tier", "previous_tier"}
        if found != UPSTREAM_SEARCH or "name" in fields or not needed <= fields:
            left_out("tier_search", name=name)
            continue
        cls.search_fields = property(_search_fields)


# The import


def _with_cents(prepare):
    @functools.wraps(prepare)
    def wrapped(consumer, record, context):
        data, error = prepare(consumer, record, context)
        cost = data.get("cost")
        for part, column in AMOUNTS.items():
            amount = record.get(column)
            # Upstream has made a whole number of it, so it is a number and not endless.
            if cost and isinstance(amount, float) and not amount.is_integer():
                cost[part]["fixed_cost"] = round(amount, 2)
        return data, error

    wrapped.guard_repair = True
    return wrapped


def _repair_import() -> None:
    cls = upstream.optional("data_wizard.views", "AppliedControlRecordConsumer")
    prepare = getattr(cls, "prepare_create", None)
    if getattr(prepare, "guard_repair", False):
        return
    if (
        prepare is None
        or list(inspect.signature(prepare).parameters) != ["self", "record", "context"]
        or not {*AMOUNTS, *AMOUNTS.values(), "fixed_cost"}
        <= {text for text in _texts(prepare.__code__)}
    ):
        return left_out("import_cents", name="AppliedControlRecordConsumer")
    cls.prepare_create = _with_cents(prepare)


def _texts(code):
    """Every text that stands in a function, also as a key of a dictionary."""
    for one in code.co_consts:
        if isinstance(one, str):
            yield one
        elif isinstance(one, tuple):
            yield from (text for text in one if isinstance(text, str))


REPAIRS = {"tier_search": _repair_search, "import_cents": _repair_import}


def connect() -> None:
    """Called by GuardConfig.ready(). A second call changes nothing."""
    for name, repair in REPAIRS.items():
        if not is_on(name):
            continue
        try:
            repair()
        except Exception as error:
            left_out(name, error=str(error))
