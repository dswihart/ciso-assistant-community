"""A save does not put old values back (AD-13).

Whoever opens a record can ask for its version tag, before the record is read:

    GET /api/guard/versions/?at=risk-scenarios&ids=<id>,<id>     at most 100 ids

A PUT or PATCH that brings the tag back in the header X-Guard-Version is compared with what is
stored now. When a field that it sends was changed in the meantime, the answer is 409 with the
person, the time, the field and the stored value, and nothing is saved. An approval, an evidence
and the settings of an audit are refused for a change of any field, because a decision is about
the whole record. After a good save the page asks for the next tag when it loads again.

A refusal brings a new tag. It forgives only what was told: a field that somebody else changed, and
that the refusal did not name, keeps its old mark. So a later change of it is refused.

If the check itself fails, a save is stopped only when the rule is on.

The comparison needs the tag. A save without one is written to the log as guard.save_without_version.

The rule has a mode, see guard/policy/modes.py. On report nothing is refused. The tags are given
out in every mode.

The tag holds the id of the last audit log entry, which tells who changed what. It also holds a
mark for each field, so that every change of a field is noticed. A mark is made with the secret
key, so nobody can read a value out of it.

This ends when upstream compares versions itself.
"""

import functools
import hashlib
import hmac
import json
import re
from typing import NamedTuple

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Model
from django.http import Http404
from django.urls import Resolver404, resolve
from rest_framework import serializers
from rest_framework.exceptions import APIException, PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from guard import upstream
from guard.policy import doors
from guard.policy.modes import logger, mode, would_refuse
from guard.upstream import (
    BaseModelViewSet,
    ComplianceAssessment,
    Evidence,
    EvidenceRevision,
    Folder,
    LogEntry,
    RiskAcceptance,
    SecurityException,
    ValidationFlow,
)

RULE = "guard.stale_save"
HEADER = "X-Guard-Version"
MOST_IDS = 100

# Here a change of any field stops the save, not only a change of a field that is sent.
WHOLE_RECORD = (
    RiskAcceptance,
    ValidationFlow,
    SecurityException,
    Evidence,
    EvidenceRevision,
    ComplianceAssessment,
)
# They change with every save and say nothing about the record.
_NO_CONTENT = {"created_at", "updated_at"}
_UPDATES = ("update", "partial_update")
_MISSING = object()


class Stale(APIException):
    """The body has no key `error` or `detail`. Upstream's error handler would drop the rest."""

    status_code = 409

    def __init__(self, body):
        super().__init__()
        self.detail = {"guard_stale": body}  # as it is, None and numbers included


class Tag(NamedTuple):
    record: str
    entry: int
    marks: dict[str, str]

    def __str__(self):
        marks = ",".join(f"{name}:{mark}" for name, mark in sorted(self.marks.items()))
        return f"{self.record}.{self.entry}.{marks}"

    @classmethod
    def read(cls, text: str) -> "Tag | None":
        try:
            record, entry, marks = text.split(".", 2)
            pairs = [pair.split(":") for pair in marks.split(",") if pair]
            return cls(record, int(entry), {name: mark for name, mark in pairs})
        except ValueError:
            return None


# What is stored, and the tag for it


def version_of(view, record, old: Tag | None = None, not_told=()) -> str:
    """`not_told` are the changed fields that the reader has not heard of. They keep the mark of
    the old tag, and the old entry, so that a later answer can still say who changed them."""
    marks = {name: _mark(record, name, v) for name, v in _stored(view, record).items()}
    if old and not_told:
        marks |= {name: old.marks[name] for name in not_told}
        return str(Tag(str(record.pk), old.entry, marks))
    entry = _entries(record).order_by("-pk").values_list("pk", flat=True).first() or 0
    return str(Tag(str(record.pk), entry, marks))


def _stored(view, record) -> dict:
    """Each field that a save may write, as the form gets it."""
    serializer = view.get_serializer_class(action="update")(
        record, context=view.get_serializer_context()
    )
    data = serializer.data
    fields = {
        name: field
        for name, field in serializer.fields.items()
        if not field.read_only and name not in _NO_CONTENT
    }
    stored = {name: data[name] for name in fields if name in data}
    # For example the answers of a requirement: written here, shown only by the read data.
    if set(fields) - set(stored):
        shown = _shown(view, record)
        stored |= {n: shown[n] for n in fields if n not in stored and n in shown}
    return stored


def _shown(view, record) -> dict:
    """What this reader sees of the record. Fields that are hidden from the reader are missing."""
    serializer = view.get_serializer_class(action="retrieve")(
        record, context=view.get_serializer_context()
    )
    related = view._get_fieldsrelated_map(serializer)
    allowed = view._get_accessible_ids_map(set(related.values()))
    return view._filter_related_fields(serializer.data, related, allowed)


def _mark(record, name, value) -> str:
    text = json.dumps([str(record.pk), name, _plain(value)], sort_keys=True)
    key = hashlib.sha256(b"guard.saves" + settings.SECRET_KEY.encode()).digest()
    return hmac.new(key, text.encode(), hashlib.sha256).hexdigest()[:10]


def _plain(value):
    """One way to write a value, so that what is sent and what is stored can be compared."""
    if value is None or value == "" or value == [] or value == {}:
        return None
    if isinstance(value, bool):
        return value
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    if isinstance(value, dict):
        plain = {str(key): _plain(part) for key, part in value.items()}
        return {key: part for key, part in plain.items() if part is not None}
    if isinstance(value, (list, tuple, set)):
        parts = [_plain(part) for part in value]
        # The order of links means nothing.
        single = all(not isinstance(part, (dict, list)) for part in parts)
        return sorted(parts, key=str) if single else parts
    return str(value)


def _entries(record):
    return LogEntry.objects.get_for_object(record)


# The comparison


def _refuse_old_data(view, record) -> None:
    request = view.request
    text = request.headers.get(HEADER)
    if not text or mode(RULE) == "off":
        return
    tag = Tag.read(text)
    if tag is not None and tag.record != str(record.pk):
        tag = None
    stored = _stored(view, record)
    changed = [
        name
        for name, value in stored.items()
        if tag
        and tag.marks.get(name, _MISSING) not in (_MISSING, _mark(record, name, value))
    ]
    in_the_way = [
        name
        for name in changed
        if (name in request.data and _plain(request.data[name]) != _plain(stored[name]))
        or (name not in request.data and isinstance(record, WHOLE_RECORD))
    ]
    if tag is not None and not in_the_way:
        return
    if mode(RULE) == "report":
        would_refuse(
            rule=RULE,
            model=record._meta.label,
            id=str(record.pk),
            fields=in_the_way,
        )
        return
    not_told = [name for name in changed if name not in in_the_way]
    raise Stale(_answer(view, record, tag, stored, in_the_way, not_told))


def _answer(view, record, tag, stored, fields, not_told) -> dict:
    shown = _shown(view, record)
    serializer = view.get_serializer_class(action="update")(
        record, context=view.get_serializer_context()
    )
    after = (
        _entries(record).filter(pk__gt=tag.entry) if tag else _entries(record).none()
    )
    entries = list(after.select_related("actor").order_by("-pk")[:200])
    changes = []
    for name in fields:
        sent = name in view.request.data
        if name not in shown and not sent:
            continue  # the reader does not know this field
        field = serializer.fields[name]
        who, when = _who_changed(entries, field.source or name)
        change = {"field": name, "sent": sent, "who": who, "when": when}
        if name in shown:
            change["stored"] = stored[name]
            change["stored_text"] = _in_words(view, field, stored[name])
        if sent:
            change["yours_text"] = _in_words(view, field, view.request.data[name])
        changes.append(change)
    return {
        "code": RULE,
        "text": "This record was changed after you opened it. Nothing was saved.",
        "version": version_of(view, record, tag, not_told),
        "changes": changes,
    }


def _who_changed(entries, name):
    """The person and the time from the audit log, or None for both when no entry names the field."""
    for entry in entries:
        if name in (entry.changes_dict or {}):
            who = str(entry.actor) if entry.actor else entry.actor_email or None
            return who, entry.timestamp.isoformat()
    return None, None


def _in_words(view, field, value):
    """Names in place of ids. None for other values. The page has the words for its choices."""
    if value in (None, "", [], {}):
        return None
    relation = getattr(field, "child_relation", field)
    if isinstance(relation, serializers.RelatedField):
        return _names(view, relation, value if isinstance(value, list) else [value])
    return None


def _names(view, relation, ids) -> str:
    model = relation.get_queryset().model
    ids = {str(i.pk) if isinstance(i, Model) else str(i) for i in ids}
    words = {i for i in ids if not _is_key(model, i)}  # a new label, typed just now
    ids -= words
    allowed = view._get_accessible_ids_map({model})[model]
    seen = ids if allowed is None else ids & allowed
    names = [str(r) for r in model._base_manager.filter(pk__in=seen)]
    hidden = len(ids) - len(names)
    return ", ".join(
        [*sorted([*names, *words]), *([f"{hidden} more"] if hidden else [])]
    )


def _is_key(model, text) -> bool:
    try:
        model._meta.pk.to_python(text)
    except ValidationError:
        return False
    return True


# Where the rule stands


def _checks_first(initial):
    """Before upstream's code runs, so that nothing at all has happened yet."""

    @functools.wraps(initial)
    def wrapped(self, request, *args, **kwargs):
        initial(self, request, *args, **kwargs)
        if getattr(self, "action", None) not in _UPDATES or mode(RULE) == "off":
            return
        if not request.headers.get(HEADER):
            logger.info(
                "guard.save_without_version",
                model=self.model and self.model._meta.label,
            )
            return
        record = self.get_object()
        request.data  # upstream's own answer to a body that cannot be read
        try:
            _refuse_old_data(self, record)
        except Exception as problem:
            if mode(RULE) == "enforce":
                raise
            logger.error(
                "guard.check_failed",
                rule=RULE,
                model=record._meta.label,
                id=str(record.pk),
                error=type(problem).__name__,
            )

    return wrapped


def _checks_under_the_lock(update):
    """Once more while nobody else can write. Two saves at the same moment end up here."""

    @functools.wraps(update)
    def wrapped(self, instance, validated_data):
        view = self.context.get("view")
        if not _is_the_save_of(view, instance):
            return update(self, instance, validated_data)
        with transaction.atomic():
            rows = type(instance)._base_manager.select_for_update(
                no_key=True, of=("self",)
            )
            now = rows.filter(pk=instance.pk).first()
            if now is not None:
                _refuse_old_data(view, now)
                if any(
                    getattr(now, f.attname) != getattr(instance, f.attname)
                    for f in instance._meta.concrete_fields
                ):
                    # Upstream writes the whole row, so it has to be the row of this moment.
                    instance.refresh_from_db()
            return update(self, instance, validated_data)

    return wrapped


def _is_the_save_of(view, instance) -> bool:
    return (
        getattr(view, "action", None) in _UPDATES
        and str(view.kwargs.get("pk")) == str(instance.pk)
        and getattr(view, "model", None) is not None
        and isinstance(instance, view.model)
        and bool(view.request.headers.get(HEADER))
        and mode(RULE) == "enforce"
    )


class Versions(APIView):
    """The tags of up to 100 records of one kind. An id that the reader may not see is left out."""

    def get(self, request):
        at = request.query_params.get("at", "").strip("/")
        ids = [i for i in request.query_params.get("ids", "").split(",") if i]
        if not re.fullmatch(r"[a-z0-9-]+(/[a-z0-9-]+)*", at) or doors.is_shut(
            f"/api/{at}/"
        ):
            raise Http404
        if len(ids) > MOST_IDS:
            return Response({"ids": [f"At most {MOST_IDS}."]}, status=400)
        if not ids:
            return Response({"versions": {}})
        view = _view_of(request, at, ids[0])
        versions = {}
        try:
            for record in _records(view, ids):
                view.kwargs = {**view.kwargs, "pk": str(record.pk)}
                try:
                    view.check_object_permissions(request, record)
                except Http404, PermissionDenied:
                    continue
                versions[str(record.pk)] = version_of(view, record)
        except ValueError, Folder.IAMNotImplementedError:
            # A kind of record that upstream only shows. It has no serializer for a save.
            logger.info("guard.no_version", at=at)
        return Response({"versions": versions})


def _records(view, ids):
    """All in one query, with their links. What is not an id of this kind is left out."""
    key = view.model._meta.pk
    good = set()
    for pk in ids:
        try:
            good.add(key.to_python(pk))
        except ValidationError:
            continue
    fields = view.get_serializer_class(action="update")().fields.values()
    links = {f.name for f in view.model._meta.get_fields() if f.many_to_many}
    return (
        view.get_queryset()
        .filter(pk__in=good)
        .prefetch_related(
            *(f.source for f in fields if not f.write_only and f.source in links)
        )
    )


def _answered_once(ask):
    """What the reader may see of each kind is the same for all records of one request."""
    known = {}

    @functools.wraps(ask)
    def wrapped(models):
        for model in set(models) - set(known):
            known.update(ask({model}))
        return {model: known[model] for model in models}

    return wrapped


def _view_of(request, at, pk):
    """The view that answers for this record, so that its own rules decide who may see it."""
    try:
        found = resolve(f"/api/{at}/{pk}/")
    except Resolver404:
        raise Http404 from None
    cls = getattr(found.func, "cls", None)
    if (
        not (isinstance(cls, type) and issubclass(cls, BaseModelViewSet))
        or "pk" not in found.kwargs
    ):
        raise Http404
    view = cls(**found.func.initkwargs)
    view.request, view.args, view.kwargs = request, (), found.kwargs
    view.action, view.format_kwarg = "retrieve", None
    view._get_accessible_ids_map = _answered_once(view._get_accessible_ids_map)
    view.check_permissions(request)
    return view


def connect() -> None:
    """Called by GuardConfig.ready(). A second call changes nothing."""
    upstream.wrap("core.views", "BaseModelViewSet.initial", _checks_first)
    upstream.wrap(
        "core.serializers", "BaseModelSerializer.update", _checks_under_the_lock
    )
