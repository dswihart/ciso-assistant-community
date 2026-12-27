"""What guard knows about the request that is running."""

from contextvars import ContextVar

# True while a request that came in through an import address is running (AD-11).
# guard.middleware sets it, guard.policy.records reads it.
import_door: ContextVar[bool] = ContextVar("guard_import_door", default=False)

# What this request has already written to the log as guard.would_refuse. None: no request.
# guard.middleware starts it, guard.policy.modes fills it.
reported: ContextVar[set | None] = ContextVar("guard_reported", default=None)

# The request itself, set by guard.middleware. None in the worker and in a command.
running: ContextVar = ContextVar("guard_running", default=None)


def actor():
    """The person who sent the request, or None in the worker and in a command."""
    from guard import upstream  # guard.settings loads this file before Django is ready

    user = getattr(running.get(), "user", None)
    return user if isinstance(user, upstream.User) else None
