"""What guard knows about the request that is running."""

from contextvars import ContextVar

# True while a request that came in through an import address is running (AD-11).
# guard.middleware sets it, guard.policy.records reads it.
import_door: ContextVar[bool] = ContextVar("guard_import_door", default=False)
