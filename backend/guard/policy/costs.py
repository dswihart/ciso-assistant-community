"""Two repairs of the yearly cost of a control. They refuse nothing and show nobody more.

large_costs      upstream writes the cost with at most 12 digits, so ten billion made the page of the
                 control and the action plan of an audit or of a risk assessment error 500
export_currency  the action plan as CSV or Excel gets the column Currency beside Cost

settings.GUARD_REPAIRS names the ones that are on. Not like a rule in guard/upstream.py, the app also
starts without them: where upstream does not look as it did in 4.5.0, its own answer stays and the
log has one line, guard.repair_left_out.
"""

import contextvars
import csv
import functools
import inspect
import io

import structlog
from django.conf import settings
from openpyxl import load_workbook
from openpyxl.utils import get_column_letter
from rest_framework import serializers

from guard import upstream

REPAIRS = ("large_costs", "export_currency")
UPSTREAM_FIELD = {"max_digits": 12, "decimal_places": 2, "read_only": True}
# More than the largest number that a cost can hold.
DIGITS = 320
# The Excel plan of an audit has no heading at all when it has no control. With one it has these.
AUDIT_HEADINGS = (
    "name",
    "description",
    "observation",
    "category",
    "csf_function",
    "priority",
    "status",
    "progress",
    "eta",
    "expiry_date",
    "effort",
    "impact",
    "cost",
    "covered_requirements",
    "tasks",
    "associated_evidences",
    "evidence_attachments",
)

SERIALIZERS = ("AppliedControlReadSerializer", "ActionPlanSerializer")
EXPORTS = (
    ("ComplianceAssessmentViewSet", "action_plan_csv"),
    ("ComplianceAssessmentViewSet", "action_plan_xlsx"),
    ("RiskAssessmentViewSet", "action_plan_excel"),
)

HELPERS = ("get_global_currency", "escape_excel_formula", "sanitize_xlsx_value")

logger = structlog.get_logger(__name__)

# Each cost and its control, in the order of the file that is being written.
_written = contextvars.ContextVar("guard_costs_written", default=None)


def is_on(repair: str) -> bool:
    return repair in getattr(settings, "GUARD_REPAIRS", ())


def left_out(repair: str, **about) -> None:
    logger.warning("guard.repair_left_out", repair=repair, **about)


class YearlyCost(serializers.DecimalField):
    def get_attribute(self, control):
        amount = super().get_attribute(control)
        written = _written.get()
        if written is not None:
            written.append((self.to_representation(amount), control))
        return amount


# The number itself


def _replace_the_field(repairs) -> bool:
    """Every serializer that has upstream's field gets this one. True when all of them did."""
    digits = DIGITS if "large_costs" in repairs else UPSTREAM_FIELD["max_digits"]
    done = True
    for name in SERIALIZERS:
        cls = upstream.optional("core.serializers", name)
        field = getattr(cls, "_declared_fields", {}).get("annual_cost")
        if type(field) is YearlyCost:
            continue
        if (
            type(field) is not serializers.DecimalField
            or getattr(field, "_kwargs", None) != UPSTREAM_FIELD
        ):
            done = False
            for repair in repairs:
                left_out(repair, name=name)
            continue
        ours = YearlyCost(**{**UPSTREAM_FIELD, "max_digits": digits})
        for one in _family(cls):
            # A serializer with a field of its own under this name keeps it.
            if one._declared_fields.get("annual_cost") is field:
                one._declared_fields["annual_cost"] = ours
    return done


def _family(cls):
    yield cls
    for child in cls.__subclasses__():
        yield from _family(child)


def _all_controls_at_once() -> None:
    """The answer with all controls writes the cost with a field that each serializer makes."""
    name = "AppliedControlBulkReadSerializer"
    cls = upstream.optional("core.serializers", name)
    if cls is None:
        return left_out("large_costs", name=name)
    if getattr(cls.__init__, "guard_repair", False):
        return
    before = cls.__init__
    # Making one would ask the database, and that may not be there yet.
    if "_annual_cost_repr" not in before.__code__.co_names:
        return left_out("large_costs", name=name)

    @functools.wraps(before)
    def init(self, *args, **kwargs):
        before(self, *args, **kwargs)
        if self._annual_cost_repr.max_digits == UPSTREAM_FIELD["max_digits"]:
            self._annual_cost_repr.max_digits = DIGITS

    init.guard_repair = True
    cls.__init__ = init


# The files


def _currencies(written) -> list[str]:
    """One for each cost, and an empty text where there is none."""
    usual, escape, clean = (upstream.optional("core.utils", name) for name in HELPERS)

    def currency_of(control):
        # An old control can have a text as its cost.
        cost = control.cost if isinstance(control.cost, dict) else {}
        # Anybody who writes a control writes this text too, so it gets upstream's protection.
        return clean(escape(cost.get("currency") or usual()))

    return [currency_of(control) if float(text) else "" for text, control in written]


def _with_currency(export):
    @functools.wraps(export)
    def wrapped(view, request, pk):
        written = []
        token = _written.set(written)
        try:
            response = export(view, request, pk)
        finally:
            _written.reset(token)
        if response.status_code != 200:
            return response
        add = _to_csv if response["Content-Type"].startswith("text/csv") else _to_excel
        try:
            costs = [text for text, _ in written]
            response.content = add(response.content, costs, _currencies(written))
        except Exception as error:
            # The file of upstream is whole. Without the currency it is still of use.
            left_out("export_currency", name=export.__name__, error=str(error))
        return response

    wrapped.guard_repair = True
    return wrapped


def _place(header, column, costs) -> int:
    """Where the column Cost is. Each cost in the file has to be the one that was written there."""
    places = [i for i, name in enumerate(header) if str(name).lower() == "cost"]
    if len(places) != 1:
        raise ValueError("the file has no single column for the cost")
    if [str(cost) for cost in column(places[0])] != costs:
        raise ValueError("the costs in the file are not in the expected order")
    return places[0]


def _heading(cost: str) -> str:
    return "Currency" if cost[0].isupper() else "currency"


def _to_csv(content: bytes, costs, currencies) -> bytes:
    header, *rows = csv.reader(io.StringIO(content.decode("utf-8-sig"), newline=""))
    place = _place(header, lambda at: [row[at] for row in rows], costs)
    out = io.StringIO(newline="")
    writer = csv.writer(out)
    header.insert(place + 1, _heading(header[place]))
    writer.writerow(header)
    for row, currency in zip(rows, currencies, strict=True):
        row.insert(place + 1, currency)
        writer.writerow(row)
    return (
        b"\xef\xbb\xbf" * content.startswith(b"\xef\xbb\xbf") + out.getvalue().encode()
    )


def _to_excel(content: bytes, costs, currencies) -> bytes:
    book = load_workbook(io.BytesIO(content))
    sheet = book.worksheets[0]
    header = [cell.value for cell in sheet[1]]
    if not costs and header == [None]:
        header = list(AUDIT_HEADINGS)
        for i, name in enumerate(header, start=1):
            sheet.cell(row=1, column=i, value=name)
            sheet.column_dimensions[get_column_letter(i)].width = 20
    place = _place(
        header,
        lambda at: [row[at].value for row in sheet.iter_rows(min_row=2)],
        costs,
    )
    new = place + 2  # openpyxl counts from 1
    widths = [
        sheet.column_dimensions[get_column_letter(i)].width
        for i in range(new, len(header) + 1)
    ]
    sheet.insert_cols(new)
    for i, width in enumerate([12, *widths], start=new):
        sheet.column_dimensions[get_column_letter(i)].width = width
    for i, text in enumerate([_heading(header[place]), *currencies], start=1):
        sheet.cell(row=i, column=new, value=text or None)
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def _repair_exports() -> None:
    gone = [name for name in HELPERS if upstream.optional("core.utils", name) is None]
    if gone:
        return left_out("export_currency", name=", ".join(gone))
    for owner, name in EXPORTS:
        cls = upstream.optional("core.views", owner)
        export = getattr(cls, name, None)
        if getattr(export, "guard_repair", False):
            continue
        if export is None or list(inspect.signature(export).parameters) != [
            "self",
            "request",
            "pk",
        ]:
            left_out("export_currency", name=f"{owner}.{name}")
            continue
        setattr(cls, name, _with_currency(export))


def connect() -> None:
    """Called by GuardConfig.ready(). A second call changes nothing."""
    repairs = [repair for repair in REPAIRS if is_on(repair)]
    if not repairs:
        return
    try:
        whole = _replace_the_field(repairs)
        if "large_costs" in repairs:
            _all_controls_at_once()
        if "export_currency" in repairs and whole:
            _repair_exports()
    except Exception as error:
        left_out(", ".join(repairs), error=str(error))
