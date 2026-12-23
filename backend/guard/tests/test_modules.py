"""Suppliers, privacy and impact analysis: the second factor at each address, the shut register,
and no work of another domain that goes with a deleted one."""

import pytest
from django.test import Client
from knox.models import AuthToken

from core.models import AppliedControl, Asset, ReferenceControl, RiskMatrix
from guard import upstream
from guard.policy import doors
from guard.tests.test_records import client, domain, other  # noqa: F401
from iam.models import Folder, Role, RoleAssignment, User
from resilience.models import AssetAssessment, BusinessImpactAnalysis
from tprm.models import Contract, Entity, EntityAssessment, Solution

pytestmark = pytest.mark.django_db

ID = "0b9e5d5c-6e0e-4c39-8f0a-3a4e6f1f2a11"
REGISTER = "/api/entities/generate_dora_roi"
OURS = (
    "tprm.",
    "privacy.",
    "resilience.",
    "core.views.QuickForm",
)


def addresses():
    found = {
        address.replace("/x/", f"/{ID}/")
        for address, view in upstream.routes()
        if upstream.name_of(view).startswith(OURS) and address.endswith("/")
    }
    for part in ("entities", "contracts", "privacy", "resilience", "quick-form"):
        assert any(address.startswith(f"/api/{part}") for address in found), part
    return sorted(found)


def test_nobody_gets_in_without_sign_in_or_second_factor():
    person = User.objects.create_superuser("no-factor@example.test")
    signed_in = {"HTTP_AUTHORIZATION": f"Token {AuthToken.objects.create(person)[1]}"}
    refused = 0
    for address in addresses():
        assert Client().get(address).status_code in (401, 404), address
        answer = Client().get(address, **signed_in)
        assert answer.status_code in (403, 404), address
        if answer.status_code == 403:
            assert answer.json()["code"] == "mfa_enrollment_required", address
            refused += 1
    assert refused > 50


@pytest.mark.parametrize("written", ["", "/", ".json", "//", "/?format=csv"])
def test_the_dora_register_stays_shut(client, written):  # noqa: F811
    answer = client.get(REGISTER + written)
    assert answer.status_code == 404 and answer.json() == {"error": "guard.shut"}
    assert not doors.is_shut("/api/entities/")


@pytest.mark.parametrize("kind", ["assessment", "service"])
def test_a_domain_takes_no_supplier_work_of_another_domain_along(
    client,  # noqa: F811
    domain,  # noqa: F811
    other,  # noqa: F811
    kind,
):
    vendor = Entity.objects.create(name="Vendor", folder=domain)
    if kind == "assessment":
        work = EntityAssessment.objects.create(name="Work", entity=vendor, folder=other)
    else:
        maker = Entity.objects.create(name="Maker", folder=other)
        work = Solution.objects.create(
            name="Work", provider_entity=maker, recipient_entity=vendor
        )
    answer = client.delete(f"/api/folders/{domain.pk}/")
    assert answer.status_code == 400 and "guard.vendor_work" in str(answer.json())
    assert type(work).objects.filter(pk=work.pk).exists()
    assert Entity.objects.filter(pk=vendor.pk).exists()

    work.delete()
    assert client.delete(f"/api/folders/{domain.pk}/").status_code == 204


@pytest.mark.parametrize("user_of_it", ["receiver", "contract", "assessment"])
def test_a_domain_takes_no_service_along_that_another_domain_uses(
    client,  # noqa: F811
    domain,  # noqa: F811
    other,  # noqa: F811
    user_of_it,
):
    vendor = Entity.objects.create(name="Vendor", folder=domain)
    ours = Entity.objects.create(name="Our company", folder=other)
    service = Solution.objects.create(name="Hosting", provider_entity=vendor)
    if user_of_it == "receiver":
        service.recipient_entity = ours
        service.save()
    elif user_of_it == "contract":
        Contract.objects.create(name="C", folder=other).solutions.add(service)
    else:
        work = EntityAssessment.objects.create(name="Work", entity=ours, folder=other)
        work.solutions.add(service)
    # One more that stands inside the domain does not outvote the one outside.
    Contract.objects.create(name="Own", folder=domain).solutions.add(service)

    answer = client.delete(f"/api/folders/{domain.pk}/")
    assert answer.status_code == 400
    assert 'solution "Hosting", which another domain uses' in str(answer.json())
    assert "guard.vendor_work" in str(answer.json())
    assert Solution.objects.filter(pk=service.pk).exists()

    # What the message tells to do helps.
    vendor.folder = other
    vendor.save()
    assert client.delete(f"/api/folders/{domain.pk}/").status_code == 204
    assert Solution.objects.filter(pk=service.pk).exists()


def test_a_batch_delete_says_why_it_was_refused(client, domain, other):  # noqa: F811
    model = ReferenceControl.objects.create(name="Backups", folder=domain)
    AppliedControl.objects.create(name="A", folder=other, reference_control=model)
    free = ReferenceControl.objects.create(name="Free", folder=domain)
    answer = client.post(
        "/api/reference-controls/batch-action/",
        {"action": "delete", "ids": [str(model.pk), str(free.pk)]},
        format="json",
    ).json()
    assert [row["id"] for row in answer["succeeded"]] == [str(free.pk)]
    (failed,) = answer["failed"]
    (text,) = failed["error"]["non_field_errors"]
    assert "Backups" in text and "guard.control_in_use" in text
    assert ReferenceControl.objects.filter(pk=model.pk).exists()


def test_a_domain_goes_with_its_own_suppliers(client, domain, other):  # noqa: F811
    vendor = Entity.objects.create(name="Vendor", folder=domain)
    EntityAssessment.objects.create(name="Work", entity=vendor, folder=domain)
    Solution.objects.create(name="Service", provider_entity=vendor)
    contract = Contract.objects.create(name="C", folder=other, provider_entity=vendor)
    assert client.delete(f"/api/folders/{domain.pk}/").status_code == 204
    contract.refresh_from_db()
    assert contract.provider_entity is None


def test_a_supplier_can_be_deleted_by_hand(client, domain, other):  # noqa: F811
    vendor = Entity.objects.create(name="Vendor", folder=domain)
    EntityAssessment.objects.create(name="Work", entity=vendor, folder=other)
    assert client.delete(f"/api/entities/{vendor.pk}/").status_code == 204
    assert not EntityAssessment.objects.exists()


def risk_matrix():
    level = [{"id": 0, "name": "Low"}]
    return RiskMatrix.objects.create(
        name="M",
        json_definition={
            **dict.fromkeys(("probability", "impact", "risk"), level),
            "grid": [[0]],
        },
    )


def test_a_domain_takes_no_part_of_an_analysis_of_another_domain_along(
    client,  # noqa: F811
    domain,  # noqa: F811
    other,  # noqa: F811
):
    asset = Asset.objects.create(name="Server", folder=domain)
    analysis = BusinessImpactAnalysis.objects.create(
        name="BIA", folder=other, risk_matrix=risk_matrix()
    )
    # Its own domain field can be old, so the rule asks where the analysis stands.
    part = AssetAssessment.objects.create(bia=analysis, asset=asset, folder=domain)
    answer = client.delete(f"/api/folders/{domain.pk}/")
    assert answer.status_code == 400 and "guard.assessed_work" in str(answer.json())
    assert AssetAssessment.objects.filter(pk=part.pk).exists()

    part.delete()
    assert client.delete(f"/api/folders/{domain.pk}/").status_code == 204


def test_a_domain_goes_with_its_own_analysis(client, domain):  # noqa: F811
    asset = Asset.objects.create(name="Server", folder=domain)
    analysis = BusinessImpactAnalysis.objects.create(
        name="BIA", folder=domain, risk_matrix=risk_matrix()
    )
    AssetAssessment.objects.create(bia=analysis, asset=asset, folder=domain)
    assert client.delete(f"/api/folders/{domain.pk}/").status_code == 204
    assert not AssetAssessment.objects.exists()


OVERVIEW = "/api/entity-assessments/metrics/"


def an_assessment_of_hidden_suppliers(domain, other):  # noqa: F811
    vendor = Entity.objects.create(name="Hidden vendor", folder=domain)
    ours = Entity.objects.create(name="Open vendor", folder=other)
    work = EntityAssessment.objects.create(name="Work", entity=vendor, folder=other)
    for name, provider in ("Hidden service", vendor), ("Open service", ours):
        work.solutions.add(Solution.objects.create(name=name, provider_entity=provider))
    EntityAssessment.objects.create(name="Open work", entity=ours, folder=other)


def test_the_supplier_overview_names_nothing_that_a_person_may_not_see(
    client,  # noqa: F811
    domain,  # noqa: F811
    other,  # noqa: F811
):
    an_assessment_of_hidden_suppliers(domain, other)
    person = User.objects.create_user("analyst@example.test")
    rights = RoleAssignment.objects.create(
        user=person,
        role=Role.objects.get(name="BI-RL-ANA"),
        folder=Folder.get_root_folder(),
        is_recursive=True,
    )
    rights.perimeter_folders.add(other)
    client.force_authenticate(person)
    answer = client.get(OVERVIEW)
    assert answer.status_code == 200
    assert "Hidden" not in str(answer.data)
    rows = {row["provider"]: row["solutions"] for row in answer.data}
    assert rows == {"-": "Open service", "Open vendor": "-"}


def test_the_supplier_overview_is_whole_for_an_administrator(client, domain, other):  # noqa: F811
    an_assessment_of_hidden_suppliers(domain, other)
    (row,) = (r for r in client.get(OVERVIEW).data if r["provider"] == "Hidden vendor")
    assert set(row["solutions"].split(",")) == {"Hidden service", "Open service"}
