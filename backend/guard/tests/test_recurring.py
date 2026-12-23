"""Recurring tasks go on by themselves, and nobody gets a pile of old occurrences."""

from datetime import datetime, time, timedelta

import pytest
from auditlog.models import LogEntry
from dateutil.relativedelta import relativedelta
from django.utils import timezone
from django.utils.module_loading import autodiscover_modules
from huey.contrib.djhuey import HUEY
from rest_framework.test import APIClient

from core import models as m
from iam.models import User, UserGroup

pytestmark = pytest.mark.django_db

DAILY = {"frequency": "DAILY", "interval": 1}
WEEKLY = {"frequency": "WEEKLY", "interval": 1}
MONTHLY = {"frequency": "MONTHLY", "interval": 1}
YEARLY = {"frequency": "YEARLY", "interval": 1}


@pytest.fixture
def today():
    return timezone.localdate()


def recurring(start, schedule, **fields):
    return m.TaskTemplate.objects.create(
        name=fields.pop("name", "Review"),
        folder=m.Folder.get_root_folder(),
        is_recurrent=True,
        task_date=start,
        schedule=schedule,
        **fields,
    )


def occurrence(task, day, **fields):
    return m.TaskNode.objects.create(
        task_template=task,
        folder=task.folder,
        **{"due_date": day, "scheduled_date": day, **fields},
    )


def stopped(today, days_ago=60):
    """A daily task whose last occurrence was some time ago."""
    start = today - timedelta(days=days_ago + 2)
    task = recurring(start, DAILY)
    for n in range(3):
        occurrence(task, start + timedelta(days=n), status="completed")
    return task


def dates(task, **where):
    nodes = m.TaskNode.objects.filter(task_template=task, **where)
    return list(nodes.order_by("due_date").values_list("due_date", flat=True))


@pytest.fixture(autouse=True)
def one_connection(monkeypatch):
    """A job closes its connection at the end. The test database lives in that connection."""
    monkeypatch.setattr("huey.contrib.djhuey.close_old_connections", lambda: None)


def the_worker_runs_its_plan():
    """What the worker does each quarter of an hour: the plan says it is time, it goes into the
    queue, comes out and is executed."""
    autodiscover_modules("tasks")  # as run_huey does
    now = timezone.now().replace(minute=15, second=0, microsecond=0, tzinfo=None)
    HUEY.flush()
    try:
        due = [
            job
            for job in HUEY.read_periodic(now)
            if type(job).__module__.startswith("guard.")
        ]
        for job in due:
            HUEY.enqueue(job)
            HUEY.execute(HUEY.dequeue())
        return len(due)
    finally:
        HUEY.flush()


@pytest.fixture
def web():
    admin = User.objects.create_superuser("tasks@tests.com", is_published=True)
    admin.user_groups.add(UserGroup.objects.get(name="BI-UG-ADM"))
    client = APIClient()
    client.force_authenticate(admin)
    return client


# Going on


def test_a_stopped_task_goes_on_with_one_overdue_occurrence(today):
    task = stopped(today)

    assert the_worker_runs_its_plan() == 1

    assert dates(task, due_date__gte=today) == [
        today + timedelta(days=n) for n in range(54)
    ]
    assert dates(task, due_date__lt=today, status="pending") == [
        today - timedelta(days=1)
    ]
    assert len(dates(task, status="completed")) == 3


def test_a_second_run_changes_nothing(today):
    task = stopped(today)
    the_worker_runs_its_plan()
    before = list(m.TaskNode.objects.order_by("pk").values())

    the_worker_runs_its_plan()

    assert list(m.TaskNode.objects.order_by("pk").values()) == before
    assert dates(task)


def test_a_running_task_gets_its_next_days_only(today):
    task = recurring(today - timedelta(days=5), DAILY)
    for n in range(-5, 40):
        occurrence(task, today + timedelta(days=n))

    the_worker_runs_its_plan()

    assert dates(task) == [today + timedelta(days=n) for n in range(-5, 54)]


def test_a_gap_between_later_occurrences_is_filled(today):
    """Looking at a later month in the calendar makes the occurrences of that month."""
    task = recurring(today, WEEKLY)
    occurrence(task, today)
    occurrence(task, today + timedelta(weeks=9))

    the_worker_runs_its_plan()

    found = dates(task)
    assert found == [today + timedelta(weeks=n) for n in range(len(found))]
    assert len(found) >= 52


def test_a_task_of_every_three_years_gets_its_next_date(today):
    task = recurring(
        today - relativedelta(years=2), {"frequency": "YEARLY", "interval": 3}
    )
    occurrence(task, task.task_date, status="completed")

    the_worker_runs_its_plan()

    assert dates(task, status="pending") == [task.task_date + relativedelta(years=3)]


def test_a_task_from_a_journey_or_an_import_gets_occurrences(today):
    """These are made without a start date."""
    task = recurring(None, MONTHLY)

    the_worker_runs_its_plan()

    task.refresh_from_db()
    assert task.task_date == today
    assert dates(task)[:2] == [today, today + relativedelta(months=1)]
    assert len(dates(task)) == 13


def test_without_a_start_date_the_first_occurrence_counts(today):
    """The plan stays the same, whatever the day of the visit is."""
    first = today - timedelta(days=3)
    task = recurring(None, WEEKLY)
    occurrence(task, first)

    the_worker_runs_its_plan()

    task.refresh_from_db()
    assert task.task_date == first
    assert {day.weekday() for day in dates(task)} == {first.weekday()}


@pytest.mark.parametrize(
    "why, fields, schedule",
    [
        ("switched off", {"enabled": False}, {}),
        ("ended by date", {}, {"end_date": True}),
        ("ended by number", {}, {"occurrences": 3}),
    ],
)
def test_a_task_that_has_ended_stays_ended(today, why, fields, schedule):
    if "end_date" in schedule:
        schedule = {"end_date": str(today - timedelta(days=60))}
    start = today - timedelta(days=62)
    task = recurring(start, {**DAILY, **schedule}, **fields)
    for n in range(3):
        occurrence(task, start + timedelta(days=n))

    the_worker_runs_its_plan()

    assert len(dates(task)) == 3


def test_a_moved_occurrence_is_not_made_again(today):
    task = recurring(today, WEEKLY)
    slot = today + timedelta(weeks=1)
    occurrence(task, slot + timedelta(days=2), scheduled_date=slot)

    the_worker_runs_its_plan()

    assert slot not in dates(task)
    assert dates(task, scheduled_date=slot) == [slot + timedelta(days=2)]


def test_one_broken_task_does_not_stop_the_others(today):
    broken = recurring(today, DAILY, name="Broken")
    m.TaskTemplate.objects.filter(pk=broken.pk).update(
        schedule={**DAILY, "end_date": "soon"}
    )
    good = recurring(today, DAILY, name="Good")

    the_worker_runs_its_plan()

    assert dates(broken) == []
    assert len(dates(good)) == 54


def test_a_date_that_comes_after_the_plan_ends_counts_as_a_next_date(today):
    """Nothing is planned more than two years ahead. This task goes on after that."""
    start = today - relativedelta(years=3) - timedelta(days=30)
    task = recurring(start, {"frequency": "YEARLY", "interval": 3})
    occurrence(task, start, status="completed")

    the_worker_runs_its_plan()

    assert dates(task, status="pending") == [start + relativedelta(years=3)]


@pytest.mark.parametrize("last", [{"occurrences": 3}, {"end_date": True}])
def test_what_somebody_deleted_of_an_ended_task_stays_deleted(web, today, last):
    start = today - timedelta(days=62)
    if "end_date" in last:
        last = {"end_date": str(start + timedelta(days=2))}
    task = recurring(start, {**DAILY, **last})
    for n in range(3):
        occurrence(task, start + timedelta(days=n))
    delete(web, task, start + timedelta(days=2))

    the_worker_runs_its_plan()

    assert dates(task) == [start, start + timedelta(days=1)]


def test_a_task_that_stopped_before_its_end_date_gets_nothing_after_it(today):
    end = {"end_date": str(today - timedelta(days=10))}
    task = recurring(today - timedelta(days=62), {**DAILY, **end})
    occurrence(task, task.task_date, status="completed")

    the_worker_runs_its_plan()

    assert dates(task, status="pending") == []


def test_a_later_date_does_not_hide_the_missed_one(today):
    """Somebody looked at that month in the calendar, some time ago."""
    task = stopped(today)
    occurrence(task, today + timedelta(days=3))

    the_worker_runs_its_plan()

    assert dates(task, due_date__lt=today, status="pending") == [
        today - timedelta(days=1)
    ]


# What the pages do


def open_the_form(web, task, today):
    return web.get(f"/api/task-templates/{task.pk}/object/")


def save_the_form(web, task, today):
    return web.patch(f"/api/task-templates/{task.pk}/", {"name": "N"}, format="json")


def look_at_the_calendar(web, task, today):
    start, end = today - timedelta(days=30), today + timedelta(days=5)
    return web.get(f"/api/task-templates/calendar/{start}/{end}/")


@pytest.mark.parametrize("visit", [open_the_form, save_the_form, look_at_the_calendar])
def test_a_page_does_not_fill_the_past(web, today, visit):
    task = stopped(today)
    the_worker_runs_its_plan()

    assert visit(web, task, today).status_code == 200

    assert dates(task, due_date__lt=today, status="pending") == [
        today - timedelta(days=1)
    ]
    assert len(dates(task, status="completed")) == 3
    assert len(dates(task, due_date__gte=today)) == 54


@pytest.mark.parametrize("visit", [open_the_form, save_the_form, look_at_the_calendar])
def test_a_page_before_the_worker_gives_the_same_overdue_one(web, today, visit):
    task = stopped(today)
    overdue = {"due_date__lt": today, "status": "pending"}

    assert visit(web, task, today).status_code == 200
    assert dates(task, **overdue) == [today - timedelta(days=1)]

    the_worker_runs_its_plan()
    assert dates(task, **overdue) == [today - timedelta(days=1)]
    assert len(dates(task, due_date__gte=today)) == 54


@pytest.mark.parametrize("visit", [open_the_form, save_the_form, look_at_the_calendar])
def test_a_missed_yearly_review_is_overdue_after_a_page(web, today, visit):
    start = today - relativedelta(years=1) - timedelta(days=40)
    task = recurring(start, YEARLY)
    occurrence(task, start, status="completed")

    assert visit(web, task, today).status_code == 200
    the_worker_runs_its_plan()

    assert dates(task, due_date__lt=today, status="pending") == [
        start + relativedelta(years=1)
    ]


# What somebody decided


def delete(web, task, day):
    node = m.TaskNode.objects.get(task_template=task, due_date=day)
    assert web.delete(f"/api/task-nodes/{node.pk}/").status_code == 204


def days_later(task, days):
    """As if all this was so many days ago. The log of changes forgets after 90 days."""
    ago = timezone.now() - timedelta(days=days)
    m.TaskNode.objects.filter(task_template=task).update(created_at=ago)
    LogEntry.objects.all().delete()


@pytest.mark.parametrize("visit", [open_the_form, save_the_form, look_at_the_calendar])
def test_a_deleted_overdue_occurrence_does_not_come_back(web, today, visit):
    task = stopped(today)
    the_worker_runs_its_plan()
    delete(web, task, today - timedelta(days=1))

    the_worker_runs_its_plan()
    assert visit(web, task, today).status_code == 200
    the_worker_runs_its_plan()

    assert dates(task, due_date__lt=today, status="pending") == []


def test_a_moved_and_deleted_occurrence_does_not_come_back(web, today):
    task = stopped(today)
    the_worker_runs_its_plan()
    missed = m.TaskNode.objects.filter(
        task_template=task, due_date=today - timedelta(days=1)
    )
    missed.update(due_date=today - timedelta(days=5))
    delete(web, task, today - timedelta(days=5))

    the_worker_runs_its_plan()

    assert dates(task, due_date__lt=today, status="pending") == []


def test_it_does_not_come_back_when_the_log_has_forgotten(web, today):
    start = today - relativedelta(years=1) - timedelta(days=120)
    task = recurring(start, YEARLY)
    occurrence(task, start, status="completed")
    the_worker_runs_its_plan()
    delete(web, task, start + relativedelta(years=1))
    days_later(task, 100)

    the_worker_runs_its_plan()

    assert dates(task, due_date__lt=today, status="pending") == []


@pytest.mark.parametrize("days", [3, 120])
def test_a_new_schedule_does_not_count_for_the_time_before_it(web, today, days):
    """The other day of the week, or the other month, was not planned back then."""
    start = today - relativedelta(years=2) - timedelta(days=days + 10)
    task = recurring(start, YEARLY)
    for n in range(3):
        occurrence(task, start + relativedelta(years=n), status="completed")
    the_worker_runs_its_plan()
    before = dates(task, due_date__lt=today)

    changed = web.patch(
        f"/api/task-templates/{task.pk}/",
        {"task_date": str(start + timedelta(days=10))},
        format="json",
    )
    assert changed.status_code == 200
    the_worker_runs_its_plan()
    assert dates(task, due_date__lt=today) == before

    if days > 90:
        days_later(task, 100)
        the_worker_runs_its_plan()
        assert dates(task, due_date__lt=today) == before


def test_the_time_a_task_was_switched_off_was_not_missed(web, today):
    task = stopped(today)
    where = f"/api/task-templates/{task.pk}/"
    web.patch(where, {"enabled": False}, format="json")
    before = dates(task)

    web.patch(where, {"enabled": True}, format="json")
    the_worker_runs_its_plan()

    assert dates(task, due_date__lt=today) == before
    assert len(dates(task, due_date__gte=today)) == 54


def test_a_change_before_the_missed_date_does_not_hide_it(web, today):
    task = stopped(today)
    m.TaskTemplate.objects.filter(pk=task.pk).update(schedule=WEEKLY)
    task.refresh_from_db()
    task.schedule = DAILY
    task.save()
    past = datetime.combine(today - timedelta(days=30), time(12))
    LogEntry.objects.update(timestamp=timezone.make_aware(past))

    the_worker_runs_its_plan()

    assert dates(task, due_date__lt=today, status="pending") == [
        today - timedelta(days=1)
    ]


def test_the_calendar_still_shows_what_was_there(web, today):
    task = stopped(today, days_ago=20)

    shown = look_at_the_calendar(web, task, today).json()

    past = [t for t in shown if t["due_date"] < str(today)]
    assert [t["status"] for t in past] == ["completed"] * 3 + ["pending"]


def test_a_new_task_with_a_start_in_the_past_works_as_before(web, today):
    start = today - timedelta(days=4)
    made = web.post(
        "/api/task-templates/",
        {
            "name": "New",
            "folder": str(m.Folder.get_root_folder().pk),
            "is_recurrent": True,
            "task_date": str(start),
            "schedule": DAILY,
        },
        format="json",
    )
    assert made.status_code == 201, made.content
    task = m.TaskTemplate.objects.get(pk=made.json()["id"])
    assert len(dates(task, due_date__lt=today)) == 4
