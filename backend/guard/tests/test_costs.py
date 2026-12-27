"""The yearly cost of a control: any amount can be read, and a file says its currency."""

import csv
import io

import pytest
from openpyxl import load_workbook
from rest_framework import serializers
from rest_framework.test import APIClient
from structlog.testing import capture_logs

from core import serializers as theirs
from core import utils, views
from core.models import (
    AppliedControl,
    ComplianceAssessment,
    Folder,
    Framework,
    Perimeter,
    RequirementAssessment,
    RequirementNode,
    RiskAssessment,
    RiskMatrix,
    RiskScenario,
)
from crq.serializers import QuantitativeRiskStudyActionPlanSerializer
from guard.policy import costs
from iam.models import User, UserGroup

LARGE = 12_000_000_000


@pytest.fixture
def plan(db):
    """An audit and a risk assessment with the same four controls."""
    root = Folder.get_root_folder()
    framework = Framework.objects.create(name="F", folder=root)
    audit = ComplianceAssessment.objects.create(
        name="A", framework=framework, folder=root
    )
    node = RequirementNode.objects.create(
        framework=framework, folder=root, assessable=True, urn="urn:x:req:1"
    )
    requirement = RequirementAssessment.objects.create(
        compliance_assessment=audit, requirement=node, folder=root
    )
    matrix = RiskMatrix.objects.create(
        name="M",
        folder=root,
        json_definition={
            "probability": [{"name": "Low"}],
            "impact": [{"name": "Low"}],
            "risk": [{"name": "Low", "hexcolor": "#fff"}],
            "grid": [[0]],
        },
    )
    perimeter = Perimeter.objects.create(name="P", folder=root)
    risk = RiskAssessment.objects.create(
        name="R", risk_matrix=matrix, perimeter=perimeter, folder=root
    )
    scenario = RiskScenario.objects.create(name="S", risk_assessment=risk)

    def control(name, amount, currency=None):
        cost = {"run": {"fixed_cost": amount, "people_days": 0}}
        if currency:
            cost["currency"] = currency
        made = AppliedControl.objects.create(name=name, folder=root, cost=cost)
        requirement.applied_controls.add(made)
        scenario.applied_controls.add(made)
        return made

    control("dollars, and\na second line", 2500.5, "$")
    control("no currency", 10)
    control("no cost", 0, "£")
    control("formula", 7, "=1+1")
    return {"audit": audit, "risk": risk, "control": control}


@pytest.fixture
def ask(plan):
    admin = User.objects.create_superuser("costs@tests.com", is_published=True)
    admin.user_groups.add(UserGroup.objects.get(name="BI-UG-ADM"))
    client = APIClient()
    client.force_authenticate(admin)

    def answer(address, status=200):
        response = client.get(address)
        assert response.status_code == status, response.content[:300]
        return response

    return answer


def addresses(plan):
    audit, risk = plan["audit"].pk, plan["risk"].pk
    return {
        "csv": f"/api/compliance-assessments/{audit}/action_plan_csv/",
        "xlsx": f"/api/compliance-assessments/{audit}/action_plan_xlsx/",
        "excel": f"/api/risk-assessments/{risk}/action_plan_excel/",
    }


def rows_of(response):
    if response["Content-Type"].startswith("text/csv"):
        assert response.content.startswith(b"\xef\xbb\xbf")
        text = response.content.decode("utf-8-sig")
        return list(csv.reader(io.StringIO(text, newline="")))
    sheet = load_workbook(io.BytesIO(response.content)).worksheets[0]
    return [[cell.value or "" for cell in row] for row in sheet.iter_rows()]


WANTED = {
    "dollars, and\na second line": ("2500.50", "$"),
    "no currency": ("10.00", "€"),
    "no cost": ("0.00", ""),
    "formula": ("7.00", "'=1+1"),
}


@pytest.mark.parametrize("kind", ["csv", "xlsx", "excel"])
def test_a_file_says_the_currency_beside_the_cost(plan, ask, kind):
    response = ask(addresses(plan)[kind])
    header, *rows = rows_of(response)
    names = [name.lower() for name in header]
    at = names.index("cost")
    assert names[at + 1] == "currency"
    assert {row[0]: tuple(row[at : at + 2]) for row in rows} == WANTED
    assert "attachment" in response["Content-Disposition"]


@pytest.mark.parametrize("kind", ["csv", "xlsx", "excel"])
def test_nothing_else_in_the_file_is_different(plan, ask, kind, monkeypatch):
    address = addresses(plan)[kind]
    ours = rows_of(ask(address))
    owner, name = {
        "csv": costs.EXPORTS[0],
        "xlsx": costs.EXPORTS[1],
        "excel": costs.EXPORTS[2],
    }[kind]
    cls = getattr(views, owner)
    monkeypatch.setattr(cls, name, getattr(cls, name).__wrapped__)
    plain = rows_of(ask(address))
    at = [cell.lower() for cell in ours[0]].index("currency")
    assert [row[:at] + row[at + 1 :] for row in ours] == plain


def test_the_columns_of_the_excel_file_keep_their_width(plan, ask):
    book = load_workbook(io.BytesIO(ask(addresses(plan)["xlsx"]).content))
    sheet = book.worksheets[0]
    widths = {
        cell.value: sheet.column_dimensions[cell.column_letter].width
        for cell in sheet[1]
    }
    assert (widths["cost"], widths["currency"]) == (20, 12)
    assert (widths["covered_requirements"], widths["tasks"]) == (40, 40)


def test_a_file_that_looks_different_stays_as_it_is(plan, ask, monkeypatch):
    def refuse(*args):
        raise ValueError("no")

    monkeypatch.setattr(costs, "_place", refuse)
    with capture_logs() as log:
        header, *rows = rows_of(ask(addresses(plan)["csv"]))
    assert "Currency" not in header and len(rows) == 4
    assert [line["event"] for line in log if "repair" in line["event"]] == [
        "guard.repair_left_out"
    ]


def test_a_file_that_is_refused_stays_refused(plan):
    stranger = User.objects.create_user("nobody@tests.com", is_published=True)
    client = APIClient()
    client.force_authenticate(stranger)
    for address in addresses(plan).values():
        assert client.get(address).status_code == 403


def test_a_cost_of_ten_billion_and_more_can_be_read(plan, ask):
    large = plan["control"]("large", LARGE, "$")
    plan["control"]("huge", 1.5e300, "$")
    text = f"{LARGE}.00"
    assert ask(f"/api/applied-controls/{large.pk}/").json()["annual_cost"] == text
    for address in (
        f"/api/compliance-assessments/{plan['audit'].pk}/action-plan/",
        f"/api/risk-assessments/{plan['risk'].pk}/action-plan/",
        "/api/applied-controls/full/",
    ):
        found = {row["name"]: row for row in ask(address).json()["results"]}
        assert found["large"]["annual_cost"] == text, address
        assert float(found["huge"]["annual_cost"]) == 1.5e300, address
        assert found["no currency"]["annual_cost"] == "10.00", address
    for address in addresses(plan).values():
        assert text in {cell for row in rows_of(ask(address)) for cell in row}


@pytest.mark.django_db
def test_every_serializer_of_a_plan_has_the_repair():
    for cls in (
        theirs.AppliedControlReadSerializer,
        theirs.ActionPlanSerializer,
        theirs.ComplianceAssessmentActionPlanSerializer,
        theirs.RiskAssessmentActionPlanSerializer,
        QuantitativeRiskStudyActionPlanSerializer,
    ):
        field = cls().fields["annual_cost"]
        assert type(field) is costs.YearlyCost, cls
        assert field.max_digits == costs.DIGITS
        assert field.read_only and field.decimal_places == 2
    bulk = theirs.AppliedControlBulkReadSerializer()
    assert bulk._annual_cost_repr.max_digits == costs.DIGITS


@pytest.fixture
def as_upstream(monkeypatch):
    """The parts of upstream that connect() changes, as they were before."""
    for cls in (theirs.AppliedControlReadSerializer, theirs.ActionPlanSerializer):
        field = serializers.DecimalField(**costs.UPSTREAM_FIELD)
        for one in costs._family(cls):
            if type(one._declared_fields["annual_cost"]) is costs.YearlyCost:
                monkeypatch.setitem(one._declared_fields, "annual_cost", field)
    bulk = theirs.AppliedControlBulkReadSerializer
    monkeypatch.setattr(bulk, "__init__", bulk.__init__.__wrapped__)
    for owner, name in costs.EXPORTS:
        cls = getattr(views, owner)
        monkeypatch.setattr(cls, name, getattr(cls, name).__wrapped__)


def test_without_the_repairs_upstream_answers_as_before(
    plan, ask, as_upstream, settings
):
    """Fails when upstream has repaired this. Then guard/policy/costs.py can go."""
    settings.GUARD_REPAIRS = ()
    costs.connect()
    assert "Currency" not in rows_of(ask(addresses(plan)["csv"]))[0]
    plan["control"]("large", LARGE, "$")
    with pytest.raises(Exception, match="InvalidOperation|quantize"):
        ask(addresses(plan)["csv"])


@pytest.mark.parametrize("repair", costs.REPAIRS)
def test_each_repair_works_alone(plan, ask, as_upstream, settings, repair):
    settings.GUARD_REPAIRS = (repair,)
    costs.connect()
    header = rows_of(ask(addresses(plan)["csv"]))[0]
    assert ("Currency" in header) == (repair == "export_currency")
    digits = theirs.ActionPlanSerializer().fields["annual_cost"].max_digits
    assert digits == (costs.DIGITS if repair == "large_costs" else 12)


@pytest.mark.parametrize(
    "change",
    ["other digits", "no field", "no helper", "other parameters", "no export", "crash"],
)
def test_where_upstream_changed_its_own_answer_stays(as_upstream, monkeypatch, change):
    fields = theirs.ActionPlanSerializer._declared_fields
    owner = views.ComplianceAssessmentViewSet
    before = owner.action_plan_csv
    if change == "other digits":
        field = serializers.DecimalField(max_digits=30, decimal_places=2)
        monkeypatch.setitem(fields, "annual_cost", field)
    elif change == "no field":
        monkeypatch.delitem(fields, "annual_cost")
    elif change == "no helper":
        monkeypatch.delattr(utils, "get_global_currency")
    elif change == "other parameters":
        before = lambda self, request, pk, kind: None  # noqa: E731
        monkeypatch.setattr(owner, "action_plan_csv", before)
    elif change == "no export":
        monkeypatch.delattr(owner, "action_plan_csv")
        before = None
    else:
        monkeypatch.setattr(costs, "_replace_the_field", lambda repairs: 1 / 0)
    with capture_logs() as log:
        costs.connect()
    assert getattr(owner, "action_plan_csv", None) is before
    assert {line["event"] for line in log} == {"guard.repair_left_out"}
    if change == "other digits":
        assert fields["annual_cost"] is field


def test_a_second_call_changes_nothing():
    export = views.ComplianceAssessmentViewSet.action_plan_csv
    init = theirs.AppliedControlBulkReadSerializer.__init__
    field = theirs.ActionPlanSerializer._declared_fields["annual_cost"]
    with capture_logs() as log:
        costs.connect()
    assert views.ComplianceAssessmentViewSet.action_plan_csv is export
    assert theirs.AppliedControlBulkReadSerializer.__init__ is init
    assert theirs.ActionPlanSerializer._declared_fields["annual_cost"] is field
    assert log == []
