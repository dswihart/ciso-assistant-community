"""One refused row undoes the whole file (AD-11).

Upstream saves each row on its own. After an error the first rows are in and the others are not,
and nobody can tell which. Here the file is saved in one transaction. The answer keeps
upstream's list of errors, so the screen shows every row that has to be corrected.

This ends when upstream's import saves a file as a whole.
"""

import functools

from django.db import transaction

from guard import upstream
from guard.policy.modes import mode
from guard.services.whole import number, undo, whole, would_undo

CODE = "guard.import_undone"


def _whole_file(post):
    @functools.wraps(post)
    def wrapped(view, request, *args, **kwargs):
        how = mode("import_whole")
        if how == "off":
            return post(view, request, *args, **kwargs)
        if how == "report":
            answer = post(view, request, *args, **kwargs)
            if not _is_a_trial(answer) and (_refused(answer.data) or _broke(answer)):
                would_undo("import_whole", rows=_refused(answer.data))
            return answer
        with whole():
            answer = post(view, request, *args, **kwargs)
            if _is_a_trial(answer):
                undo()  # upstream has done that already. This keeps its mails back
                return answer
            # The database can have given up although upstream found nothing to report.
            given_up = transaction.get_rollback()
            refused = _refused(answer.data)
            if refused or given_up or _broke(answer):
                undo()
                _say_so(answer, refused)
        return answer

    return wrapped


def _is_a_trial(answer) -> bool:
    return isinstance(answer.data, dict) and answer.data.get("dry_run") is True


def _broke(answer) -> bool:
    """Also one step of several, for example a sheet that the person may not import."""
    steps = answer.data.get("steps", []) if isinstance(answer.data, dict) else []
    return answer.status_code >= 400 or any(step["status"] >= 400 for step in steps)


def _refused(found) -> int:
    """How many rows were not saved. A workbook has one result for each sheet."""
    if isinstance(found, list):
        return sum(map(_refused, found))
    if not isinstance(found, dict):
        return 0
    errors = found.get("errors")
    here = max(
        _count(found.get("failed")),
        len(errors) if isinstance(errors, list) else 0,
        1 if found.get("stopped") is True else 0,
    )
    return here or sum(
        _refused(value)
        for name, value in found.items()
        if name in ("steps", "results") or isinstance(value, dict)
    )


def _count(value) -> int:
    return value if isinstance(value, int) else 0


def _say_so(answer, refused: int) -> None:
    text = "Nothing was imported."
    if refused:
        text += (
            f" {number(refused, 'row')} could not be saved. Correct the file and import it"
            " again."
        )
    text += f" ({CODE})"
    if not isinstance(answer.data, dict):
        answer.data = {}
    taken_back = _take_back(answer.data)
    if refused and not taken_back:
        return  # upstream saved nothing either, and its own words say why
    lists = [errors for errors in _error_lists(answer.data) if errors]
    if lists:  # the screen shows these, the first one on top
        lists[0].insert(0, {"record": {}, "error": text})
    answer.data["code"] = CODE
    answer.data.setdefault("detail", text)  # upstream can have a reason of its own


def _take_back(found) -> bool:
    """The answer counts what was made. All of that is gone again. True if it was anything."""
    anything = False
    for name, value in found.items() if isinstance(found, dict) else ():
        if name == "errors" or name == "warnings":
            continue
        if isinstance(value, dict):
            anything |= _take_back(value)
        elif isinstance(value, list):
            for item in value:
                anything |= _take_back(item)
        elif name in ("successful", "created", "updated") or name.endswith(
            ("_created", "_updated")
        ):
            anything |= bool(value)
            found[name] = 0
        elif name == "study":
            anything |= bool(value)
            found[name] = None
    return anything


def _error_lists(found):
    if isinstance(found, list):
        for item in found:
            yield from _error_lists(item)
    elif isinstance(found, dict):
        for name, value in found.items():
            if name == "errors" and isinstance(value, list):
                yield value
            else:
                yield from _error_lists(value)


def connect() -> None:
    upstream.wrap("data_wizard.views", "LoadFileView.post", _whole_file)
    upstream.wrap("data_wizard.mapping", "MappedImportView.post", _whole_file)
