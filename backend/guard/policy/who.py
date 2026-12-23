"""Who may use the API: a person who signed in and has a second factor (AD-4).

The second factor is guard's own, or the one that the identity provider has proven at this sign-in
(guard/policy/proof.py).

guard.settings makes PersonWithSecondFactor the only sign-in rule of the API. Nobody is exempt,
also not an administrator. Access tokens, connected apps and service accounts are refused.

A refusal is 403 and not 401, because the frontend signs out on 401. There are two exceptions: a
token that upstream itself calls invalid, for example at the end of a session, and a session that
only the provider's word let in when that word does not count any more. The person signs in again.

This rule can go when upstream itself refuses every session without an authenticator app or a
security key, in the API and for every person.
"""

import os
from typing import NamedTuple

import structlog
from django.conf import settings
from django.db.models import Exists, OuterRef
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework.permissions import SAFE_METHODS

from guard import upstream
from guard.policy import proof

logger = structlog.get_logger(__name__)

# Recovery codes are missing on purpose: they replace a second factor and are none.
SECOND_FACTORS = ("totp", "webauthn")

# What works without a second factor, so that a person can set one up or sign out. Each entry is
# one exact address, and nothing beside or below it is open.
OPEN_TO_READ = frozenset(
    {
        "/api/iam/current-user/",
        "/api/settings/general/object/",
        "/api/settings/general/default-language/",
        "/api/settings/feature-flags/effective/",
        "/api/csrf/",
    }
)
OPEN = frozenset(
    {
        "/api/iam/session-token/",
        "/api/iam/logout/",
        "/api/iam/sso/logout-url/",
        "/api/iam/revoke-sessions/",
    }
)


class Refusal(NamedTuple):
    code: str
    detail: str


NO_SECOND_FACTOR = Refusal(
    "mfa_enrollment_required",
    "Set up an authenticator app or a security key first.",
)
NO_ACCESS_TOKENS = Refusal(
    "guard.no_access_tokens",
    "Access tokens are switched off. Sign in instead.",
)
NO_MACHINES = Refusal(
    "guard.no_machines",
    "Service accounts and connected apps are switched off.",
)

SIGN_IN_AGAIN = Refusal(
    "guard.sign_in_again",
    "The second factor of the identity provider does not count any more. Sign in again.",
)


def report_only() -> bool:
    """Only the exact word `report` lets people through. Every other value refuses."""
    if getattr(settings, "GUARD_REPORT_ONLY", False):
        return True
    mode = getattr(settings, "GUARD_MFA_MODE", None)
    return (os.environ.get("GUARD_MFA_MODE") if mode is None else mode) == "report"


class PersonWithSecondFactor(BaseAuthentication):
    def authenticate(self, request):
        report = report_only()
        if not report and _shows_a_machine_token(request):
            raise PermissionDenied(NO_MACHINES._asdict())
        for sign_in in _upstream_rules(report):
            result = sign_in.authenticate(request)
            if result is not None:
                break
        else:
            return None

        refusal = _refusal(request, *result)
        if refusal is not None:
            if not report:
                error = (
                    AuthenticationFailed
                    if refusal is SIGN_IN_AGAIN
                    else PermissionDenied
                )
                raise error(refusal._asdict())
            logger.warning(
                "guard.would_refuse",
                rule=refusal.code,
                method=request.method,
                route=getattr(request.resolver_match, "route", None),
                user_id=str(result[0].pk),
            )
        return result

    def authenticate_header(self, request):
        return _upstream_rules(report=False)[0].authenticate_header(request)


def _upstream_rules(report):
    """Upstream's own way to sign a person in. Its rules for machines are asked only while
    guard reports and does not refuse."""
    if not report:
        return [upstream.KnoxTokenAuthentication()]
    return [
        upstream.KnoxTokenAuthentication(),
        upstream.OIDCServiceAccountAuthentication(),
        upstream.FederatedServiceAccountAuthentication(),
    ]


def _shows_a_machine_token(request) -> bool:
    return get_authorization_header(request).lower().startswith(b"bearer")


def _refusal(request, user, token) -> Refusal | None:
    from knox.models import get_token_model

    if not isinstance(token, get_token_model()):
        return NO_MACHINES
    is_access_token, has_factor, by_provider = _facts(user, token)
    if is_access_token:
        return NO_ACCESS_TOKENS
    if by_provider and has_factor and not proof.counts():
        return SIGN_IN_AGAIN
    if _is_open(request) or _let_in_by(has_factor, by_provider):
        return None
    return NO_SECOND_FACTOR


def second_factor_of(user, token) -> str | None:
    """`own`, `provider`, or None while guard only reports."""
    _, has_factor, by_provider = _facts(user, token)
    return _let_in_by(has_factor, by_provider)


def _let_in_by(has_factor: bool, by_provider: bool) -> str | None:
    """A session that the provider's word let in was never asked for a factor of this app."""
    if by_provider:
        return "provider" if proof.counts() else None
    return "own" if has_factor else None


def _facts(user, token) -> tuple[bool, bool, bool]:
    """Is this an access token, did the person have a second factor when it was issued, and did the
    identity provider prove one? A token from before the first factor was never asked for it.
    guard.mfa renews the token that sets one up. One question to the database for all three,
    because every request asks it."""
    from allauth.mfa.models import Authenticator

    from guard.models import ProviderProof

    row = type(token).objects.filter(pk=token.pk)
    factors = Authenticator.objects.filter(
        user_id=user.pk, type__in=SECOND_FACTORS, created_at__lte=OuterRef("created")
    )
    facts = row.values_list(
        Exists(row.filter(personalaccesstoken__isnull=False)),
        Exists(factors),
        Exists(ProviderProof.objects.filter(digest=OuterRef("digest"))),
    )
    return facts.first() or (False, False, False)  # no row: the session has just ended


def _is_open(request) -> bool:
    address = request._request.path_info
    return address in OPEN or (
        address in OPEN_TO_READ and request.method in SAFE_METHODS
    )
