"""The one place that knows upstream's names (AD-3).

`upstream.User` loads iam.models.User at the moment it is used, so this module can be imported
before Django is ready. Only a name in NAMES can be used or get a rule around it, and the start
check compares every entry with the upstream that is installed. When one is gone or changed, or
when a rule is not in place, the app does not start.
"""

import functools
import inspect
import pkgutil
import sys
from importlib import import_module
from typing import NamedTuple

from django.urls import get_resolver
from django.utils.regex_helper import normalize

import guard


class Name(NamedTuple):
    module: str
    name: str  # can go deeper: "User.get_admin_users"
    takes: tuple[str, ...] | None = None  # parameter names, for a function
    has: tuple[str, ...] = ()  # attributes and fields that guard uses
    wrapped: int = 0  # how many rules of guard stand around this function. True is one


NAMES = (
    Name("iam.models", "User", has=("objects", "is_active", "get_admin_users")),
    Name(
        "iam.models",
        "Folder",
        has=(
            "get_sub_folders",
            "content_type",
            "ContentType",
            "IAMNotImplementedError",
        ),
    ),
    # How upstream finds out who is there: guard/policy/who.py and guard/mfa.py.
    Name("iam.authentication", "KnoxTokenAuthentication", has=("authenticate",)),
    Name(
        "iam.authentication", "OIDCServiceAccountAuthentication", has=("authenticate",)
    ),
    Name(
        "iam.authentication",
        "FederatedServiceAccountAuthentication",
        has=("authenticate",),
    ),
    Name("iam.adapter", "MFAAdapter", has=("encrypt", "decrypt", "is_mfa_enabled")),
    # Single sign-on: guard/sso.py, guard/policy/provider.py and guard/policy/identity.py.
    Name(
        "iam.adapter",
        "SocialAccountAdapter",
        has=("list_apps", "get_app", "pre_social_login", "_require_verified_email"),
    ),
    Name("iam.sso.models", "SSOSettings", has=("DoesNotExist",)),
    Name(
        "iam.sso.models",
        "SSOSettings.get_provider",
        takes=("self", "request"),
        wrapped=True,
    ),
    Name(
        "iam.sso.errors",
        "AuthError",
        has=(
            "FAILED_SSO",
            "FAILED_TO_CONTACT_PROVIDER",
            "EMAIL_NOT_VERIFIED",
            "EMAIL_VERIFICATION_CLAIM_MISSING",
            "USER_DOES_NOT_EXIST",
        ),
    ),
    Name("iam.sso.views", "RedirectToProviderView", has=("post",)),
    Name("iam.sso.oidc.views", "callback", takes=("request", "provider_id")),
    Name(
        "iam.sso.oidc.views",
        "NonceValidatingOpenIDConnectAdapter",
        has=("complete_login", "_decode_id_token"),
    ),
    Name("iam.sso.saml.views", "FinishACSView", has=("dispatch", "get_provider")),
    Name("iam.sso.saml.views", "NAMEID_EMAIL_ADDRESS"),
    Name("iam.sso.saml.defaults", "DEFAULT_SAML_SETTINGS"),
    # Each of these asks the provider something. guard writes one line when nobody answers.
    Name(
        "iam.sso.oidc.views",
        "oidc_redirect",
        takes=("request", "provider", "process", "next_url", "state_kwargs"),
        wrapped=True,
    ),
    Name(
        "iam.sso.saml.views",
        "saml_redirect",
        takes=("request", "provider", "process", "next_url", "state_kwargs"),
        wrapped=True,
    ),
    Name(
        "iam.sso.slo",
        "_build_oidc_logout_url",
        takes=("request", "provider", "slo_state"),
        wrapped=True,
    ),
    Name(
        "iam.sso.slo",
        "_build_saml_logout_url",
        takes=("request", "provider", "slo_state"),
        wrapped=True,
    ),
    Name("global_settings.utils", "ff_is_enabled"),
    Name("iam.mcp_access", "revoke_app_tokens", takes=("user_ids", "client_ids")),
    Name("global_settings.views", "get_sso_info"),  # guard/api.py answers in its place
    Name("global_settings.models", "GlobalSettings", has=("objects", "name", "value")),
    Name(
        "global_settings.serializers", "FeatureFlagsSerializer", has=("FLAG_REQUIRES",)
    ),
    Name("global_settings.utils", "get_supported_feature_flags", takes=()),
    Name("global_settings.utils", "clear_feature_flags_cache", takes=()),
    # Records that a change of the catalogue may not take along: guard/policy/records.py.
    Name(
        "automation.models",
        "PostureResult",
        has=("Result", "objects", "message", "requirement", "run"),
    ),
    Name(
        "core.models",
        "Answer",
        has=(
            "answered_q",
            "requirement_assessment",
            "response",
            "question",
            "selected_choices",
        ),
    ),
    Name("core.models", "AppliedControl", has=("folder", "reference_control")),
    Name("core.models", "Framework", has=("library",)),
    Name("core.models", "LoadedLibrary"),
    Name(
        "core.models",
        "LoadedLibrary.update",
        takes=("self", "strategy"),
        wrapped=2,  # also guard/services/library_update.py
    ),
    Name(
        "core.models",
        "Question",
        has=("Type", "type", "text", "requirement_node", "page", "given_answers"),
    ),
    Name(
        "core.models",
        "QuestionChoice",
        has=("value", "urn", "question", "choice_answers"),
    ),
    Name("core.models", "QuickForm"),
    Name("core.models", "QuickFormPage"),
    Name("core.models", "ReferenceControl", has=("appliedcontrol_set",)),
    Name(
        "core.models",
        "RequirementAssessment",
        has=(
            "Status",
            "Result",
            "compliance_assessment",
            "requirement",
            "is_scored",
            "answers",
            "ReviewState",
            "review_state",
            "is_score_overridden",
        ),
    ),
    Name(
        "core.models",
        "RequirementAssessment.recompute_assessment",
        takes=("self",),
        wrapped=True,
    ),
    Name(
        "core.models",
        "RequirementNode",
        has=("display_short", "framework", "findings", "assessable"),
    ),
    Name("core.models", "StoredLibrary.load", takes=("self",), wrapped=2),
    Name("resilience.models", "AssetAssessment", has=("bia", "asset")),
    Name("tprm.models", "EntityAssessment", has=("entity", "folder")),
    Name(
        "tprm.models",
        "Solution",
        has=("provider_entity", "recipient_entity", "contracts", "entity_assessments"),
    ),
    Name(
        "core.views",
        "BaseModelViewSet.perform_destroy",
        takes=("self", "instance"),
        wrapped=True,
    ),
    Name(
        "chat.importer",
        "run_import",
        takes=(
            "request",
            "doc",
            "mapping",
            "target_key",
            "folder_id",
            "dry_run",
            "target_id",
            "matrix_id",
        ),
        wrapped=True,
    ),
    # What a validation contains: guard/policy/locks.py and guard/policy/records.py.
    Name("core.models", "ValidationFlow.containing", takes=("obj",)),
    Name("core.models", "ValidationFlowItem", has=("content_type", "object_id")),
    # Locked records, and ratings that a sync keeps: guard/policy/locks.py.
    Name(
        "core.models",
        "RiskAssessment",
        has=("is_locked", "risk_matrix", "risk_tolerance"),
    ),
    Name(
        "core.models",
        "ComplianceAssessment",
        has=(
            "is_locked",
            "requirement_assessments",
            "framework",
            "selected_implementation_groups",
            "min_score",
            "max_score",
            "scores_definition",
            "score_scale_preset",
        ),
    ),
    Name(
        "core.models",
        "ComplianceAssessment.sync_to_applied_controls",
        takes=("self", "dry_run"),
        wrapped=True,
    ),
    Name(
        "core.models",
        "RiskScenario",
        has=(
            "risk_assessment",
            "treatment",
            "current_proba",
            "current_impact",
            "residual_proba",
            "residual_impact",
            "inherent_proba",
            "inherent_impact",
            "inherent_level",
            "current_level",
            "residual_level",
        ),
    ),
    Name(
        "core.models",
        "RiskScenario.sync_to_applied_controls",
        takes=("self", "reset_residual", "dry_run"),
        wrapped=True,
    ),
    Name(
        "ebios_rm.helpers",
        "_set_risk_level",
        takes=("risk_scenario", "impact", "likelihood"),
        wrapped=True,
    ),
    Name(
        "core.models",
        "RequirementAssignment",
        has=("objects", "status", "compliance_assessment", "requirement_assessments"),
    ),
    Name(
        "core.models",
        "RequirementAssessment.create_applied_controls_from_suggestions",
        takes=("self", "dry_run", "selected_reference_control_ids"),
        wrapped=True,
    ),
    Name("core.models", "AnswerAttachment", has=("answer",)),
    Name("core.models", "ValidationFlow", has=("Status", "status")),
    Name(
        "core.models", "RiskAcceptance.set_state", takes=("self", "state"), wrapped=True
    ),
    Name(
        "tprm.views",
        "EntityAssessmentViewSet.perform_destroy",
        takes=("self", "instance"),
        wrapped=True,
    ),
    # A save is compared with what is stored: guard/policy/saves.py.
    Name("core.models", "Evidence"),
    Name("core.models", "EvidenceRevision"),
    Name("core.models", "RiskAcceptance"),
    Name("core.models", "SecurityException"),
    Name(
        "core.serializers",
        "BaseModelSerializer.update",
        takes=("self", "instance", "validated_data"),
        wrapped=True,
    ),
    Name(
        "core.views",
        "BaseModelViewSet",
        has=(
            "get_queryset",
            "get_serializer_class",
            "get_serializer_context",
            "_get_fieldsrelated_map",
            "_get_accessible_ids_map",
            "_filter_related_fields",
        ),
    ),
    Name(
        "core.views",
        "BaseModelViewSet.initial",
        takes=("self", "request", "args", "kwargs"),
        wrapped=True,
    ),
    Name("auditlog.models", "LogEntry", has=("objects", "changes_dict")),
    Name("auditlog.models", "LogEntry.objects.get_for_object", takes=("instance",)),
    # Recurring tasks that go on by themselves: guard/policy/recurring.py.
    Name(
        "core.models",
        "TaskNode",
        has=("objects", "task_template", "scheduled_date", "due_date", "folder"),
    ),
    Name(
        "core.models",
        "TaskTemplate",
        has=(
            "objects",
            "is_recurrent",
            "enabled",
            "schedule",
            "task_date",
            "folder",
        ),
    ),
    Name(
        "core.utils",
        "_generate_occurrences",
        takes=("template", "start_date", "end_date"),
        wrapped=True,
    ),
    Name("core.views", "TaskTemplateViewSet", has=("_sync_end_date",)),
    # The names in the overview of supplier assessments: guard/policy/names.py.
    Name("iam.models", "RoleAssignment", has=("get_viewable_object_ids",)),
    Name("tprm.models", "Entity", has=("objects",)),
    Name(
        "tprm.views",
        "EntityAssessmentViewSet.metrics",
        takes=("self", "request"),
        wrapped=True,
    ),
    # What a study says about its risk reduction: guard/policy/risk_reduction.py.
    Name("core.utils", "format_currency"),
    Name(
        "crq.views",
        "QuantitativeRiskStudyViewSet.combined_ale",
        takes=("self", "request", "pk"),
        wrapped=True,
    ),
    # Work in several steps, all of it or nothing: guard/services.
    Name("huey.contrib.djhuey", "HUEY", has=("enqueue",)),
    Name("huey.contrib.djhuey", "HUEY.enqueue", takes=("task",), wrapped=True),
    Name(
        "core.mailer",
        "send",
        takes=(
            "subject",
            "body",
            "recipient",
            "html_body",
            "from_email",
            "connection",
            "mailers",
        ),
        wrapped=True,
    ),
    Name(
        "data_wizard.views",
        "LoadFileView.post",
        takes=("self", "request", "args", "kwargs"),
        wrapped=True,
    ),
    Name(
        "data_wizard.mapping",
        "MappedImportView.post",
        takes=("self", "request"),
        wrapped=True,
    ),
    *(
        Name(module, name, takes=("self", "request", "pk"), wrapped=True)
        for module, name in (
            ("core.views", "RiskAssessmentViewSet.duplicate"),
            ("core.views", "RiskAssessmentViewSet.convert_to_quantitative"),
            ("core.views", "RiskAssessmentViewSet.sync_from_ebios_rm"),
            ("core.views", "AppliedControlViewSet.duplicate"),
            ("core.views", "OrganisationObjectiveViewSet.duplicate"),
            ("ebios_rm.views", "EbiosRMStudyViewSet.duplicate"),
            ("portals.views", "PortalViewSet.duplicate"),
            ("library.views", "LoadedLibraryViewSet._update"),
        )
    ),
    Name(
        "core.views",
        "BaseModelViewSet.batch_action",
        takes=("self", "request"),
        wrapped=True,
    ),
    Name(
        "core.utils",
        "bulk_update_with_log",
        takes=("model", "rows", "fields", "batch_size"),
    ),
    # What an update of a library or of a risk matrix changes: guard/services/library_update.py.
    *(
        Name("core.models", f"LibraryUpdater.{name}", takes=("self",), wrapped=True)
        for name in (
            "update_frameworks",
            "update_risk_matrices",
            "update_requirement_mapping_sets",
        )
    ),
    Name(
        "automation.models",
        "PostureAssessment",
        has=("framework", "is_locked", "selected_implementation_groups"),
    ),
    Name("core.models", "RiskMatrix", has=("json_definition",)),
    Name("core.models", "risk_scoring", takes=("probability", "impact", "risk_matrix")),
    Name("ebios_rm.models", "FearedEvent", has=("ebios_rm_study", "gravity")),
    Name(
        "ebios_rm.models", "StrategicScenario", has=("ebios_rm_study", "gravity_forced")
    ),
    Name(
        "ebios_rm.models",
        "OperationalScenario",
        has=("ebios_rm_study", "likelihood", "likelihood_forced"),
    ),
    Name(
        "ebios_rm.models",
        "OperatingMode",
        has=("operational_scenario", "likelihood", "computed_likelihood"),
    ),
    Name(
        "ebios_rm.models",
        "KillChain",
        has=("operating_mode", "success_probability", "technical_difficulty"),
    ),
    Name(
        "resilience.models",
        "EscalationThreshold",
        has=("asset_assessment", "quali_impact"),
    ),
)

# The next three lists name views: a package or module, a view in it, or `Class:action`.

# May only answer at an address that guard/policy/doors.py shuts.
SHUT_VIEWS = (
    "serdes",
    "core.views.FolderViewSet:export",
    "core.views.ComplianceAssessmentViewSet:export",
    "privacy.views.ProcessingViewSet:export_record_xlsx",
    "chat",
    "automation.workflows",
    "core.views.QuickFormResponseViewSet:run_action",
    "webhooks",
    "portals.views.PublicPrimaryPortalView",
    "portals.views.PublicPortalView",
    "portals.views.PublicDocumentServeView",
    "portals.views.PublicFrameworkSnapshotView",
    "portals.views.PublicFrameworkSnapshotExportView",
    "iam.oauth_views",
    "allauth.idp",
    "core.views.EvidenceTokenUploadView",
    "integrations",
    "iam.scim",
    "drf_spectacular",
    # Single sign-on. guard/policy/doors.py opens a part of it when .env switches it on.
    "guard.sso",
    "iam.sso.views.RedirectToProviderView",
    "iam.sso.oidc",
    "iam.sso.saml",
    "allauth.socialaccount.providers",
    "allauth.headless.socialaccount",
    "tprm.views.EntityViewSet:generate_dora_roi",
)

# May only answer at an address that guard/policy/doors.py marks as an import.
IMPORT_VIEWS = (
    "data_wizard.views.LoadFileView",
    "data_wizard.mapping.MappedImportView",
    "chat.views.ChatSessionViewSet:apply_import",
    "chat.views.ChatSessionViewSet:send_message",
)

# Do not ask guard who is there, and stay open: they sign somebody in or out, or hold no data.
OWN_SIGN_IN = (
    "allauth.headless",  # sign-in and enrolment
    "iam.views.headless_account_not_served",
    "iam.views.headless_password_reset_not_served",
    "knox.views",  # sign-out
    # Single sign-on, off in guard/profile.py. guard's own views stand in front of upstream's.
    "allauth.socialaccount.providers",
    "iam.sso",
    "guard.sso",
    "django.views.i18n",  # choice of language
)


def __getattr__(name: str):
    for entry in NAMES:
        if entry.name == name:
            return _load(entry)
    raise AttributeError(f"guard/upstream.py does not list {name}")


def _load(entry: Name):
    owner, name = owner_of(entry)
    return getattr(owner, name)


def optional(module: str, name: str):
    """A part of upstream that guard only repairs. None when it is gone: the app starts all the
    same, and the repair is left out. A rule never asks here, its names stand in NAMES."""
    try:
        return getattr(import_module(module), name, None)
    except ImportError:
        return None


def owner_of(entry: Name):
    """The module or class that holds the name, and the last part of the name."""
    owner = import_module(entry.module)
    *path, name = entry.name.split(".")
    for part in path:
        owner = getattr(owner, part)
    return owner, name


def wrap(module: str, name: str, wrapper) -> None:
    """Put a rule around an upstream function. A second call with the same rule changes nothing.
    A different rule goes around the first one, so it is asked first."""
    entry = next((e for e in NAMES if e[:2] == (module, name) and e.wrapped), None)
    if entry is None:
        raise LookupError(f"guard/upstream.py lists no rule for {module}.{name}")
    owner, last = owner_of(entry)
    found = getattr(owner, last)
    if _code_of(wrapper) not in _rules_around(found):
        rule = wrapper(found)
        rule.guard_rule = _code_of(wrapper)
        setattr(owner, last, rule)
        # A module that took the function by its name before that gets the rule as well.
        for module in list(_modules_without_the_rule(rule)):
            for key, value in list(vars(sys.modules[module]).items()):
                if value is found:
                    setattr(sys.modules[module], key, rule)


def _code_of(wrapper):
    """What makes two rules the same: connect() can make a new function of the same code."""
    wrapper = getattr(wrapper, "func", wrapper)  # of a functools.partial
    return getattr(wrapper, "__code__", wrapper)


def _rules_around(found) -> set:
    """One rule can be made of several functions, and functools.wraps() copies the mark of the rule
    below. So this counts the marks and not the functions."""
    rules = set()
    while _has_a_rule(found):
        rules.add(getattr(found, "guard_rule", None))
        found = found.__wrapped__
    return rules - {None}


def _has_a_rule(found) -> bool:
    """True when a function of guard stands in the place of upstream's and still calls it."""
    return hasattr(found, "__wrapped__") and _is_guards(found)


def _is_guards(function) -> bool:
    where = getattr(function, "__globals__", {}).get("__name__", "")
    return where.startswith("guard.")


def problems():
    """What guard expects of upstream and does not find, one sentence each."""
    for entry in NAMES:
        yield from _compare(entry)
    for module in _own_modules():
        try:
            import_module(module)
        except Exception as error:
            # The reason does not matter. Without this module guard is not whole.
            yield f"{module} cannot be loaded: {error}"


def _own_modules():
    for module in pkgutil.walk_packages(guard.__path__, "guard."):
        if module.name.split(".")[1] not in ("tests", "settings_upstream_tests"):
            yield module.name


def _compare(entry: Name):
    label = f"{entry.module}.{entry.name}"
    try:
        found = _load(entry)
    except (ImportError, AttributeError) as error:
        yield f"{label} is gone, and guard needs it ({error})."
        return
    for attribute in entry.has:
        if not hasattr(found, attribute):
            yield f"{label}.{attribute} is gone, and guard needs it."
    if entry.takes is not None:
        takes = tuple(inspect.signature(found).parameters)
        if takes != entry.takes:
            yield (
                f"{label} takes ({', '.join(takes)}) and guard expects"
                f" ({', '.join(entry.takes)})."
            )
    if entry.wrapped:
        rules = len(_rules_around(found))
        if not rules:
            yield f"{label} runs without guard's rule."
        elif rules != entry.wrapped:
            yield f"{label} runs with {rules} of guard's rules and needs {int(entry.wrapped)}."
    for module in _modules_without_the_rule(found):
        yield f"{module} still uses {label} without guard's rule."


def _modules_without_the_rule(found):
    """Where guard has wrapped a function: the modules that took it before that."""
    behind = []
    while hasattr(found, "__wrapped__") and _is_guards(found):
        found = found.__wrapped__
        behind.append(found)
    if not behind:
        return
    for name, module in list(sys.modules.items()):
        values = list(getattr(module, "__dict__", {}).values())
        if any(value is function for function in behind for value in values):
            yield name


def routes():
    """Every address of the app, written with x for an id, and the view that answers there."""

    def walk(patterns, starts):
        for pattern in patterns:
            ends = [
                text % dict.fromkeys(names, "x")
                for text, names in normalize(pattern.pattern.regex.pattern)
            ]
            addresses = [start + end for start in starts for end in ends]
            if hasattr(pattern, "url_patterns"):
                yield from walk(pattern.url_patterns, addresses)
            else:
                yield from ((address, pattern.callback) for address in addresses)

    return walk(get_resolver().url_patterns, ["/"])


def name_of(view) -> str:
    return _names(_owner(view))[0]


def belongs_to(view, entry: str) -> bool:
    """Also true for a view that is built on the entry."""
    where, _, action = entry.partition(":")
    if action and action not in (getattr(view, "actions", None) or {}).values():
        return False
    return any(
        name == where or name.startswith(where + ".") for name in _names(_owner(view))
    )


def asks_guard(view) -> bool:
    """Does the app's one sign-in rule, guard/policy/who.py, decide who may use this view?"""
    from rest_framework.settings import api_settings
    from rest_framework.views import APIView

    cls = getattr(view, "cls", None)
    if cls is None or cls.get_authenticators is not APIView.get_authenticators:
        return False
    classes = view.initkwargs.get("authentication_classes", cls.authentication_classes)
    return list(classes) == list(api_settings.DEFAULT_AUTHENTICATION_CLASSES)


def _owner(view):
    return getattr(view, "cls", None) or getattr(view, "view_class", None) or view


@functools.cache
def _names(owner) -> list[str]:
    family = owner.__mro__ if isinstance(owner, type) else (owner,)
    return [f"{member.__module__}.{member.__name__}" for member in family]
