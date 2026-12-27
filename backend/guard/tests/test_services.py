"""AD-12: updates of a library, imports, moves and copies are done completely or not at all, and an
update changes nothing that is locked.

These tests set the rules to enforce.
"""

import pytest
from django.apps import apps
from django.core.exceptions import FieldError
from django.core.files.base import ContentFile
from django.db import OperationalError, connection
from huey.contrib.djhuey import HUEY
from structlog.testing import capture_logs

from core import mailer
from core import models as m
from guard import services
from guard.policy import records
from guard.services import copies, moves
from guard.services.whole import undo, whole
from guard.tests.test_records import (  # noqa: F401
    assert_refused,
    audit_in,
    choose,
    client,
    domain,
    framework,
    is_loaded,
    load,
    load_file,
    loaded,
    lock,
    mapped_import,
    other,
    question,
    requirement,
    results_of,
    row,
    store,
    update,
    urn,
)
from iam.models import Folder
from resilience.models import (
    AssetAssessment,
    BusinessImpactAnalysis,
    EscalationThreshold,
)
from tprm.models import Entity, EntityAssessment

pytestmark = pytest.mark.django_db

RULES = (
    "import_whole",
    "copy_whole",
    "move_whole",
    "library_whole",
    "library_levels",
    "library_locked",
)


@pytest.fixture(autouse=True)
def rules(settings):
    """library_confirm has a test of its own."""
    settings.GUARD_RULES = {
        **settings.GUARD_RULES,
        **dict.fromkeys(RULES, "enforce"),
        "library_confirm": "report",
    }
    return settings.GUARD_RULES


@pytest.fixture
def jobs(monkeypatch):
    """What reaches the queue of the background jobs."""
    sent = []
    monkeypatch.setattr(HUEY.storage, "enqueue", lambda data, *a: sent.append(data))
    return sent


class Broken(Exception):
    """The step in the middle that fails."""


def breaks_at(monkeypatch, owner, name, call):
    """The given call of a function fails. The ones before it work."""
    real, calls = getattr(owner, name), []

    def wrapped(*args, **kwargs):
        calls.append(1)
        if len(calls) == call:
            raise Broken(f"{name} fails at call {call}")
        return real(*args, **kwargs)

    monkeypatch.setattr(owner, name, wrapped)
    return calls


def would_undo(logs):
    """Which rules have said that they would have undone or refused something."""
    return {line["rule"] for line in logs if line["event"] == "guard.would_undo"}


# The groups, the scale and the lock of an audit


def grouped(version, *groups, **more):
    definition = [{"ref_id": name, "name": f"Level {name}"} for name in groups]
    return store(
        version,
        requirement("A.1", implementation_groups=list(groups)),
        implementation_groups_definition=definition,
        **more,
    )


def test_a_locked_audit_keeps_its_groups(client, domain):  # noqa: F811
    assert grouped(1, "L1", "L2").load() is None
    audit = audit_in(domain, selected_implementation_groups=["L2"])
    lock(audit)
    grouped(2, "L1")

    words = "1 locked audit would change (groups)", "Unlock it first"
    assert_refused(update(client), *words, code="guard.locked_update")
    audit.refresh_from_db()
    assert audit.selected_implementation_groups == ["L2"]
    assert loaded().version == 1

    audit.is_locked = False
    audit.save()
    assert update(client).status_code == 200
    audit.refresh_from_db()
    assert audit.selected_implementation_groups == []


@pytest.fixture
def scored(domain):  # noqa: F811
    """A locked audit with a score, and a new version with a smaller scale."""
    load(1, requirement("A.1"), min_score=0, max_score=100)
    audit = audit_in(domain, min_score=0, max_score=100)
    part = row(audit, "A.1")
    part.score, part.is_scored = 80, True
    part.save()
    lock(audit)
    store(2, requirement("A.1"), min_score=0, max_score=4)
    return audit


def test_a_locked_audit_keeps_its_scores(client, scored):  # noqa: F811
    answer = update(client, "clamp")

    words = "scores or results", "score scale", "Unlock it first"
    assert_refused(answer, *words, code="guard.locked_update")
    scored.refresh_from_db()
    assert (scored.max_score, row(scored, "A.1").score) == (100, 80)
    assert loaded().version == 1


@pytest.mark.parametrize("mode", ["report", "off"])
def test_only_enforce_keeps_the_scores(client, scored, rules, mode):  # noqa: F811
    rules["library_locked"] = mode
    with capture_logs() as logs:
        assert update(client, "clamp").status_code == 200
    assert ("library_locked" in would_undo(logs)) is (mode == "report")
    assert row(scored, "A.1").score == 4


def test_a_locked_audit_is_no_obstacle_when_it_stays_the_same(client, domain):  # noqa: F811
    assert grouped(1, "L1", "L2").load() is None
    audit = audit_in(domain, selected_implementation_groups=["L1"])
    lock(audit)
    grouped(2, "L1")
    assert update(client).status_code == 200


# An update is done completely or not at all


@pytest.mark.parametrize(
    "step, call", [("update_reference_controls", 2), ("update_risk_matrices", 1)]
)
def test_an_update_that_breaks_off_leaves_nothing(
    client,  # noqa: F811
    domain,  # noqa: F811
    monkeypatch,
    step,
    call,
):
    load(1, requirement("A.1"), name="base")
    load(1, requirement("B.1"), name="top", needs=["base"])
    audit = audit_in(domain, "top")
    store(2, requirement("A.1"), requirement("A.2"), name="base")
    objects = {
        "framework": framework("top", requirement("B.1"), requirement("B.2")),
        "risk_matrices": [matrix()],
    }
    store(2, name="top", needs=["base"], objects=objects)
    # The library that is needed comes first and works. The second one breaks off.
    with monkeypatch.context() as patch:
        breaks_at(patch, m.LibraryUpdater, step, call)
        assert update(client, name="top").status_code == 422

    assert loaded("base").version == loaded("top").version == 1
    assert not m.RequirementNode.objects.filter(ref_id__in=("A.2", "B.2")).exists()
    assert audit.requirement_assessments.count() == 1
    assert update(client, name="top").status_code == 200
    assert loaded("base").version == loaded("top").version == 2


@pytest.mark.parametrize("mode", ["enforce", "report", "off"])
def test_a_refused_update_leaves_the_other_libraries_alone(client, rules, mode):  # noqa: F811
    rules["library_whole"] = mode
    load(1, requirement("A.1"), name="base")
    load(1, requirement("C.1"), name="second")
    load(1, requirement("B.1"), name="top", needs=["base", "second"])
    store(2, requirement("A.1"), requirement("A.2"), name="base")
    # The new version no longer names a library that it needed. Upstream says no to that.
    store(2, requirement("B.1"), name="top", needs=["base"])

    with capture_logs() as logs:
        assert update(client, name="top").status_code == 400

    assert loaded("top").version == 1
    stays = mode == "enforce"
    assert loaded("base").version == (1 if stays else 2)
    assert m.RequirementNode.objects.filter(ref_id="A.2").exists() is not stays
    assert ("library_whole" in would_undo(logs)) is (mode == "report")


def mapping(source, target):
    return {
        "requirement_mapping_sets": [
            {
                "urn": urn("req_mapping_set", "map"),
                "ref_id": "map",
                "name": "Map",
                "source_framework_urn": urn("framework", source),
                "target_framework_urn": urn("framework", target),
                "requirement_mappings": [
                    {
                        "source_requirement_urn": urn("req_node", f"test:{source}.1"),
                        "target_requirement_urn": urn("req_node", f"test:{target}.1"),
                        "relationship": "equal",
                    }
                ],
            }
        ]
    }


@pytest.mark.parametrize("mode", ["enforce", "report"])
def test_a_refused_mapping_is_not_a_success(client, rules, mode):  # noqa: F811
    rules["library_whole"] = mode
    for name in "one", "two", "three":
        load(1, requirement(f"{name}.1"), name=name)
    load(1, name="map", objects=mapping("one", "two"))
    # An earlier release kept mappings as records of their own, and they are still updated.
    m.RequirementMappingSet.objects.create(
        urn=urn("req_mapping_set", "map"),
        name="Map",
        library=loaded("map"),
        folder=Folder.get_root_folder(),
        source_framework=m.Framework.objects.get(urn=urn("framework", "one")),
        target_framework=m.Framework.objects.get(urn=urn("framework", "two")),
    )
    store(2, name="map", objects=mapping("one", "three"))

    with capture_logs() as logs:
        answer = update(client, name="map")

    if mode == "report":  # upstream forgets its own error
        assert answer.status_code == 200 and loaded("map").version == 2
        assert "library_whole" in would_undo(logs)
        return
    assert answer.status_code == 400, answer.content
    assert answer.json()["error"] == "invalidLibraryUpdate"
    assert loaded("map").version == 1


def test_a_load_that_breaks_off_leaves_nothing(monkeypatch):
    from library.utils import LibraryImporter

    store(1, requirement("A.1"), name="base")
    top = store(1, requirement("B.1"), name="top", needs=["base"])
    with monkeypatch.context() as patch:
        breaks_at(patch, LibraryImporter, "import_objects", 2)
        with pytest.raises(Broken):
            top.load()
    assert not is_loaded("base") and not is_loaded("top")
    top.refresh_from_db()
    assert top.load() is None
    assert is_loaded("base") and is_loaded("top")


def test_a_new_version_that_only_waits_is_not_reported(rules):
    """An upload of a newer version tries to load it. Nothing has begun, so nothing is undone."""
    load(1, requirement("A.1"))
    waiting = store(2, requirement("A.1"), requirement("A.2"))
    rules["library_whole"] = "report"
    with capture_logs() as logs:
        assert waiting.load() == "This library has already been loaded."
    assert would_undo(logs) == set()


def test_the_modes_of_the_rule_for_the_preview(client, rules):  # noqa: F811
    """On enforce an update is refused, on report it is written to the log."""
    load(1, requirement("A.1"))
    store(2, requirement("A.1"), requirement("A.2"))
    rules["library_confirm"] = "enforce"
    answer = update(client)
    assert answer.status_code == 409
    assert answer.json()["code"] == "guard.preview_first"
    assert loaded().version == 1
    rules["library_confirm"] = "report"
    with capture_logs() as logs:
        assert update(client).status_code == 200
    assert would_undo(logs) == {"library_confirm"}
    assert loaded().version == 2


# The levels follow the risk matrix


def matrix(*grid, size=2):
    names = [
        {
            "id": n,
            "abbreviation": f"L{n}",
            "name": f"Level {n}",
            "description": "",
            "hexcolor": "#FFFFFF",
        }
        for n in range(3)
    ]
    return {
        "urn": urn("matrix", "grid"),
        "ref_id": "grid",
        "name": "Grid",
        "description": "For tests",
        "probability": names[:size],
        "impact": names[:size],
        "risk": names,
        "grid": [list(line) for line in grid] or [[0, 1], [1, 2]],
    }


def store_matrix(version, *grid, **more):
    objects = {"risk_matrices": [matrix(*grid, **more)]}
    return store(version, name="grid", objects=objects)


def risks_in(folder, *ratings, **more):
    assessment = m.RiskAssessment.objects.create(
        name="Risks",
        folder=folder,
        risk_matrix=m.RiskMatrix.objects.get(urn=urn("matrix", "grid")),
        **more,
    )
    for number, (chance, impact) in enumerate(ratings):
        m.RiskScenario.objects.create(
            name=f"Risk {number}",
            risk_assessment=assessment,
            current_proba=chance,
            current_impact=impact,
        )
    return assessment


def levels(assessment):
    rows = assessment.risk_scenarios.order_by("name")
    return list(rows.values_list("inherent_level", "current_level", "residual_level"))


def analysis_in(folder, impact=-1):
    """An impact analysis with one asset and one threshold."""
    analysis = BusinessImpactAnalysis.objects.create(
        name="BIA", folder=folder, risk_matrix=m.RiskMatrix.objects.get()
    )
    asset = m.Asset.objects.create(name="Asset", folder=folder)
    part = AssetAssessment.objects.create(bia=analysis, folder=folder, asset=asset)
    value = EscalationThreshold.objects.create(
        asset_assessment=part, folder=folder, point_in_time=60, quali_impact=impact
    )
    return [analysis, part, value]


def test_the_levels_are_calculated_again(client, domain):  # noqa: F811
    assert store_matrix(1).load() is None
    assessment = risks_in(domain, (0, 0), (1, 1), (-1, -1))
    assert levels(assessment) == [(-1, 0, -1), (-1, 2, -1), (-1, -1, -1)]
    store_matrix(2, (0, 0), (0, 1))

    assert update(client, name="grid").status_code == 200

    assert levels(assessment) == [(-1, 0, -1), (-1, 1, -1), (-1, -1, -1)]


def test_a_locked_assessment_keeps_its_levels(client, domain):  # noqa: F811
    assert store_matrix(1).load() is None
    assessment = risks_in(domain, (1, 1))
    lock(assessment)
    store_matrix(2, (0, 0), (0, 1))

    answer = update(client, name="grid")

    words = "1 risk in a locked risk assessment", "Unlock the assessment first"
    assert_refused(answer, *words, code="guard.locked_levels")
    assert loaded("grid").version == 1
    assert levels(assessment) == [(-1, 2, -1)]


def test_a_lock_without_a_new_level_is_no_obstacle(client, domain):  # noqa: F811
    assert store_matrix(1).load() is None
    lock(risks_in(domain, (0, 0)))
    store_matrix(2, (0, 0), (0, 1))
    assert update(client, name="grid").status_code == 200


def test_a_smaller_matrix_loses_no_rating(client, domain):  # noqa: F811
    assert store_matrix(1).load() is None
    assessment = risks_in(domain, (1, 1))
    analysis = analysis_in(domain, impact=1)
    store_matrix(2, (0,), size=1)

    # One reason after the other. Each of them alone is enough.
    for gone, record in ("1 risk in", assessment), ("1 threshold of", analysis[0]):
        answer = update(client, name="grid")
        assert_refused(answer, gone, "no longer exists", code="guard.level_gone")
        assert loaded("grid").version == 1
        record.delete()
    assert update(client, name="grid").status_code == 200


def study_in(folder, **more):
    from ebios_rm.models import EbiosRMStudy

    return EbiosRMStudy.objects.create(
        name="Study", folder=folder, risk_matrix=m.RiskMatrix.objects.get(), **more
    )


def rated(study, place):
    """A study with one rating at the given place, on the second level of the matrix."""
    from core.models import Terminology
    from ebios_rm import models as e

    if place == "gravity":
        return e.FearedEvent.objects.create(name="E", ebios_rm_study=study, gravity=1)
    paths = Terminology.FieldPath.ROTO_RISK_ORIGIN
    couple = e.RoTo.objects.create(
        ebios_rm_study=study,
        target_objective="Aim",
        risk_origin=Terminology.objects.filter(field_path=paths).first(),
    )
    forced = 1 if place == "gravity_forced" else None
    strategic = e.StrategicScenario.objects.create(
        name="S", ebios_rm_study=study, ro_to_couple=couple, gravity_forced=forced
    )
    if place == "gravity_forced":
        return strategic
    path = e.AttackPath.objects.create(
        name="P", ebios_rm_study=study, strategic_scenario=strategic
    )
    rating = 1 if place == "likelihood" else -1
    scenario = e.OperationalScenario.objects.create(
        ebios_rm_study=study, attack_path=path, likelihood=rating
    )
    if place == "likelihood":
        return scenario
    mode = e.OperatingMode.objects.create(name="M", operational_scenario=scenario)
    return e.KillChain.objects.create(
        operating_mode=mode,
        elementary_action=e.ElementaryAction.objects.create(
            name="A", folder=study.folder
        ),
        **{place: 1},
    )


@pytest.mark.parametrize(
    "place",
    [
        "gravity",
        "gravity_forced",
        "likelihood",
        "success_probability",
        "technical_difficulty",
    ],
)
def test_a_smaller_matrix_loses_no_rating_of_a_study(client, domain, place):  # noqa: F811
    assert store_matrix(1).load() is None
    rating = rated(study_in(domain, quotation_method="manual"), place)
    assert getattr(rating, place) == 1
    store_matrix(2, (0,), size=1)

    answer = update(client, name="grid")

    assert_refused(answer, "1 EBIOS RM risk study with", code="guard.level_gone")
    assert loaded("grid").version == 1
    if place == "gravity":
        assert client.get("/api/ebios-rm/feared-events/").status_code == 200
    # A study that fits into the smaller matrix is no obstacle.
    type(rating).objects.filter(pk=rating.pk).update(**{place: 0})
    assert update(client, name="grid").status_code == 200


def test_a_risk_tolerance_keeps_its_level(client, domain):  # noqa: F811
    assert store_matrix(1).load() is None
    assessment = risks_in(domain, risk_tolerance=2)
    smaller = matrix((0, 1), (1, 1))
    smaller["risk"] = smaller["risk"][:2]
    store(2, name="grid", objects={"risk_matrices": [smaller]})

    answer = update(client, name="grid")

    assert_refused(answer, "risk tolerance", code="guard.level_gone")
    m.RiskAssessment.objects.filter(pk=assessment.pk).update(risk_tolerance=1)
    assert update(client, name="grid").status_code == 200


# Imports


def names_of(model):
    return set(model.objects.values_list("name", flat=True))


def assets(*names):
    return [{"name": name, "type": "PR", "description": "x"} for name in names]


def test_one_refused_row_undoes_the_file(client, domain):  # noqa: F811
    m.Asset.objects.create(name="Second", folder=domain)
    answer = load_file(client, domain, "Asset", assets("First", "Second"), "stop")

    assert names_of(m.Asset) == {"Second"}
    found = results_of(answer)
    assert (found["created"], found["successful"], found["failed"]) == (0, 0, 1)
    body = answer.json()
    assert body["code"] == "guard.import_undone"
    assert "Nothing was imported. 1 row could not be saved." in body["detail"]
    # The screen shows this list, so the sentence stands on top of it.
    assert found["errors"][0]["error"] == body["detail"]
    assert found["errors"][1]["error"] == "Record already exists"


def test_a_good_file_is_imported(client, domain):  # noqa: F811
    answer = load_file(client, domain, "Asset", assets("First", "Second"))
    assert results_of(answer)["created"] == 2
    assert "code" not in answer.json()
    assert names_of(m.Asset) == {"First", "Second"}


def test_a_skipped_row_is_no_error(client, domain):  # noqa: F811
    m.Asset.objects.create(name="Second", folder=domain)
    answer = load_file(client, domain, "Asset", assets("First", "Second"), "skip")
    assert results_of(answer)["skipped"] == 1
    assert names_of(m.Asset) == {"First", "Second"}


def test_an_import_that_breaks_off_leaves_nothing(client, domain, monkeypatch):  # noqa: F811
    from data_wizard.views import AssetRecordConsumer

    breaks_at(monkeypatch, AssetRecordConsumer, "_write_record", 3)
    answer = load_file(client, domain, "Asset", assets("One", "Two", "Three", "Four"))
    assert answer.status_code == 400
    assert answer.json()["code"] == "guard.import_undone"
    assert names_of(m.Asset) == set()


def test_a_database_error_that_nobody_reports_is_no_success(
    client,  # noqa: F811
    domain,  # noqa: F811
    monkeypatch,
):
    from django.db import DatabaseError, transaction

    from data_wizard.views import AssetRecordConsumer

    def writes_and_hides(consumer, data, instance=None):
        m.Asset.objects.create(name=data["name"], folder=domain)
        try:
            with transaction.mark_for_rollback_on_error():
                raise DatabaseError("lost")
        except DatabaseError:
            return None

    monkeypatch.setattr(AssetRecordConsumer, "_write_record", writes_and_hides)
    answer = load_file(client, domain, "Asset", assets("One"))
    assert answer.json()["code"] == "guard.import_undone"
    assert names_of(m.Asset) == set()


def test_the_import_page_undoes_the_file_too(client, domain, other):  # noqa: F811
    Entity.objects.create(name="Vendor", ref_id="V1", folder=domain)
    rows = [{"ref_id": "V2", "name": "New"}, {"ref_id": "V1", "name": "Vendor"}]
    before = names_of(Entity)
    # The second row would move a record, and guard/policy/records.py refuses that.
    answer = mapped_import(client, other, "TPRM", "Entities", rows)
    assert answer.status_code == 200, answer.content
    assert answer.json()["code"] == "guard.import_undone"
    found = answer.json()["steps"][0]["results"]["entities"]
    assert found["successful"] == 0 and found["failed"] == 1
    assert "Nothing was imported. 1 row" in found["errors"][0]["error"]
    assert "guard.import_move" in found["errors"][1]["error"]
    assert names_of(Entity) == before


def test_a_trial_stays_a_trial(client, domain):  # noqa: F811
    rows = [{"ref_id": "V1", "name": "Vendor"}]
    before = names_of(Entity)
    answer = mapped_import(client, domain, "TPRM", "Entities", rows, dry_run=True)
    assert answer.json()["steps"][0]["results"]["entities"]["successful"] == 1
    assert "code" not in answer.json()
    assert names_of(Entity) == before


def test_a_study_with_an_error_is_not_half_imported(client, domain, monkeypatch):  # noqa: F811
    """These importers make many records one after the other and collect the errors."""
    from data_wizard.views import LoadFileView

    def importer(view, request, file, folder_id, matrix_id, on_conflict):
        asset = m.Asset.objects.create(name="Of the study", folder_id=folder_id)
        return {
            "successful": 1,
            "failed": 0,
            "errors": [{"asset": "Second", "error": "No"}],
            "details": {"study": str(asset.pk), "assets_created": 1},
        }

    monkeypatch.setattr(LoadFileView, "_process_ebios_rm_study_arm", importer)
    answer = load_file(client, domain, "EbiosRMStudyARM", assets("x"))
    found = results_of(answer)
    assert found["details"] == {"study": None, "assets_created": 0}
    assert found["successful"] == 0
    assert answer.json()["code"] == "guard.import_undone"
    assert names_of(m.Asset) == set()


def test_a_file_that_nobody_can_read_keeps_its_own_reason(client, domain):  # noqa: F811
    rows = [{"no_such_column": "x"}]
    answer = mapped_import(client, domain, "TPRM", "Entities", rows)
    assert answer.status_code == 400
    assert answer.json()["error"] == "invalidMapping"
    assert "UnknownColumns" in answer.json()["detail"]


# Mails and background jobs


@pytest.mark.parametrize("ends", ["kept", "undone", "broken"])
def test_mails_wait_for_the_end(ends, jobs, django_capture_on_commit_callbacks):
    from core.tasks import send_notification_email

    mails = []

    class Connection:
        def send_messages(self, messages):
            mails.extend(messages)
            return len(messages)

    def work():
        with whole():
            m.Threat.objects.create(name="T", folder=Folder.get_root_folder())
            send_notification_email("Subject", "Text", "a@example.test")
            mailer.send("Subject", "Text", "a@example.test", connection=Connection())
            assert not jobs and not mails
            if ends == "broken":
                raise Broken
            if ends == "undone":
                undo()

    with django_capture_on_commit_callbacks(execute=True):
        try:
            work()
        except Broken:
            assert ends == "broken"
    expected = 1 if ends == "kept" else 0
    assert len(jobs) == len(mails) == expected
    assert m.Threat.objects.filter(name="T").count() == expected


def run_what_waits(monkeypatch):
    """What waits for the end of the transaction runs as in real life, with its errors."""
    with monkeypatch.context() as patch:
        patch.setattr(connection, "validate_no_atomic_block", lambda: None)
        connection.run_and_clear_commit_hooks()


def test_a_queue_that_fails_does_not_undo_a_success(client, domain, monkeypatch):  # noqa: F811
    from core.tasks import send_notification_email
    from data_wizard.views import AssetRecordConsumer

    asked = []

    def full(*args):
        asked.append(1)
        raise OperationalError("database or disk is full")

    monkeypatch.setattr(HUEY.storage, "enqueue", full)
    real = AssetRecordConsumer._write_record

    def with_a_job(*args, **kwargs):
        send_notification_email("Subject", "Text", "a@example.test")
        return real(*args, **kwargs)

    monkeypatch.setattr(AssetRecordConsumer, "_write_record", with_a_job)
    answer = load_file(client, domain, "Asset", assets("First", "Second"))
    assert results_of(answer)["created"] == 2
    run_what_waits(monkeypatch)
    # The first failure does not keep the second job away.
    assert len(asked) == 2


def test_other_jobs_do_not_wait(jobs):
    from core.tasks import send_notification_email

    send_notification_email("Subject", "Text", "a@example.test")
    assert len(jobs) == 1


# Moves


def move(client, record, folder, kind):  # noqa: F811
    address = f"/api/{kind}/{record.pk}/"
    return client.patch(address, {"folder": str(folder.pk)}, format="json")


def full_audit(folder):
    load(1, requirement("A.1", question("Q1", "Yes", "No")), requirement("A.2"))
    audit = audit_in(folder)
    answer = choose(audit, "Q1", "Yes")
    file = answer.attachments.create(
        file=ContentFile(b"x", name="x.txt"), filename="x.txt", folder=folder
    )
    part = row(audit, "A.1")
    comment = part.comments.create(body="Why?", folder=folder)
    assignment = m.RequirementAssignment.objects.create(
        compliance_assessment=audit, folder=folder
    )
    event = m.RequirementAssignmentEvent.objects.create(
        assignment=assignment, folder=folder, event_type="draft"
    )
    return audit, [part, row(audit, "A.2"), answer, file, comment, assignment, event]


def homes(rows):
    for one in rows:
        one.refresh_from_db()
    return {type(one).__name__: one.folder for one in rows}


def test_an_audit_takes_its_parts_along(client, domain, other):  # noqa: F811
    audit, parts = full_audit(domain)
    assert set(homes([audit, *parts]).values()) == {domain}
    answer = move(client, audit, other, "compliance-assessments")
    assert answer.status_code == 200, answer.content
    assert homes([audit, *parts]) == dict.fromkeys(homes([audit, *parts]), other)
    assert row(audit, "A.1").result == "compliant"


def test_a_part_that_lives_elsewhere_stays_there(client, domain, other):  # noqa: F811
    third = Folder.objects.create(name="Third", parent_folder=Folder.get_root_folder())
    audit, parts = full_audit(domain)
    comment = parts[4]
    m.Comment.objects.filter(pk=comment.pk).update(folder=third)
    assert move(client, audit, other, "compliance-assessments").status_code == 200
    assert homes([comment]) == {"Comment": third}


def test_a_move_that_breaks_off_moves_nothing(client, domain, other, monkeypatch):  # noqa: F811
    from core import utils

    audit, parts = full_audit(domain)
    with monkeypatch.context() as patch:
        breaks_at(patch, utils, "bulk_update_with_log", 3)
        answer = move(client, audit, other, "compliance-assessments")
        assert answer.status_code == 400
    assert set(homes([audit, *parts]).values()) == {domain}


def test_an_impact_analysis_takes_its_parts_along(domain, other):  # noqa: F811
    assert store_matrix(1).load() is None
    rows = analysis_in(domain)
    # Not through the API: guard/profile.py leaves this module off.
    rows[0].folder = other
    rows[0].save()
    assert set(homes(rows).values()) == {other}


def test_a_control_takes_its_comments_along(client, domain, other):  # noqa: F811
    control = m.AppliedControl.objects.create(name="Control", folder=domain)
    comment = control.comments.create(body="Why?", folder=domain)
    assert move(client, control, other, "applied-controls").status_code == 200
    assert homes([control, comment])["Comment"] == other


@pytest.mark.parametrize("mode", ["off", "report", "enforce"])
def test_comments_stay_in_the_domain_when_a_supplier_gets_the_audit(
    client,  # noqa: F811
    domain,  # noqa: F811
    rules,
    mode,
):
    rules["move_whole"] = mode
    audit, parts = full_audit(domain)
    comment = parts[4]
    assessment = EntityAssessment.objects.create(
        name="Check",
        entity=Entity.objects.create(name="Vendor", folder=domain),
        folder=domain,
        perimeter=m.Perimeter.objects.create(name="Perimeter", folder=domain),
    )
    address = f"/api/entity-assessments/{assessment.pk}/"
    with capture_logs() as logs:
        answer = client.patch(address, {"link_audit": str(audit.pk)}, format="json")
    assert answer.status_code == 200, answer.content
    audit.refresh_from_db()
    assert audit.folder.content_type == Folder.ContentType.ENCLAVE
    # The app itself hands over the answers. The comments are the domain's own.
    assert homes(parts[:3]) == dict.fromkeys(homes(parts[:3]), audit.folder)
    assert homes([comment]) == {"Comment": domain}
    assert "core.Comment" not in {e.get("kind") for e in logs}


def batch_move(client, rows, folder):  # noqa: F811
    body = {
        "action": "change_folder",
        "ids": [str(one.pk) for one in rows],
        "value": str(folder.pk),
    }
    return client.post("/api/applied-controls/batch-action/", body, format="json")


def test_a_batch_moves_all_or_none(client, domain, other):  # noqa: F811
    controls = [
        m.AppliedControl.objects.create(name=f"C{n}", folder=domain) for n in range(3)
    ]
    # The name is taken in the other domain, so the second one cannot go there.
    taken = m.AppliedControl.objects.create(name="C1", folder=other)

    body = batch_move(client, controls, other).json()

    assert body["succeeded"] == [] and len(body["failed"]) == 3
    assert body["code"] == "guard.move_undone"
    assert "1 record could not be moved" in body["detail"]
    for control in controls:
        control.refresh_from_db()
        assert control.folder == domain

    taken.delete()
    assert len(batch_move(client, controls, other).json()["succeeded"]) == 3


OTHER_APPS = ("automation", "chat", "global_settings", "iam", "integrations")


def test_every_part_has_its_place():
    """A new kind of record of upstream that belongs to another one has to be put in
    moves.PARTS, or here with a reason."""
    elsewhere = {
        # Upstream moves these itself.
        "core.RequirementAssessment": {"compliance_assessment"},
        "core.RiskScenario": {"risk_assessment"},
        "crq.QuantitativeRiskScenario": {"quantitative_risk_study"},
        "crq.QuantitativeRiskHypothesis": {"quantitative_risk_scenario"},
        "metrology.CustomMetricSample": {"metric_instance"},
        "pmbok.ResponsibilityMatrixActivity": {"matrix"},
        "pmbok.ResponsibilityMatrixActor": {"matrix"},
        "pmbok.ResponsibilityAssignment": {"activity"},
        "threat_modeling.ThreatModelNode": {"threat_model"},
        "threat_modeling.ThreatModelEdge": {"threat_model", "source", "target"},
        # Lives with its other end, or has a domain of its own.
        "core.RiskAssessment": {"ebios_rm_study"},
        "core.AssetClass": {"parent"},
        "tprm.EntityAssessment": {"entity"},
        "ebios_rm.Stakeholder": {"entity"},
        "resilience.AssetAssessment": {"asset"},
        "metrology.DashboardWidget": {"metric_instance"},
        # The catalogue does not move.
        "sec_intel.Tactic": {"catalog"},
        "threat_modeling.ThreatModelNode.technique": set(),
    }
    ways: dict[str, set[str]] = {}
    for parts in moves.PARTS.values():
        for label, way in parts.items():
            ways.setdefault(label, set()).add(way.split("__")[0])
    missing = []
    for model in apps.get_models():
        label = model._meta.label
        # The modules of these are off, or they are not records of a domain.
        if model._meta.app_label in OTHER_APPS:
            continue
        for field in records.homes(model) if has_a_domain(model) else ():
            known = ways.get(label, set()) | elsewhere.get(label, set())
            if (
                field.related_model is not Folder
                and has_a_domain(field.related_model)
                and field.name not in known
                and f"{label}.{field.name}" not in elsewhere
            ):
                # A step between two parts of the same record goes along with both.
                if field.related_model._meta.label not in ways:
                    missing.append(f"{label}.{field.name}")
    assert missing == []


def has_a_domain(model):
    return any(
        field.name == "folder" and field.related_model is Folder
        for field in model._meta.concrete_fields
    )


def test_a_way_that_upstream_has_changed_stops_the_start(monkeypatch):
    parts = {"core.Comment": "no_such_field"}
    monkeypatch.setitem(moves.PARTS, "core.AppliedControl", parts)
    with pytest.raises(FieldError, match="no_such_field"):
        moves.connect()


# Copies


def test_a_copy_that_breaks_off_leaves_nothing(client, domain, other, monkeypatch):  # noqa: F811
    assert store_matrix(1).load() is None
    assessment = risks_in(domain, (0, 0), (1, 1), (0, 1))
    address = f"/api/risk-assessments/{assessment.pk}/duplicate/"
    body = {"name": "Copy", "version": "1", "folder": str(other.pk)}
    with monkeypatch.context() as patch:
        breaks_at(patch, m.RiskScenario, "save", 4)
        with pytest.raises(Broken):
            client.post(address, body, format="json")
    assert m.RiskAssessment.objects.count() == 1
    assert m.RiskScenario.objects.count() == 3

    answer = client.post(address, body, format="json")
    assert answer.status_code == 200, answer.content
    assert m.RiskAssessment.objects.get(name="Copy").risk_scenarios.count() == 3


def test_a_copy_of_a_control_is_whole(client, domain, other, monkeypatch):  # noqa: F811
    from core import views

    control = m.AppliedControl.objects.create(name="Control", folder=domain)
    control.evidences.add(m.Evidence.objects.create(name="Evidence", folder=domain))
    address = f"/api/applied-controls/{control.pk}/duplicate/"
    body = {
        "name": "Copy",
        "description": "",
        "folder": str(other.pk),
        "duplicate_evidences": True,
    }
    with monkeypatch.context() as patch:
        breaks_at(patch, views, "duplicate_related_objects", 1)
        with pytest.raises(Broken):
            client.post(address, body, format="json")
    assert names_of(m.AppliedControl) == {"Control"}
    assert client.post(address, body, format="json").status_code == 200


def test_a_sync_with_a_study_that_breaks_off_leaves_nothing(
    client,  # noqa: F811
    domain,  # noqa: F811
    monkeypatch,
):
    from ebios_rm.models import FearedEvent

    assert store_matrix(1).load() is None
    study = study_in(domain)
    for number in range(4):
        FearedEvent.objects.create(
            name=f"Event {number}", ebios_rm_study=study, is_selected=True
        )
    assessment = risks_in(domain, ebios_rm_study=study)
    address = f"/api/risk-assessments/{assessment.pk}/sync_from_ebios_rm/"
    with monkeypatch.context() as patch:
        breaks_at(patch, m.RiskScenario, "save", 3)
        with pytest.raises(Broken):
            client.post(address, {}, format="json")
    assert assessment.risk_scenarios.count() == 0

    answer = client.post(address, {}, format="json")
    assert answer.status_code == 200, answer.content
    assert answer.json()["created"] == assessment.risk_scenarios.count() == 4


def test_every_copy_of_upstream_is_covered():
    from core.views import BaseModelViewSet

    def below(cls):
        for sub in cls.__subclasses__():
            yield sub
            yield from below(sub)

    found = {
        (view.__module__, f"{view.__name__}.duplicate")
        for view in below(BaseModelViewSet)
        if "duplicate" in vars(view)
    }
    assert found == {copy for copy in copies.COPIES if copy[1].endswith(".duplicate")}


# The modes


@pytest.mark.parametrize("mode", ["report", "off"])
def test_in_report_mode_and_off_nothing_changes(client, domain, other, rules, mode):  # noqa: F811
    rules.update(dict.fromkeys(rules, mode))
    with capture_logs() as logs:
        m.Asset.objects.create(name="Second", folder=domain)
        answer = load_file(client, domain, "Asset", assets("First", "Second"), "stop")
        assert results_of(answer)["created"] == 1 and "code" not in answer.json()
        assert names_of(m.Asset) == {"First", "Second"}

        control = m.AppliedControl.objects.create(name="Control", folder=domain)
        comment = control.comments.create(body="Why?", folder=domain)
        assert move(client, control, other, "applied-controls").status_code == 200
        assert homes([comment]) == {"Comment": domain}

        taken = [
            m.AppliedControl.objects.create(name="Taken", folder=where)
            for where in (domain, other)
        ]
        free = m.AppliedControl.objects.create(name="Free", folder=domain)
        body = batch_move(client, [taken[0], free], other).json()
        assert len(body["succeeded"]) == len(body["failed"]) == 1

        assert store_matrix(1).load() is None
        assessment = risks_in(domain, (1, 1))
        store_matrix(2, (0, 0), (0, 1))
        assert update(client, name="grid").status_code == 200
        assert levels(assessment) == [(-1, 2, -1)]
    said = {"import_whole", "move_whole", "library_levels", "library_confirm"}
    assert would_undo(logs) == (said if mode == "report" else set())


def test_a_copy_in_report_mode_stays_as_upstream_makes_it(
    client,  # noqa: F811
    domain,  # noqa: F811
    other,  # noqa: F811
    monkeypatch,
    rules,
):
    rules["copy_whole"] = "report"
    assert store_matrix(1).load() is None
    assessment = risks_in(domain, (0, 0), (1, 1))
    address = f"/api/risk-assessments/{assessment.pk}/duplicate/"
    body = {"name": "Copy", "version": "1", "folder": str(other.pk)}
    breaks_at(monkeypatch, m.RiskScenario, "save", 2)
    with pytest.raises(Broken):
        client.post(address, body, format="json")
    assert m.RiskAssessment.objects.filter(name="Copy").exists()


def test_an_unknown_mode_means_enforce(client, domain, rules):  # noqa: F811
    rules["import_whole"] = "on"
    m.Asset.objects.create(name="Second", folder=domain)
    load_file(client, domain, "Asset", assets("First", "Second"), "stop")
    assert names_of(m.Asset) == {"Second"}


def test_connecting_twice_changes_nothing():
    before = m.LoadedLibrary.update, m.StoredLibrary.load, HUEY.enqueue, mailer.send
    services.connect()
    records.connect()
    after = m.LoadedLibrary.update, m.StoredLibrary.load, HUEY.enqueue, mailer.send
    assert after == before
