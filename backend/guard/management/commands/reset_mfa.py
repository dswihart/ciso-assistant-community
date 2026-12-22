"""The way back for a person who has lost the second factor (AD-4)."""

from allauth.mfa.models import Authenticator
from auditlog.models import LogEntry
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from knox.models import AuthToken

from guard import upstream
from guard.mfa import end_sessions


class Command(BaseCommand):
    help = (
        "Removes every second factor of one person, ends all sessions and tokens of that "
        "person and writes an audit entry."
    )
    # It has to work when the key file for second factors is lost.
    requires_system_checks = []

    def add_arguments(self, parser):
        parser.add_argument(
            "email", help="The e-mail address the person signs in with."
        )

    @transaction.atomic
    def handle(self, *args, email, **options):
        User = get_user_model()
        try:
            user = User.objects.get_by_natural_key(email)
        except User.DoesNotExist:
            raise CommandError(
                f"Nobody signs in with {email}. Nothing was changed."
            ) from None

        factors = Authenticator.objects.filter(user=user)
        types = ", ".join(sorted(set(factors.values_list("type", flat=True)))) or "none"
        factors.delete()

        tokens = AuthToken.objects.filter(user=user)
        ended = tokens.count() + upstream.revoke_app_tokens([user.pk])
        tokens.delete()
        sessions = end_sessions(user)

        LogEntry.objects.log_create(
            user,
            action=LogEntry.Action.UPDATE,
            changes={"second_factor": [types, "none"]},
            additional_data={**user.get_additional_data(), "command": "reset_mfa"},
        )
        self.stdout.write(
            f"OK {user.email}: second factors removed ({types}), {sessions} sessions and"
            f" {ended} tokens ended.\n"
            "The next sign-in asks for the password only and leads to the set-up page."
            " Ask the person to do that now."
        )
