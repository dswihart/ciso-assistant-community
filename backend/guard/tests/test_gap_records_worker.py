"""The rules in the background worker, and while two people work at the same time."""

import threading
import time

import pytest
from django.db import OperationalError, connection, connections, transaction
from huey.contrib.djhuey import HUEY

from core import models as m
from guard.policy import records
from guard.tests.test_records import (
    WORK,
    audit_in,
    choose,
    load,
    loaded,
    new_domain,
    question,
    requirement,
    row,
    store,
    urn,
)

pytestmark = pytest.mark.django_db


# The background worker


@pytest.fixture
def in_the_worker():
    """Runs a function as the worker does: put into the queue, taken out, executed."""

    def run(work):
        task = HUEY.task()(work)
        HUEY.flush()
        try:
            waiting = task()
            HUEY.execute(HUEY.dequeue())
            return waiting.get()
        finally:
            HUEY.flush()
            HUEY._registry.unregister(task.task_class)

    return run


def test_an_update_in_the_worker_follows_the_rule(in_the_worker):
    load(1, requirement("A.1"), requirement("A.2"))
    audit = audit_in(new_domain("Domain"))
    WORK["result"](row(audit, "A.2"))
    store(2, requirement("A.1"))

    def update_it():
        return loaded().update()

    said = in_the_worker(update_it)

    assert said and "guard.assessed_work" in said
    assert row(audit, "A.2").result == "compliant"
    assert loaded().version == 1


@pytest.mark.parametrize("name", ["delete", "retype", "close"])
def test_a_change_in_the_worker_follows_the_rule(in_the_worker, name):
    """These rules listen to a signal, and need no request."""
    load(1, requirement("A.1", question("Q1", "Yes", "No")))
    audit = audit_in(new_domain("Domain"))
    choose(audit, "Q1", "Yes")
    node = row(audit, "A.1").requirement

    def change_it():
        try:
            with transaction.atomic():
                if name == "delete":
                    m.RequirementNode.objects.filter(pk=node.pk).delete()
                elif name == "retype":
                    asked = node.questions.get()
                    asked.type = "text"
                    asked.save()
                else:
                    node.assessable = False
                    node.save()
        except records.Refused as refusal:
            return str(refusal)
        return "done"

    assert "guard." in in_the_worker(change_it)
    assert row(audit, "A.1").result == "compliant"
    assert row(audit, "A.1").requirement.assessable is True


# Two at the same time, on PostgreSQL only


def somebody_waits() -> bool:
    with connection.cursor() as cursor:
        cursor.execute("SELECT count(*) FROM pg_locks WHERE NOT granted")
        return cursor.fetchone()[0] > 0


def as_text(answer):
    m.Answer.objects.filter(pk=answer.pk).update(value="Yes please")


def as_choice(answer):
    """As the audit page does: the answer itself, then its option."""
    answer.save()
    answer.selected_choices.set([answer.question.choices.get(value="Yes")])


@pytest.mark.skipif("connection.vendor != 'postgresql'")
@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("give", [as_text, as_choice])
def test_an_answer_that_is_being_saved_survives_an_update(give):
    """The answer is written and not yet committed when the update starts. The update waits
    for it, sees it and says no."""
    load(
        1, requirement("A.1", question("Q1", "Yes", "No"), question("Q2", "Yes", "No"))
    )
    audit = audit_in(new_domain("Domain"))
    answer = m.Answer.objects.get(question__urn=urn("req_node", "test:Q2"))
    store(2, requirement("A.1", question("Q1", "Yes", "No")))
    written, waited = threading.Event(), []

    def somebody_else():
        try:
            with transaction.atomic():
                give(answer)
                written.set()
                end = time.monotonic() + 20
                while not somebody_waits() and time.monotonic() < end:
                    time.sleep(0.02)
                waited.append(time.monotonic() < end)
        finally:
            written.set()
            connections.close_all()

    thread = threading.Thread(target=somebody_else)
    thread.start()
    written.wait(20)
    said = loaded().update()
    thread.join()

    assert waited == [True]
    assert said and "guard." in said, said
    assert row(audit, "A.1").answers.count() == 2
    answer.refresh_from_db()
    assert answer.value == "Yes please" or answer.selected_choices.exists()
    assert loaded().version == 1


@pytest.mark.skipif("connection.vendor != 'postgresql'")
@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("give", [as_text, as_choice])
def test_nobody_can_answer_while_the_library_is_updated(give, monkeypatch):
    """Who answers in the middle of an update has to wait until it is done."""
    load(1, requirement("A.1", question("Q1", "Yes", "No")))
    audit_in(new_domain("Domain"))
    answer = m.Answer.objects.get()
    store(2, requirement("A.1", question("Q1", "Yes", "No"), description="New text"))
    found = []

    def somebody_else():
        try:
            with connection.cursor() as cursor:
                cursor.execute("SET lock_timeout = '200ms'")
            give(answer)
            found.append("saved")
        except OperationalError:
            found.append("had to wait")
        finally:
            connections.close_all()

    real = m.LibraryUpdater.update_library

    def with_somebody_else(self):
        thread = threading.Thread(target=somebody_else)
        thread.start()
        thread.join()
        return real(self)

    monkeypatch.setattr(m.LibraryUpdater, "update_library", with_somebody_else)
    assert loaded().update() is None
    assert found == ["had to wait"]
