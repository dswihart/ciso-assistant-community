"""The risk reduction of a study counts only what was treated.

Each scenario is compared with itself: the yearly loss today and after treatment. One without both
amounts changes nothing. The answer says how many scenarios have both.
"""

import functools

from guard import upstream


def _compares_each_scenario(combined_ale):
    @functools.wraps(combined_ale)
    def wrapped(view, request, pk=None):
        response = combined_ale(view, request, pk)
        data = response.data
        amounts = [
            (one["current_ale"], one["residual_ale"]) for one in data["scenarios"]
        ]
        both = [pair for pair in amounts if None not in pair]
        data["scenarios_with_both_ale"] = len(both)

        def text(amount):
            return upstream.format_currency(amount, data["currency"])

        found = data["combined_metrics"]
        found["risk_reduction"] = None
        found["risk_reduction_display"] = "Cannot calculate"
        if both:
            reduction = sum(current - left for current, left in both)
            found["risk_reduction"] = reduction
            found["risk_reduction_display"] = text(reduction)
            if found["residual_ale_combined"] == 0:
                # Zero is an amount too: nothing is left.
                found["residual_ale_combined_display"] = text(0)
        return response

    return wrapped


def connect() -> None:
    """Called by GuardConfig.ready(). A second call changes nothing."""
    upstream.wrap(
        "crq.views",
        "QuantitativeRiskStudyViewSet.combined_ale",
        _compares_each_scenario,
    )
