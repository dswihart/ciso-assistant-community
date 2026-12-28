"""The search in the history of the tiers, the cents of an import, and a plan without a control."""

import csv
import io

import pytest
from django.contrib.auth.models import Permission
from openpyxl import Workbook, load_workbook
from rest_framework.test import APIClient
from structlog.testing import capture_logs

from core import views
from core.models import (
    AppliedControl,
    ComplianceAssessment,
    Folder,
    Framework,
    Perimeter,
    RiskAssessment,
    RiskMatrix,
)
from data_wizard.views import AppliedControlRecordConsumer
from guard.policy import small_repairs
from iam.models import Role, RoleAssignment, User, UserGroup
from tprm import views as suppliers
from tprm.models import Entity, Solution, Tier
from tprm.tiers import set_entity_tier, set_solution_tier

LOAD = "/api/data-wizard/load-file/"
ENTITIES = "/api/entity-tier-changes/"
SOLUTIONS = "/api/solution-tier-changes/"


@pytest.fixture
def admin(db):
    person = User.objects.create_superuser("small@example.test", is_published=True)
    person.user_groups.add(UserGroup.objects.get(name="BI-UG-ADM"))
    client = APIClient()
    client.force_authenticate(person)
    return client


# The history of the tiers


def domain(name):
    return Folder.objects.create(
        name=name,
        content_type=Folder.ContentType.DOMAIN,
        parent_folder=Folder.get_root_folder(),
    )


@pytest.fixture
def history(db):
    """Two entities and a service, each in its domain, with two changes of the tier."""
    first, second = (
        Tier.objects.create(name=name, key=name, rank=rank, folder=folder)
        for name, rank, folder in (
            ("uppermost", 901, Folder.get_root_folder()),
            ("lowermost", 900, Folder.get_root_folder()),
        )
    )
    here, there = domain("Here"), domain("There")
    for name, folder in (("Acme", here), ("Elsewhere", there)):
        entity = Entity.objects.create(name=name, folder=folder)
        set_entity_tier(entity, first, note=f"{name} was reviewed")
        set_entity_tier(entity, second)
    service = Solution.objects.create(
        name="Mail", provider_entity=Entity.objects.create(name="Host", folder=here)
    )
    set_solution_tier(service, first, note="Mail was reviewed", propagate=False)
    return {"here": here, "there": there, "tier": first}


def found(client, address, words):
    answer = client.get(address, {"search": words})
    assert answer.status_code == 200, answer.content[:300]
    return answer.json()["results"]


@pytest.mark.parametrize("address, note", [(ENTITIES, "acme was"), (SOLUTIONS, "mail")])
def test_the_history_of_the_tiers_can_be_searched(admin, history, address, note):
    assert len(found(admin, address, note)) == 1
    assert found(admin, address, "uppermost")
    assert found(admin, address, "no such word") == []


def test_a_change_is_found_by_the_tier_before_it(admin, history):
    names = [row["note"] for row in found(admin, ENTITIES, "uppermost")]
    assert len(names) == 4  # two times the new tier, two times the one before


def reader(folder, *names):
    role = Role.objects.create(name="Reads", folder=Folder.get_root_folder())
    role.permissions.set(Permission.objects.filter(codename__in=names))
    person = User.objects.create_user("reader@example.test", is_published=True)
    given = RoleAssignment.objects.create(
        user=person, role=role, folder=Folder.get_root_folder(), is_recursive=True
    )
    given.perimeter_folders.add(folder)
    client = APIClient()
    client.force_authenticate(person)
    return client


def test_the_search_shows_nobody_more(history):
    client = reader(
        history["here"], "view_entity", "view_entitytierchange", "view_folder"
    )
    all_rows = {row["id"] for row in client.get(ENTITIES).json()["results"]}
    assert len(all_rows) == 2
    assert {row["id"] for row in found(client, ENTITIES, "reviewed")} <= all_rows
    assert found(client, ENTITIES, "Elsewhere") == []


def test_the_name_of_a_hidden_tier_is_not_searched(history):
    client = reader(
        history["here"], "view_entity", "view_entitytierchange", "view_folder"
    )
    Tier.objects.filter(pk=history["tier"].pk).update(folder=history["there"])
    assert "uppermost" not in client.get(ENTITIES).content.decode()
    assert len(found(client, ENTITIES, "acme")) == 1
    assert found(client, ENTITIES, "uppermost") == []


def test_somebody_without_the_right_finds_nothing(history):
    client = reader(history["here"], "view_folder")
    assert found(client, ENTITIES, "acme") == []


# The cents of an import


def table(**amounts):
    book = Workbook()
    book.active.append(["name", *amounts])
    book.active.append(["Fence", *amounts.values()])
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def prepared(**record):
    consumer = AppliedControlRecordConsumer.__new__(AppliedControlRecordConsumer)
    consumer.folder_id, consumer.folders_map = None, {}
    context, _ = consumer.create_context()
    return consumer.prepare_create({"name": "Fence", **record}, context)


@pytest.mark.django_db
@pytest.mark.parametrize(
    "amount, stored",
    [(1234.56, 1234.56), (0.5, 0.5), (12.0, 12), (12, 12), ("12", 12), (0.105, 0.1)],
)
def test_an_amount_keeps_its_cents(amount, stored):
    data, error = prepared(cost_build_fixed=amount, cost_run_fixed=amount)
    assert error is None
    for part in ("build", "run"):
        assert data["cost"][part] == {
            "fixed_cost": pytest.approx(stored, abs=0.0051),
            "people_days": 0,
        }
        whole = isinstance(stored, int)
        assert isinstance(data["cost"][part]["fixed_cost"], int) == whole


@pytest.mark.django_db
@pytest.mark.parametrize("amount", ["12.50", "a lot", float("nan"), float("inf")])
def test_what_was_refused_stays_refused(amount):
    with pytest.raises((ValueError, OverflowError)):
        prepared(cost_build_fixed=amount)


@pytest.mark.django_db
def test_a_table_without_a_cost_or_without_a_name():
    assert "cost" not in prepared()[0]
    data, error = prepared(name="", cost_build_fixed=1.5)
    assert data == {} and error is not None


def test_a_whole_file_keeps_the_cents(admin):
    # The file itself is what the page sends: the bytes, not a form.
    answer = admin.generic(
        "POST",
        LOAD,
        table(cost_build_fixed=1999.99, cost_run_fixed=10.5),
        content_type="application/octet-stream",
        HTTP_CONTENT_DISPOSITION="attachment; filename=controls.xlsx",
        HTTP_X_MODEL_TYPE="AppliedControl",
        HTTP_X_FOLDER_ID=str(Folder.get_root_folder().pk),
    )
    assert answer.status_code == 200, answer.content[:300]
    cost = AppliedControl.objects.get(name="Fence").cost
    assert cost["build"]["fixed_cost"] == 1999.99
    assert cost["run"]["fixed_cost"] == 10.5


# A plan without a control


@pytest.mark.parametrize("kind", ["csv", "xlsx", "excel"])
def test_a_plan_without_a_control_has_the_column_too(admin, kind):
    root = Folder.get_root_folder()
    if kind == "excel":
        matrix = RiskMatrix.objects.create(name="M", folder=root, json_definition={})
        perimeter = Perimeter.objects.create(name="P", folder=root)
        risk = RiskAssessment.objects.create(
            name="R", risk_matrix=matrix, perimeter=perimeter, folder=root
        )
        address = f"/api/risk-assessments/{risk.pk}/action_plan_excel/"
    else:
        framework = Framework.objects.create(name="F", folder=root)
        audit = ComplianceAssessment.objects.create(
            name="A", framework=framework, folder=root
        )
        address = f"/api/compliance-assessments/{audit.pk}/action_plan_{kind}/"
    answer = admin.get(address)
    assert answer.status_code == 200
    if kind == "csv":
        rows = list(csv.reader(io.StringIO(answer.content.decode("utf-8-sig"))))
    else:
        sheet = load_workbook(io.BytesIO(answer.content)).worksheets[0]
        rows = [[cell.value for cell in row] for row in sheet.iter_rows()]
    assert len(rows) == 1
    names = [name.lower() for name in rows[0]]
    assert names[names.index("cost") + 1] == "currency"
    assert len(names) == (18 if kind != "excel" else 16)


# Each repair can be off, and upstream can change


@pytest.fixture
def as_upstream(monkeypatch):
    for name in small_repairs.HISTORIES:
        monkeypatch.setattr(
            getattr(suppliers, name),
            "search_fields",
            list(small_repairs.UPSTREAM_SEARCH),
        )
    before = AppliedControlRecordConsumer.prepare_create.__wrapped__
    monkeypatch.setattr(AppliedControlRecordConsumer, "prepare_create", before)


def test_without_the_repairs_upstream_answers_as_before(
    admin, history, as_upstream, settings
):
    """Fails when upstream has repaired this. Then guard/policy/small_repairs.py can go."""
    settings.GUARD_REPAIRS = ()
    small_repairs.connect()
    with pytest.raises(Exception, match="Cannot resolve keyword 'name'"):
        admin.get(ENTITIES, {"search": "acme"})
    assert prepared(cost_build_fixed=1.5)[0]["cost"]["build"]["fixed_cost"] == 1


@pytest.mark.parametrize("change", ["other fields", "no view", "other parameters"])
def test_where_upstream_changed_its_own_answer_stays(as_upstream, monkeypatch, change):
    view = suppliers.EntityTierChangeViewSet
    if change == "other fields":
        monkeypatch.setattr(view, "search_fields", ["note"])
    elif change == "no view":
        monkeypatch.delattr(suppliers, "EntityTierChangeViewSet")
    else:
        other = lambda self, record: None  # noqa: E731
        monkeypatch.setattr(AppliedControlRecordConsumer, "prepare_create", other)
    with capture_logs() as log:
        small_repairs.connect()
    assert [line["event"] for line in log] == ["guard.repair_left_out"]
    if change == "other fields":
        assert view.search_fields == ["note"]
    elif change == "other parameters":
        assert AppliedControlRecordConsumer.prepare_create is other


def test_a_second_call_changes_nothing():
    before = AppliedControlRecordConsumer.prepare_create
    with capture_logs() as log:
        small_repairs.connect()
    assert AppliedControlRecordConsumer.prepare_create is before
    assert log == []
    assert views.ComplianceAssessmentViewSet.action_plan_xlsx.guard_repair
