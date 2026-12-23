"""The modules that are on, and the app's own settings that guard decides (AD-5).

`manage.py apply_profile` writes them at each deploy. Nothing of this is set by hand.
A module opens only together with its addresses in guard/policy/doors.py, a test at its door,
its data in the backup and a line in the daily mail.
"""

import os


def _words(name: str) -> tuple[str, ...]:
    """Values with commas between them. Upper and lower case count."""
    return tuple(
        word.strip() for word in os.environ.get(name, "").split(",") if word.strip()
    )


# Single sign-on. Only the exact word `on` switches it on. The settings page then says which
# provider, and has a switch of its own. deploy/guard/sso.md has the steps.
SSO_ON = os.environ.get("GUARD_SSO", "").strip() == "on"
# May a person whom only the provider knows get an account at the first sign-in? The settings page
# has to say so too.
SSO_NEW_ACCOUNTS = (
    SSO_ON and os.environ.get("GUARD_SSO_NEW_ACCOUNTS", "").strip() == "on"
)
# What stands for a second factor in the provider's signed answer. Empty: the provider's word does
# not count, and everybody enters guard's own second factor after single sign-on.
SSO_PROOF = {
    "amr": _words("GUARD_SSO_PROOF_AMR"),
    "acr": _words("GUARD_SSO_PROOF_ACR"),
    "context": _words("GUARD_SSO_PROOF_CONTEXT"),
}

# Every other module is off, also one that a new release brings along.
MODULES_ON = frozenset(
    {
        "compliance",
        "risk_management",
        "risk_acceptances",
        "exceptions",
        "vulnerabilities",
        "follow_up",
        "incidents",
        "tasks",
        "validation_flows",
        "document_management",
        "policy_documents",
        "reports",
        "xrays",
        "notification_center",
        "comments",
        "advanced_analytics",
        "experimental",  # holds the import page
        "privacy",
        "personal_data",
        "purposes",
        "right_requests",
        "data_breaches",
        "dpias",
        "quick_forms",  # dpias needs it
        "tprm",
        "contracts",  # needs tprm: a contract names suppliers, and its menu stands there
        "bia",
    }
    | ({"jit_provisioning"} if SSO_NEW_ACCOUNTS else set())
)

# Row of the app's settings table, and the values that guard decides there.
SETTINGS = {
    "general": {
        "enforce_mfa": True,
        "default_can_use_pat": False,
    },
    # Never forced: that takes the passwords away, and then nobody gets in while the provider is
    # down. With GUARD_SSO=on the settings page decides about `is_enabled`.
    "sso": {"force_sso": False} | ({} if SSO_ON else {"is_enabled": False}),
}
