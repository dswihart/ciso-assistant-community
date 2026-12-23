"""The risk reduction of a study counts only what was treated."""

import pytest
from rest_framework.test import APIClient

from core.models import Folder
from crq.models import (
    QuantitativeRiskHypothesis,
    QuantitativeRiskScenario,
    QuantitativeRiskStudy,
)
from iam.models import User, UserGroup

pytestmark = pytest.mark.django_db


@pytest.fixture
def ask():
    admin = User.objects.create_superuser("crq@tests.com", is_published=True)
    admin.user_groups.add(UserGroup.objects.get(name="BI-UG-ADM"))
    client = APIClient()
    client.force_authenticate(admin)
    study = QuantitativeRiskStudy.objects.create(
        name="Study", folder=Folder.get_root_folder()
    )

    def answer(*losses):
        """One scenario for each pair: the yearly loss today, and after treatment."""
        for number, pair in enumerate(losses):
            scenario = QuantitativeRiskScenario.objects.create(
                name=f"S{number}", quantitative_risk_study=study, folder=study.folder
            )
            for stage, loss in zip(("current", "residual"), pair):
                if loss is not None:
                    QuantitativeRiskHypothesis.objects.create(
                        name=stage,
                        risk_stage=stage,
                        is_selected=stage == "residual",
                        quantitative_risk_scenario=scenario,
                        folder=study.folder,
                        simulation_data={"metrics": {"mean_annual_loss": loss}},
                    )
        address = f"/api/crq/quantitative-risk-studies/{study.pk}/combined-ale/"
        response = client.get(address)
        assert response.status_code == 200, response.content
        return response.json()

    return answer


def test_a_risk_that_is_not_treated_is_not_reduced(ask):
    data = ask((100_000, 20_000), *[(100_000, None)] * 4)
    found = data["combined_metrics"]
    assert found["current_ale_combined"] == 500_000
    assert found["residual_ale_combined"] == 20_000
    assert found["risk_reduction"] == 80_000
    assert "80" in found["risk_reduction_display"]
    assert "480" not in found["risk_reduction_display"]
    assert data["scenarios_with_both_ale"] == 1


def test_all_treated_gives_the_same_amount_as_before(ask):
    data = ask((100_000, 20_000), (50_000, 10_000))
    assert data["combined_metrics"]["risk_reduction"] == 120_000
    assert data["scenarios_with_both_ale"] == 2


def test_an_estimate_without_a_current_amount_is_left_out(ask):
    data = ask((100_000, 20_000), (None, 30_000))
    assert data["combined_metrics"]["risk_reduction"] == 80_000


def test_a_risk_that_is_gone_counts_in_full(ask):
    found = ask((100_000, 0))["combined_metrics"]
    assert found["risk_reduction"] == 100_000
    assert not found["residual_ale_combined_display"].startswith("No ")


@pytest.mark.parametrize("losses", [[(100_000, None)], [(None, 5)], []])
def test_without_a_pair_there_is_no_amount(ask, losses):
    found = ask(*losses)["combined_metrics"]
    assert found["risk_reduction"] is None
    assert found["risk_reduction_display"] == "Cannot calculate"
