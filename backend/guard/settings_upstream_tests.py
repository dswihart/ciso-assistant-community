"""For upstream's own tests only (AD-14). guard/start.sh refuses this module.

Those tests sign in without a second factor and use shut addresses. So the whole overlay is on,
but each refusal is only logged as guard.would_refuse.
"""

from guard.settings import *  # noqa: F403

GUARD_REPORT_ONLY = True
