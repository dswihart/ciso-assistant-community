"""AD-1, AD-3 and the profile of AD-5: the overlay is switched on, or nothing starts."""

import ast
import base64
import functools
import inspect
import json
import os
import shutil
import subprocess
import sys
from io import StringIO
from pathlib import Path
from types import ModuleType

import pytest
from django.apps import apps
from django.core.management import CommandError, call_command
from django.core.management.base import SystemCheckError
from django.http import HttpResponse
from django.urls import path
from rest_framework.views import APIView

from guard import checks, context, profile, upstream
from guard.policy import modes, recurring

GUARD = Path(__file__).resolve().parent.parent
BACKEND = GUARD.parent


@pytest.fixture(autouse=True)
def as_delivered(monkeypatch, tmp_path):
    """The host names a key file for second factors and chooses no mode."""
    file = tmp_path / "guard_mfa_key"
    file.write_bytes(base64.b64encode(bytes(range(32))))
    monkeypatch.setenv("GUARD_MFA_KEY_FILE", str(file))
    monkeypatch.delenv("GUARD_MFA_MODE", raising=False)


# Settings


def settings_in_a_new_process(names, module="guard.settings", **env):
    """The values Django sees when it starts with this environment."""
    code = (
        "import json; from django.conf import settings;"
        f"print('VALUES' + json.dumps({{n: getattr(settings, n) for n in {names!r}}}))"
    )
    done = subprocess.run(
        [sys.executable, "-c", code],
        cwd=BACKEND,
        env={**os.environ, "DJANGO_SETTINGS_MODULE": module, **env},
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout.rsplit("VALUES", 1)[1])


def test_debug_mode_is_off_whatever_the_host_says():
    values = settings_in_a_new_process(
        ["DEBUG", "MFA_WEBAUTHN_ALLOW_INSECURE_ORIGIN", "INSTALLED_APPS"],
        DJANGO_DEBUG="True",
    )
    assert values["DEBUG"] is False
    assert values["MFA_WEBAUTHN_ALLOW_INSECURE_ORIGIN"] is False
    assert "django.contrib.staticfiles" not in values["INSTALLED_APPS"]


def test_the_connection_age_is_a_number():
    postgres = {
        "POSTGRES_NAME": "x",
        "POSTGRES_USER": "x",
        "POSTGRES_PASSWORD": "x",
        "DB_HOST": "x",
    }
    for env, wanted in ({"CONN_MAX_AGE": "60"}, 60), ({}, 300):
        values = settings_in_a_new_process(["DATABASES"], **postgres, **env)
        assert values["DATABASES"]["default"]["CONN_MAX_AGE"] == wanted


@pytest.fixture
def key_of_web():
    """Upstream's startup.sh writes this file. One that is there already is only read."""
    file = BACKEND / "db" / "django_secret_key"
    made_here = not file.exists()
    if made_here:
        file.write_text("the-key-of-web\n")
    yield file.read_text().strip()
    if made_here:
        file.unlink()


def test_commands_typed_by_hand_use_the_key_of_web(key_of_web):
    values = settings_in_a_new_process(["SECRET_KEY"], DJANGO_SECRET_KEY="")
    is_the_same = values["SECRET_KEY"] == key_of_web
    assert is_the_same


def test_the_key_of_the_host_comes_first(key_of_web):
    values = settings_in_a_new_process(["SECRET_KEY"], DJANGO_SECRET_KEY="of-the-host")
    assert values["SECRET_KEY"] == "of-the-host"


def test_the_first_start_works_before_there_is_a_key():
    if (BACKEND / "db" / "django_secret_key").exists():
        pytest.skip("This installation has a key.")
    values = settings_in_a_new_process(["SECRET_KEY"], DJANGO_SECRET_KEY="")
    assert len(values["SECRET_KEY"]) >= 50


def test_guard_decides_who_may_use_the_api(settings):
    assert settings.REST_FRAMEWORK["DEFAULT_AUTHENTICATION_CLASSES"] == [
        "guard.policy.who.PersonWithSecondFactor"
    ]
    assert settings.MFA_ADAPTER == "guard.mfa.GuardMFAAdapter"
    assert "guard.apps.GuardConfig" in settings.INSTALLED_APPS


def test_upstream_tests_run_with_the_whole_overlay_in_report_only_mode():
    names = [
        "GUARD_REPORT_ONLY",
        "MIDDLEWARE",
        "REST_FRAMEWORK",
        "MFA_ADAPTER",
        "DEBUG",
    ]
    ours = settings_in_a_new_process(names)
    theirs = settings_in_a_new_process(names, module="guard.settings_upstream_tests")

    assert ours.pop("GUARD_REPORT_ONLY") is False
    assert theirs.pop("GUARD_REPORT_ONLY") is True
    assert theirs == ours


# The rule that only guard/upstream.py knows upstream


def upstream_imports(tree):
    packages = {p.name for p in BACKEND.iterdir() if p.is_dir()} - {"guard"}
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            found = [(alias.name, None) for alias in node.names]
        elif isinstance(node, ast.ImportFrom) and node.level == 0:
            found = [(node.module, alias.name) for alias in node.names]
        else:
            continue
        yield from (f for f in found if f[0].split(".")[0] in packages)


def own_files():
    for file in GUARD.rglob("*.py"):
        name = file.relative_to(GUARD).as_posix()
        if not name.startswith("tests/"):
            yield name, ast.parse(file.read_text(encoding="utf-8"))


def test_only_the_adapter_imports_upstream_names():
    for name, tree in own_files():
        allowed = {("ciso_assistant.settings", "*")} if name == "settings.py" else set()
        assert set(upstream_imports(tree)) == allowed, name


def test_guard_uses_every_listed_name_and_no_other():
    used, parts = set(), set()
    for _, tree in own_files():
        for node in ast.walk(tree):
            if isinstance(node, ast.ImportFrom) and node.module == "guard.upstream":
                used |= {alias.name for alias in node.names}
            elif isinstance(node, ast.Attribute):
                parts.add(node.attr)
                if "upstream" == getattr(node.value, "id", None):
                    used.add(node.attr)
    listed = {entry.name for entry in upstream.NAMES if not entry.wrapped}
    assert {name.split(".")[0] for name in listed} <= used
    assert {name.rpartition(".")[2] for name in listed if "." in name} <= parts
    assert all(hasattr(upstream, name) for name in used)


def test_each_name_stands_once_in_the_list():
    """`wrap` and `upstream.<name>` take the first entry. A second one would be overlooked."""
    names = [entry.name for entry in upstream.NAMES]
    assert {name for name in names if names.count(name) > 1} == set()


# The start check


def problems():
    return [f"{error.id}: {error.msg}" for error in checks.start_check(None)]


def test_the_seam_with_upstream_is_whole():
    assert problems() == []


def test_the_check_command_stops_on_a_broken_name(monkeypatch):
    call_command("check", "--tag", "guard")

    monkeypatch.setattr(
        upstream, "NAMES", (*upstream.NAMES, upstream.Name("iam.models", "Nobody"))
    )
    with pytest.raises(SystemCheckError, match="guard.E001.*iam.models.Nobody is gone"):
        call_command("check", "--tag", "guard")


@pytest.mark.parametrize(
    "entry, text",
    [
        (("no_such_app.models", "Thing"), "no_such_app.models.Thing is gone"),
        (("iam.models", "User.no_such_method"), "User.no_such_method is gone"),
        (
            ("global_settings.utils", "clear_feature_flags_cache", ("user",)),
            "clear_feature_flags_cache takes () and guard expects (user)",
        ),
        (("iam.models", "User", None, ("no_such_field",)), "no_such_field is gone"),
    ],
)
def test_each_kind_of_broken_name_is_named(monkeypatch, entry, text):
    names = (*upstream.NAMES, upstream.Name(*entry))
    monkeypatch.setattr(upstream, "NAMES", names)
    (problem,) = problems()
    assert problem.startswith("guard.E001") and text in problem


def test_a_change_in_upstream_is_noticed(monkeypatch):
    monkeypatch.delattr(upstream.User, "get_admin_users")
    (problem,) = problems()
    assert "iam.models.User.get_admin_users is gone" in problem


WRAPPED = [entry for entry in upstream.NAMES if entry.wrapped]


def test_the_functions_that_need_a_rule_are_the_known_ones():
    assert {f"{entry.module}.{entry.name}" for entry in WRAPPED} == {
        "core.models.LoadedLibrary.update",
        "core.models.StoredLibrary.load",
        "core.models.RequirementAssessment.recompute_assessment",
        "chat.importer.run_import",
        "iam.sso.models.SSOSettings.get_provider",
        "iam.sso.oidc.views.oidc_redirect",
        "iam.sso.saml.views.saml_redirect",
        "iam.sso.slo._build_oidc_logout_url",
        "iam.sso.slo._build_saml_logout_url",
        "core.utils._generate_occurrences",
        "crq.views.QuantitativeRiskStudyViewSet.combined_ale",
        "core.views.BaseModelViewSet.perform_destroy",
        "tprm.views.EntityAssessmentViewSet.metrics",
        "core.models.ComplianceAssessment.sync_to_applied_controls",
        "core.models.RequirementAssessment.create_applied_controls_from_suggestions",
        "core.models.RiskAcceptance.set_state",
        "core.models.RiskScenario.sync_to_applied_controls",
        "ebios_rm.helpers._set_risk_level",
        "tprm.views.EntityAssessmentViewSet.perform_destroy",
        "huey.contrib.djhuey.HUEY.enqueue",
        "core.mailer.send",
        "data_wizard.views.LoadFileView.post",
        "data_wizard.mapping.MappedImportView.post",
        "core.views.RiskAssessmentViewSet.duplicate",
        "core.views.RiskAssessmentViewSet.convert_to_quantitative",
        "core.views.RiskAssessmentViewSet.sync_from_ebios_rm",
        "core.views.AppliedControlViewSet.duplicate",
        "core.views.OrganisationObjectiveViewSet.duplicate",
        "ebios_rm.views.EbiosRMStudyViewSet.duplicate",
        "portals.views.PortalViewSet.duplicate",
        "core.views.BaseModelViewSet.batch_action",
        "library.views.LoadedLibraryViewSet._update",
        "core.models.LibraryUpdater.update_frameworks",
        "core.models.LibraryUpdater.update_risk_matrices",
        "core.models.LibraryUpdater.update_requirement_mapping_sets",
        "core.serializers.BaseModelSerializer.update",
        "core.views.BaseModelViewSet.initial",
    }


@pytest.mark.parametrize("entry", WRAPPED, ids=lambda entry: entry.name)
def test_a_function_that_lost_its_rule_is_named(monkeypatch, entry):
    owner, name = upstream.owner_of(entry)
    monkeypatch.setattr(owner, name, inspect.unwrap(getattr(owner, name)))
    (problem,) = problems()
    assert f"{entry.module}.{entry.name} runs without guard's rule" in problem


def test_a_module_that_took_the_function_before_gets_the_rule(monkeypatch):
    """core.views may be loaded before guard starts, and holds the function by its name."""
    from core import utils, views

    raw = inspect.unwrap(utils._generate_occurrences)
    monkeypatch.setattr(utils, "_generate_occurrences", raw)
    monkeypatch.setattr(views, "_generate_occurrences", raw)

    recurring.connect()

    assert views._generate_occurrences is utils._generate_occurrences is not raw
    assert problems() == []


@pytest.fixture
def one_function(monkeypatch):
    """A function of upstream that needs two rules, and what was asked in which order."""
    from global_settings import utils

    name = "clear_feature_flags_cache"
    asked = []

    def plain():
        asked.append("upstream")

    monkeypatch.setattr(utils, name, plain)
    entry = upstream.Name("global_settings.utils", name, (), wrapped=2)
    others = [e for e in upstream.NAMES if e.name != name]
    monkeypatch.setattr(upstream, "NAMES", (*others, entry))

    def rule(word):
        """Two calls make the same rule, the way connect() does it. Another word is made of
        two functions, as some of guard's rules are."""

        def first(found):
            @functools.wraps(found)
            def wrapped():
                asked.append("first")
                return found()

            return wrapped

        def second(found):
            @functools.wraps(found)
            def wrapped():
                asked.append("second")
                return found()

            return functools.wraps(wrapped)(lambda: wrapped())

        return {"first": first, "second": second}[word]

    def add(word):
        upstream.wrap("global_settings.utils", name, rule(word))

    def call():
        asked.clear()
        getattr(utils, name)()
        return list(asked)

    return add, call


def test_two_rules_around_one_function(one_function):
    add, call = one_function
    add("first")
    assert call() == ["first", "upstream"]
    add("second")
    assert call() == ["second", "first", "upstream"]
    # connect() can run again, in any order.
    for word in "first", "second", "first":
        add(word)
    assert call() == ["second", "first", "upstream"]
    assert problems() == []


def test_a_function_that_lost_one_of_two_rules_is_named(one_function):
    add, _ = one_function
    (problem,) = problems()
    assert problem.endswith("clear_feature_flags_cache runs without guard's rule.")
    for word in "second", "second":
        add(word)
        (problem,) = problems()
        assert problem.endswith("runs with 1 of guard's rules and needs 2.")
    add("first")
    assert problems() == []


def test_a_second_rule_that_the_list_does_not_know_is_named(monkeypatch):
    from core.models import StoredLibrary

    monkeypatch.setattr(StoredLibrary, "load", StoredLibrary.load)  # put back after it

    def another(found):
        return functools.wraps(found)(lambda self: found(self))

    upstream.wrap("core.models", "StoredLibrary.load", another)
    (problem,) = problems()
    assert "StoredLibrary.load runs with 3 of guard's rules and needs 2" in problem


def test_a_replaced_function_is_named(monkeypatch):
    """Something else took the place after guard had put its rule there."""
    from core.models import StoredLibrary

    monkeypatch.setattr(StoredLibrary, "load", lambda self: None)
    (problem,) = problems()
    assert "StoredLibrary.load runs without guard's rule" in problem


def test_only_a_listed_function_can_get_a_rule():
    with pytest.raises(LookupError, match="User.get_admin_users"):
        upstream.wrap("iam.models", "User.get_admin_users", lambda found: found)


def test_a_function_that_slipped_past_its_wrapper_is_named(monkeypatch):
    from global_settings import utils

    plain = utils.clear_feature_flags_cache

    @functools.wraps(plain)
    def with_a_rule():
        plain()

    monkeypatch.setattr(utils, "clear_feature_flags_cache", with_a_rule)
    monkeypatch.setattr(context, "taken_earlier", plain, raising=False)
    assert (
        "guard.E001: guard.context still uses"
        " global_settings.utils.clear_feature_flags_cache without guard's rule."
    ) in problems()


def test_a_guard_module_that_cannot_be_loaded_is_named(monkeypatch):
    monkeypatch.setitem(sys.modules, "guard.context", None)
    (problem,) = problems()
    assert "guard.context cannot be loaded" in problem


def test_every_rule_that_listens_to_a_signal_is_there_from_the_start():
    """allauth loads guard.mfa only when somebody uses a second factor."""
    code = "import django, sys; django.setup(); print('guard.mfa' in sys.modules)"
    done = subprocess.run(
        [sys.executable, "-c", code],
        cwd=BACKEND,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert done.stdout.splitlines()[-1] == "True", done.stderr


@pytest.mark.parametrize(
    "name, value",
    [
        ("DEBUG", True),
        ("GUARD_REPORT_ONLY", True),
        ("MFA_ADAPTER", "iam.adapter.MFAAdapter"),
        ("HEADLESS_TOKEN_STRATEGY", "iam.utils.KnoxTokenStrategy"),
        ("MIDDLEWARE", ["django.middleware.common.CommonMiddleware"]),
        ("REST_FRAMEWORK", {"DEFAULT_AUTHENTICATION_CLASSES": []}),
    ],
)
def test_a_setting_that_is_not_guards_own_is_named(settings, name, value):
    setattr(settings, name, value)
    found = [p for p in problems() if p.startswith("guard.E003")]
    assert any(name in problem for problem in found)


def test_another_settings_module_is_named(monkeypatch):
    monkeypatch.setenv("DJANGO_SETTINGS_MODULE", "guard.settings_upstream_tests")
    (problem,) = problems()
    assert problem.startswith("guard.E003") and "settings_upstream_tests" in problem


class OwnSignIn(APIView):
    authentication_classes = []


def plain_view(request):
    return HttpResponse()


@pytest.fixture
def with_route(settings):
    """The app's addresses plus one more, as an upgrade could bring it."""
    from ciso_assistant.urls import urlpatterns

    def add(address, view):
        name = f"guard_test_urls_{len(sys.modules)}"
        sys.modules[name] = module = ModuleType(name)
        module.urlpatterns = [path(address, view), *urlpatterns]
        settings.ROOT_URLCONF = name

    yield add
    for name in [n for n in sys.modules if n.startswith("guard_test_urls_")]:
        del sys.modules[name]


def test_a_shut_view_at_a_new_address_is_named(with_route):
    from serdes.views import LoadBackupView

    class Renamed(LoadBackupView):
        pass

    for view in LoadBackupView, Renamed:
        with_route("api/backup/restore/", view.as_view())
        (problem,) = [p for p in problems() if "/api/backup/restore/" in p]
        assert problem.startswith("guard.E004")


@pytest.mark.parametrize("view", [OwnSignIn.as_view(), plain_view])
def test_an_open_view_with_its_own_sign_in_rule_is_named(with_route, view):
    with_route("api/new/", view)
    (problem,) = problems()
    assert problem.startswith("guard.E004") and "/api/new/" in problem


def test_a_module_that_opens_views_with_their_own_sign_in_rule_is_named(monkeypatch):
    modules = profile.MODULES_ON | {"workflows", "quick_forms"}
    monkeypatch.setattr(profile, "MODULES_ON", modules)
    (problem,) = problems()
    assert problem.startswith("guard.E004") and "/api/workflows/hooks/" in problem


def test_a_sign_in_rule_of_a_single_action_is_noticed(with_route):
    with_route("api/new/", APIView.as_view(authentication_classes=[]))
    (problem,) = problems()
    assert "/api/new/" in problem


@pytest.mark.parametrize("names", ["SHUT_VIEWS", "IMPORT_VIEWS"])
def test_a_view_that_moved_away_is_named(monkeypatch, names):
    entries = (*getattr(upstream, names), "core.views.FolderViewSet:gone")
    monkeypatch.setattr(upstream, names, entries)
    (problem,) = problems()
    assert "core.views.FolderViewSet:gone" in problem


def test_an_import_view_at_an_unmarked_address_is_named(with_route):
    from data_wizard.views import LoadFileView

    with_route("api/data-wizard/load-files/", LoadFileView.as_view())
    (problem,) = problems()
    assert "/api/data-wizard/load-files/" in problem


@pytest.mark.parametrize(
    "modules, named",
    [
        (profile.MODULES_ON | {"no_such_module"}, "no_such_module"),
        (profile.MODULES_ON - {"quick_forms"}, "dpias"),
    ],
)
def test_a_module_list_that_cannot_work_is_named(monkeypatch, modules, named):
    monkeypatch.setattr(profile, "MODULES_ON", modules)
    (problem,) = problems()
    assert problem.startswith("guard.E005") and named in problem


@pytest.mark.parametrize("name", ["", "/no/such/file"])
def test_a_missing_key_for_second_factors_is_named(monkeypatch, name):
    monkeypatch.setenv("GUARD_MFA_KEY_FILE", name)
    (problem,) = problems()
    assert problem.startswith("guard.E006") and "GUARD_MFA_KEY_FILE" in problem


def test_report_mode_is_allowed_and_said_aloud(monkeypatch, capsys):
    monkeypatch.setenv("GUARD_MFA_MODE", "report")
    (warning,) = problems()
    assert warning.startswith("guard.W001") and "GUARD_MFA_MODE" in warning

    call_command("check", "--tag", "guard")
    assert "?: (guard.W001) GUARD_MFA_MODE" in capsys.readouterr().err


@pytest.mark.parametrize(
    "rules, text",
    [
        ({"locked_audit": "enforce"}, "names locked_audit, and guard has no such rule"),
        ({"guard.locked_audit": "Enforce"}, "sets guard.locked_audit to 'Enforce'"),
        ({"library_confirm": "enforce"}, "sets library_confirm to enforce"),
        ("enforce", "GUARD_RULES must be"),
    ],
)
def test_a_switch_that_cannot_work_is_named(settings, rules, text):
    settings.GUARD_RULES = rules
    (problem,) = problems()
    assert problem.startswith("guard.E008") and text in problem


def test_every_rule_has_a_switch():
    values = settings_in_a_new_process(["GUARD_RULES"])["GUARD_RULES"]
    assert values == dict.fromkeys(modes.RULES, "report")


def test_a_part_that_crashes_is_a_problem_too(monkeypatch):
    def crash():
        raise RuntimeError("upstream cannot be read")

    monkeypatch.setattr(upstream, "routes", crash)
    (problem,) = problems()
    assert problem.startswith("guard.E002") and "upstream cannot be read" in problem


def test_a_failed_start_stops_everything_but_the_check(monkeypatch):
    from guard.policy import records

    def crash():
        raise RuntimeError("no rules")

    monkeypatch.setattr(records, "connect", crash)
    monkeypatch.setattr(checks, "start_error", None)
    config = apps.get_app_config("guard")

    for command in "migrate", "run_huey", "shell":
        monkeypatch.setattr(sys, "argv", ["manage.py", command])
        with pytest.raises(RuntimeError):
            config.ready()

    monkeypatch.setattr(sys, "argv", ["manage.py", "check", "--tag", "guard"])
    config.ready()
    (problem,) = problems()
    assert problem.startswith("guard.E002") and "no rules" in problem


# guard/start.sh


@pytest.fixture
def start(tmp_path):
    """Runs a copy of start.sh beside stand-ins that only write down their call."""
    (tmp_path / "guard").mkdir()
    (tmp_path / "db").mkdir()
    (tmp_path / "bin").mkdir()
    shutil.copy(GUARD / "start.sh", tmp_path / "guard")
    calls = tmp_path / "calls"
    (tmp_path / "startup.sh").write_text(f'echo "startup.sh" >> {calls}\n')
    python = tmp_path / "bin" / "python"
    python.write_text(
        "#!/usr/bin/env bash\n"
        f'echo "python $* key=$DJANGO_SECRET_KEY" >> {calls}\n'
        'case "$*" in *check*) printf "%b" "$REPORT"; exit "${RESULT:-0}" ;; esac\n'
    )
    python.chmod(0o755)

    def run(*args, settings="guard.settings", **env):
        calls.write_text("")
        base = {"PATH": f"{tmp_path / 'bin'}:{os.environ['PATH']}"}
        if settings is not None:
            base["DJANGO_SETTINGS_MODULE"] = settings
        done = subprocess.run(
            ["bash", str(tmp_path / "guard" / "start.sh"), *args],
            cwd="/",
            env={**base, **env},
            capture_output=True,
            text=True,
            timeout=30,
        )
        return done.returncode, done.stderr, calls.read_text().splitlines()

    run.key_file = tmp_path / "db" / "django_secret_key"
    return run


CHECK = "python manage.py check --tag guard key="


@pytest.mark.parametrize("args", [(), ("web",)])
def test_web_starts_after_the_check(start, args):
    code, _, calls = start(*args)
    assert (code, calls) == (0, [CHECK, "startup.sh"])


def test_the_worker_starts_after_the_check_with_the_key_of_web(start):
    start.key_file.write_text("word\n")
    code, _, calls = start("worker")
    assert code == 0
    assert calls == [
        CHECK + "word",
        "python manage.py run_huey -w 2 --scheduler-interval 60 key=word",
    ]


def test_the_key_of_the_host_wins(start):
    start.key_file.write_text("word\n")
    _, _, calls = start("worker", DJANGO_SECRET_KEY="host")
    assert all(call.endswith("key=host") for call in calls)


def test_the_worker_does_not_start_with_a_key_of_its_own(start):
    code, said, calls = start("worker")
    assert (code, calls) == (1, [])
    assert "guard: STOPPED" in said and "DJANGO_SECRET_KEY" in said


@pytest.mark.parametrize(
    "module",
    [
        None,
        "",
        "ciso_assistant.settings",
        "guard.settings_upstream_tests",
        "guard.settings2",
    ],
)
@pytest.mark.parametrize("role", ["web", "worker"])
def test_no_other_settings_module_starts(start, role, module):
    code, said, calls = start(role, settings=module, DJANGO_SECRET_KEY="x")
    assert (code, calls) == (1, [])
    assert "guard: STOPPED" in said and "guard.settings" in said


@pytest.mark.parametrize("args", [("shell",), ("",), ("web", "worker")])
def test_nothing_else_can_be_started(start, args):
    code, said, calls = start(*args)
    assert (code, calls) == (1, [])
    assert "guard: STOPPED" in said


@pytest.mark.parametrize("role", ["web", "worker"])
def test_a_failed_check_stops_before_anything_else(start, role):
    report = (
        "lots of log lines\\nSystemCheckError: System check identified some issues:\\n"
        "\\nERRORS:\\n?: (guard.E001) iam.models.User is gone.\\n"
        "?: (guard.E004) Something else.\\n"
    )
    code, said, calls = start(role, REPORT=report, RESULT="1", DJANGO_SECRET_KEY="x")
    assert (code, calls) == (1, [CHECK + "x"])
    assert said.splitlines() == [
        "guard: STOPPED. The start check failed. Nothing was started or migrated.",
        "guard: FAIL guard.E001: iam.models.User is gone.",
        "guard: FAIL guard.E004: Something else.",
    ]


@pytest.mark.parametrize("result", ["0", "1"])
def test_a_warning_is_passed_on(start, result):
    report = "WARNINGS:\\n?: (guard.W001) Report mode is on.\\n"
    if result == "1":
        report += "ERRORS:\\n?: (guard.E001) A name is gone.\\n"
    code, said, _ = start("web", REPORT=report, RESULT=result)
    assert code == int(result)
    assert "guard: WARN guard.W001: Report mode is on." in said.splitlines()


def test_a_crash_before_the_check_shows_its_reason(start):
    report = "Traceback:\\n  File x\\nNameError: name MIDDLEWARE is not defined\\n"
    code, said, calls = start("web", REPORT=report, RESULT="1")
    assert (code, calls) == (1, [CHECK])
    assert said.splitlines()[-2:] == [
        "guard: STOPPED. The start check failed. Nothing was started or migrated.",
        "guard: FAIL NameError: name MIDDLEWARE is not defined",
    ]


@pytest.mark.parametrize("name", ["start.sh", "ci.sh", "Dockerfile"])
def test_files_for_linux_have_linux_line_endings(name):
    assert b"\r" not in (GUARD / name).read_bytes()


# manage.py apply_profile


def apply_profile(*args):
    said = StringIO()
    call_command("apply_profile", *args, stdout=said)
    return said.getvalue()


def row(name):
    return upstream.GlobalSettings.objects.get(name=name).value


def change(name, **values):
    setting = upstream.GlobalSettings.objects.get(name=name)
    setting.value = {**setting.value, **values}
    setting.save()


@pytest.mark.django_db
def test_the_profile_is_written():
    change("feature-flags", workflows=True, compliance=False)
    change("general", enforce_mfa=False, default_can_use_pat=True)

    said = apply_profile()

    flags = row("feature-flags")
    assert {name for name, on in flags.items() if on} == set(profile.MODULES_ON)
    assert upstream.get_supported_feature_flags() <= flags.keys()
    assert row("general")["enforce_mfa"] is True
    assert row("general")["default_can_use_pat"] is False
    assert "CHANGED module workflows: on, now off" in said
    assert "CHANGED module compliance: off, now on" in said
    assert "CHANGED setting general enforce_mfa: off, now on" in said
    assert said.splitlines()[-1].startswith("OK")


@pytest.mark.django_db
def test_the_profile_changes_nothing_the_second_time():
    apply_profile()
    before = row("feature-flags"), row("general")

    said = apply_profile()

    assert "CHANGED" not in said and said.startswith("OK")
    assert (row("feature-flags"), row("general")) == before


@pytest.mark.django_db
def test_the_profile_deletes_nothing():
    change("feature-flags", retired_module=True, note="kept")
    change("general", currency="CHF", openai_model="kept")
    before = row("general")

    apply_profile()

    assert row("feature-flags")["retired_module"] is False
    assert row("feature-flags")["note"] == "kept"
    assert row("general") == {
        **before,
        "enforce_mfa": True,
        "default_can_use_pat": False,
    }


@pytest.mark.django_db
def test_drift_can_be_reported_without_a_change():
    apply_profile()
    assert apply_profile("--check").startswith("OK")

    change("feature-flags", workflows=True)
    said = StringIO()
    with pytest.raises(SystemExit) as stopped:
        call_command("apply_profile", "--check", stdout=said)

    assert stopped.value.code == 1
    assert said.getvalue().splitlines() == [
        "DRIFT module workflows: on, should be off",
        "FAIL 1 value differs from guard/profile.py",
    ]
    assert row("feature-flags")["workflows"] is True


@pytest.mark.django_db
def test_single_sign_on_is_switched_off_but_kept():
    assert not upstream.GlobalSettings.objects.filter(name="sso").exists()
    apply_profile()
    assert not upstream.GlobalSettings.objects.filter(name="sso").exists()

    value = {"is_enabled": True, "force_sso": False, "client_id": "kept"}
    stored = upstream.GlobalSettings.objects.create(name="sso", value={})
    # guard refuses to store this. It can only be there from before guard.
    upstream.GlobalSettings.objects.filter(pk=stored.pk).update(value=value)
    assert "CHANGED setting sso is_enabled: on, now off" in apply_profile()
    assert row("sso") == {**value, "is_enabled": False}


@pytest.mark.django_db
def test_single_sign_on_is_never_forced(monkeypatch):
    value = {"is_enabled": True, "force_sso": True}
    stored = upstream.GlobalSettings.objects.create(name="sso", value={})
    upstream.GlobalSettings.objects.filter(pk=stored.pk).update(value=value)
    monkeypatch.setattr(profile, "SSO_ON", True)
    monkeypatch.setitem(profile.SETTINGS, "sso", {"force_sso": False})
    apply_profile()
    assert row("sso") == {"is_enabled": True, "force_sso": False}


@pytest.mark.parametrize(
    "word, new_accounts, on, module",
    [("on", "on", True, True), ("on", "", True, False), ("yes", "on", False, False)],
)
def test_env_switches_single_sign_on(word, new_accounts, on, module):
    code = (
        "from guard import profile; import json; print(json.dumps([profile.SSO_ON,"
        " 'jit_provisioning' in profile.MODULES_ON, profile.SETTINGS['sso'],"
        " profile.SSO_PROOF['amr']]))"
    )
    done = subprocess.run(
        [sys.executable, "-c", code],
        cwd=BACKEND,
        env={
            **os.environ,
            "GUARD_SSO": word,
            "GUARD_SSO_NEW_ACCOUNTS": new_accounts,
            "GUARD_SSO_PROOF_AMR": " mfa, hwk ,",
        },
        capture_output=True,
        text=True,
    )
    settings = {"force_sso": False} | ({} if on else {"is_enabled": False})
    assert json.loads(done.stdout) == [on, module, settings, ["mfa", "hwk"]]


@pytest.mark.django_db
def test_the_profile_needs_a_database_that_is_set_up():
    upstream.GlobalSettings.objects.filter(name="general").update(name="other")
    with pytest.raises(CommandError, match="migrate"):
        apply_profile()


@pytest.mark.django_db
def test_the_app_uses_the_new_values_at_once(django_capture_on_commit_callbacks):
    from global_settings.utils import ff_is_enabled

    change("feature-flags", compliance=False)
    assert not ff_is_enabled("compliance")
    with django_capture_on_commit_callbacks(execute=True):
        apply_profile()
    assert ff_is_enabled("compliance")


def test_the_module_list_is_the_one_of_the_plan():
    assert profile.MODULES_ON == {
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
        "experimental",
        "privacy",
        "personal_data",
        "purposes",
        "right_requests",
        "data_breaches",
        "dpias",
        "quick_forms",
        "tprm",
        "contracts",
        "bia",
    }
