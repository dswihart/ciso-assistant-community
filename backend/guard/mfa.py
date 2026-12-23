"""Second factors: how they are stored, and what the first one ends (AD-4, AD-18).

The secrets of authenticator apps and recovery codes are encrypted with a key that is not in the
database. GUARD_MFA_KEY_FILE names the file: 32 random bytes in base64, readable for the owner of
the app only. `openssl rand -base64 32` makes one. The file belongs into the backup set. Without
it the app does not start. When no backup has it: make a new file, start the app, and run
`manage.py reset_mfa` for each person. switch-over.md has the steps.

This module can go when upstream encrypts these secrets, ends older sessions at the first second
factor and asks for the second factor after single sign-on too.
"""

import base64
import binascii
import os
from pathlib import Path

from allauth.account.internal.flows.login import (
    get_authentication_records,
    record_authentication,
)
from allauth.core.exceptions import ImmediateHttpResponse
from allauth.headless.tokens.strategies.sessions import SessionTokenStrategy
from allauth.mfa.adapter import DefaultMFAAdapter
from allauth.mfa.models import Authenticator
from allauth.mfa.signals import authenticator_added
from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.contrib.auth import SESSION_KEY, logout
from django.contrib.sessions.models import Session
from django.core.exceptions import ImproperlyConfigured
from django.db.models import Min
from django.db.models.signals import post_delete
from django.dispatch import receiver
from django.utils import timezone
from knox.crypto import hash_token
from knox.models import AuthToken

from guard.models import ProviderProof
from guard.policy import proof, who
from guard.upstream import MFAAdapter

# Stands before each encrypted secret. A secret without it was stored before guard.
MARK = "guard1:"


class GuardMFAAdapter(MFAAdapter):
    def encrypt(self, text: str) -> str:
        return MARK + read_key().encrypt(text.encode()).decode()

    def decrypt(self, encrypted_text: str) -> str:
        if not is_encrypted(encrypted_text):
            return encrypted_text
        try:
            return read_key().decrypt(encrypted_text.removeprefix(MARK)).decode()
        except InvalidToken as error:
            raise ImproperlyConfigured(
                "A stored second factor was encrypted with another key than the one that"
                " GUARD_MFA_KEY_FILE names. Put the right key file back. Nothing was changed."
            ) from error

    def is_mfa_enabled(self, user, types=None) -> bool:
        # Upstream says no after single sign-on. guard asks everybody for the second factor.
        return super().is_mfa_enabled(user, types=types) or (
            not who.report_only()
            and DefaultMFAAdapter.is_mfa_enabled(self, user, types=types)
        )


class GuardTokenStrategy(SessionTokenStrategy):
    """Issues the token at the end of a sign-in, as upstream does. After single sign-on too:
    guard/sso.py asks here, and so does the page for the code."""

    def create_access_token(self, request) -> str:
        row, token = AuthToken.objects.create(user=request.user)
        # Asked after the token is stored: a set-up at the same moment either finds the token
        # and ends it, or is found here. So no order of the two leaves a token behind.
        if not who.report_only() and (
            _still_owes_a_code(request) or _provider_is_off_by_now(request)
        ):
            from allauth.headless.base.response import UnauthorizedResponse

            row.delete()
            logout(request)
            raise ImmediateHttpResponse(UnauthorizedResponse(request))
        if proof.is_in_session(request, request.user):
            ProviderProof.objects.create(digest=row.digest)
        # The sign-in is complete, so the session lasts as long as after a password and a code.
        request.session.set_expiry(None)
        return token


def _still_owes_a_code(request) -> bool:
    """The person has a second factor by now, and this sign-in was never asked for it."""
    records = get_authentication_records(request, request.user)
    return (
        not any(record.get("method") == "mfa" for record in records)
        and Authenticator.objects.filter(
            user=request.user, type__in=who.SECOND_FACTORS
        ).exists()
    )


def _provider_is_off_by_now(request) -> bool:
    """The person came through the provider, and it was switched off before the code was right."""
    from guard.policy.provider import is_switched_on

    records = get_authentication_records(request, request.user)
    return (
        any(record.get("method") == "socialaccount" for record in records)
        and not is_switched_on()
    )


def is_encrypted(text: str) -> bool:
    return text.startswith(MARK)


def read_key() -> Fernet:
    """The key, read again at each use. guard never makes one and never works without one."""
    name = getattr(settings, "GUARD_MFA_KEY_FILE", None) or os.environ.get(
        "GUARD_MFA_KEY_FILE"
    )
    if not name:
        raise ImproperlyConfigured(
            "GUARD_MFA_KEY_FILE is not set. It names the file with the key for second factors."
        )
    try:
        text = Path(name).read_bytes().strip()
    except OSError as error:
        raise ImproperlyConfigured(
            f"The key file for second factors cannot be read: {name} ({error.strerror})."
            " Check GUARD_MFA_KEY_FILE and put the file back. Nothing was changed."
        ) from error
    try:
        key = base64.b64decode(
            text.translate(bytes.maketrans(b"-_", b"+/")), validate=True
        )
    except binascii.Error:
        key = b""
    if len(key) != 32:
        raise ImproperlyConfigured(
            f"The file that GUARD_MFA_KEY_FILE names holds no key: {name}."
            " A key is 32 random bytes in base64. Nothing was changed."
        )
    return Fernet(base64.urlsafe_b64encode(key))


def problems():
    """What is wrong with the key file, in one sentence. For the start check."""
    try:
        read_key()
    except ImproperlyConfigured as error:
        yield str(error)


@receiver(authenticator_added)
def end_older_sign_ins(request, user, authenticator, **kwargs):
    """A session from before the first second factor was never asked for one. Only the session
    that set it up goes on, with the access that its request shows."""
    if authenticator.type not in who.SECOND_FACTORS:
        return
    token = request.headers.get("Authorization", "").partition(" ")[2]
    tokens = AuthToken.objects.filter(
        user=user, personalaccesstoken=None, scim_token=None
    )
    go_on = tokens.filter(digest=hash_token(token))
    # Only an earlier factor makes this one a further factor. Two that are stored at the same
    # moment must not each take the other for the first.
    first = Authenticator.objects.filter(
        user=user, type__in=who.SECOND_FACTORS, pk__lt=authenticator.pk
    ).aggregate(at=Min("created_at"))["at"]
    if first is not None:
        # These were accepted until now, and stay so when the earlier factor goes.
        go_on = tokens.filter(created__gte=first)
    else:
        tokens.exclude(digest=hash_token(token)).delete()
        end_sessions(user, keep=request.session.session_key)
        if not user.has_usable_password():
            # After single sign-on there was no password to ask for. The new factor is the fresh
            # proof, or the recovery codes could not be shown now.
            record_authentication(
                request,
                user,
                method="mfa",
                type=authenticator.type,
                reauthenticated=True,
            )
    # The person has shown the new factor in this session, so the provider's word is not needed.
    ProviderProof.objects.filter(digest=hash_token(token)).delete()
    # guard.policy.who accepts no token that is older than every factor.
    go_on.update(created=timezone.now())


@receiver(post_delete, sender=AuthToken)
def forget_proof(instance, **kwargs):
    ProviderProof.objects.filter(digest=instance.digest).delete()


def end_sessions(user, keep=None) -> int:
    """Django does not know whose session is whose, so this reads all of them."""
    running = Session.objects.filter(expire_date__gt=timezone.now()).exclude(pk=keep)
    of_user = [
        session.pk
        for session in running.iterator()
        if session.get_decoded().get(SESSION_KEY) == str(user.pk)
    ]
    Session.objects.filter(pk__in=of_user).delete()
    return len(of_user)
