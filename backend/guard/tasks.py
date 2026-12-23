"""Jobs of guard in the background worker. Upstream's job queue finds this file by its name."""

from huey import crontab
from huey.contrib.djhuey import db_periodic_task

from guard.policy import recurring


# Not once a day: the worker only looks at the clock while the PC is on.
@db_periodic_task(crontab(minute="*/15"))
def keep_recurring_tasks_going():
    recurring.keep_all_going()
