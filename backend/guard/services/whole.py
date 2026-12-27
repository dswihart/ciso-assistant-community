"""All of it or nothing: one transaction, and mails and background jobs only after it.

The mail half can go when upstream starts every background job with transaction.on_commit().
"""

import functools
from contextlib import contextmanager
from contextvars import ContextVar

from django.db import transaction
from huey.api import Result

from guard import upstream
from guard.policy.modes import logger

_waiting: ContextVar[bool] = ContextVar("guard_mails_wait", default=False)


@contextmanager
def whole():
    """Everything that is written in here is kept together, or undone together. What is undone
    sends no mail."""
    mark = _waiting.set(True)
    try:
        with transaction.atomic():
            yield
    finally:
        _waiting.reset(mark)


def undo() -> None:
    transaction.set_rollback(True)


def would_undo(rule: str, **about) -> None:
    logger.warning("guard.would_undo", rule=rule, **about)


def number(count: int, what: str) -> str:
    return f"{count} {what}" if count == 1 else f"{count} {what}s"


def _jobs_wait(enqueue):
    @functools.wraps(enqueue)
    def wrapped(task):
        if not _waiting.get():
            return enqueue(task)
        # The work is saved by then. A queue that fails does not turn it into an error.
        transaction.on_commit(lambda: enqueue(task), robust=True)
        return Result(upstream.HUEY, task)

    return wrapped


def _mails_wait(send):
    @functools.wraps(send)
    def wrapped(*args, **kwargs):
        if not _waiting.get():
            return send(*args, **kwargs)
        # A mail server that is down does not turn a finished import into an error.
        transaction.on_commit(lambda: send(*args, **kwargs), robust=True)
        return None

    return wrapped


def connect() -> None:
    upstream.wrap("huey.contrib.djhuey", "HUEY.enqueue", _jobs_wait)
    upstream.wrap("core.mailer", "send", _mails_wait)
