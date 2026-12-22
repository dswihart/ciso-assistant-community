"""The modules that are on, and the app's own settings that guard decides (AD-5).

`manage.py apply_profile` writes them at each deploy. Nothing of this is set by hand.
A module opens only together with its addresses in guard/policy/doors.py, a test at its door,
its data in the backup and a line in the daily mail.
"""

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
    }
)

# Row of the app's settings table, and the values that guard decides there.
SETTINGS = {
    "general": {
        "enforce_mfa": True,
        "default_can_use_pat": False,
    },
    # Off until the identity provider is proven to ask for a second factor (AD-4).
    "sso": {"is_enabled": False},
}
