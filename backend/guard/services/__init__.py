"""Work in several steps that is done completely or not at all (AD-12).

  library_update  an update that ends with an error leaves nothing, and what is locked stays
  imports         one refused row undoes the whole file
  moves           a record moves to another domain together with everything that belongs to it
  copies          a copy is complete or is not there
  whole           what they share: one transaction, and mails only after it

Each rule has a mode in settings.GUARD_RULES, see guard/policy/modes.py:
  library_whole    an update or a load that ends with an error leaves nothing behind
  library_levels   risk levels are calculated again when the risk matrix changes
  library_locked   an update that would change a locked audit is refused
  library_confirm  an update is confirmed on a page that shows it before it is made
  import_whole, move_whole, copy_whole
In report mode upstream's behaviour stays, and guard.would_undo says what a rule would do.
"""


def connect() -> None:
    """Called by GuardConfig.ready() after the rules of guard/policy. A second call changes
    nothing."""
    from guard.services import copies, imports, library_update, moves, whole

    for module in (whole, library_update, imports, moves, copies):
        module.connect()
