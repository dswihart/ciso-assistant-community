"""Recurring tasks go on by themselves.

- The worker makes the coming occurrences from today on, as far ahead as the form of a task does.
- Days that went by without an occurrence stay empty. Only the last one of them is added: it shows
  as overdue, so that somebody notices.
- A page does the same, whichever comes first.
- The missed day is not added when somebody deleted it, when the task was switched off or had another
  schedule at that time, or when the task has ended. The log of changes knows the first three.
"""

import functools
import inspect
from datetime import datetime, time, timedelta

import structlog
from auditlog.models import LogEntry
from dateutil.relativedelta import relativedelta
from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from guard import upstream
from guard.upstream import TaskNode, TaskTemplate

logger = structlog.get_logger(__name__)


def keep_all_going() -> None:
    """Called by guard/tasks.py. A run that finds nothing missing writes nothing."""
    tasks = TaskTemplate.objects.filter(is_recurrent=True, enabled=True)
    for pk in tasks.values_list("pk", flat=True):
        try:
            made = _keep_going(pk)
        except Exception:
            # The others go on. A broken schedule fails again next time, and is logged again.
            logger.exception("guard.recurring_task_failed", task=str(pk))
        else:
            if made:
                logger.info("guard.recurring_task_continued", task=str(pk), made=made)


def _keep_going(pk) -> int:
    today = timezone.localdate()
    with transaction.atomic():
        # Somebody can save the task right now. On SQLite this waits at the first write instead.
        tasks = TaskTemplate.objects.select_for_update(of=("self",))
        task = tasks.filter(pk=pk, is_recurrent=True, enabled=True).first()
        if task is None or not task.schedule:
            return 0
        slots, taken = _dates_of(task)
        no_start = task.task_date is None
        if no_start:
            # The first occurrence is the start then, so the plan stays the same on every day.
            task.task_date = min(slots, default=today)
        wanted = [day for day in _plan(task, today) if day >= today]
        if missed := _missed(task, today, taken):
            wanted.insert(0, missed)
        wanted = [day for day in wanted if day not in taken]
        if no_start:
            # Not earlier: a new start date is a change of the schedule for _missed().
            task.save(update_fields=["task_date"])
        for day in wanted:
            # A page can make the same one at the same time.
            TaskNode.objects.get_or_create(
                task_template=task,
                due_date=day,
                defaults={"scheduled_date": day, "folder": task.folder},
            )
    return len(wanted)


def _plan(task, today, end=None) -> list:
    """Counted from the start: a limit such as "3 times" counts from there too."""
    generate = inspect.unwrap(upstream._generate_occurrences)
    end = end or upstream.TaskTemplateViewSet._sync_end_date(task.schedule, today)
    return [one["due_date"] for one in generate(task, task.task_date, end)]


def _missed(task, today, taken):
    """The last day before today that should have had an occurrence and never got one, or None."""
    dates = _plan(task, today)
    past = [day for day in dates if day < today]
    if not past or past[-1] in taken:
        return None
    day = past[-1]
    if day == dates[-1]:
        # Far enough to see the next date of a task of every few years. None there: it has ended.
        years = int(task.schedule.get("interval") or 1) + 1
        if _plan(task, today, today + relativedelta(years=years))[-1] == day:
            return None

    # The log forgets. A later day that was made before that means that this one was dealt with.
    known = today - timedelta(days=max(settings.AUDITLOG_RETENTION_DAYS - 1, 0))
    if day < known:
        later = TaskNode.objects.filter(task_template=task, scheduled_date__gt=day)
        if later.filter(created_at__lt=_start_of(known)).exists():
            return None

    log = LogEntry.objects
    deleted = log.get_for_model(TaskNode).filter(
        Q(changes__due_date__0=str(day)) | Q(changes__scheduled_date__0=str(day)),
        action=LogEntry.Action.DELETE,
        changes__task_template__0=str(task.pk),
    )
    changed = log.get_for_object(task).filter(
        action=LogEntry.Action.UPDATE,
        changes__has_any_keys=["schedule", "task_date", "enabled", "is_recurrent"],
        timestamp__gte=_start_of(day + timedelta(days=1)),
    )
    return None if deleted.exists() or changed.exists() else day


def _start_of(day):
    return timezone.make_aware(datetime.combine(day, time.min))


def _dates_of(task) -> tuple[set, set]:
    """The days of the plan that have their occurrence, and all days that are in use. An
    occurrence that somebody moved holds two days."""
    nodes = TaskNode.objects.filter(task_template=task)
    pairs = list(nodes.values_list("scheduled_date", "due_date"))
    slots = {planned or due for planned, due in pairs} - {None}
    return slots, {day for pair in pairs for day in pair} - {None}


def _leaves_the_past_alone(generate):
    """A task without any occurrence is new. It gets them from its start date on."""

    @functools.wraps(generate)
    def wrapped(template, start_date, end_date):
        found = generate(template, start_date, end_date)
        today = timezone.localdate()
        if not found or found[0]["due_date"] >= today:
            return found
        _, taken = _dates_of(template)
        if not taken:
            return found
        if any(
            one["due_date"] < today for one in found if one["due_date"] not in taken
        ):
            taken.add(_missed(template, today, taken))
        return [
            one for one in found if one["due_date"] >= today or one["due_date"] in taken
        ]

    return wrapped


def connect() -> None:
    """Called by GuardConfig.ready(). A second call changes nothing."""
    upstream.wrap("core.utils", "_generate_occurrences", _leaves_the_past_alone)
