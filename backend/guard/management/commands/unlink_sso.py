"""Takes the link between an account and an identity provider away."""

from allauth.socialaccount.models import SocialAccount
from auditlog.models import LogEntry
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from knox.models import AuthToken

from guard.mfa import end_sessions


class Command(BaseCommand):
    help = (
        "Removes the link to the identity provider of one person, or of everybody, and ends their "
        "sessions. The next sign-in through the provider makes a new link by e-mail address."
    )

    def add_arguments(self, parser):
        who = parser.add_mutually_exclusive_group(required=True)
        who.add_argument("email", nargs="?", help="The e-mail address of the account.")
        who.add_argument(
            "--all", action="store_true", help="Everybody, when the provider changes."
        )

    @transaction.atomic
    def handle(self, *args, email=None, all=False, **options):
        User = get_user_model()
        if all:
            people = User.objects.filter(socialaccount__isnull=False).distinct()
        else:
            people = User.objects.filter(email__iexact=email)
            if not people:
                raise CommandError(
                    f"Nobody signs in with {email}. Nothing was changed."
                )
        for user in list(people):
            links = SocialAccount.objects.filter(user=user)
            count = links.count()
            links.delete()
            tokens = AuthToken.objects.filter(
                user=user, personalaccesstoken=None, scim_token=None
            )
            ended = tokens.count()
            tokens.delete()
            end_sessions(user)
            LogEntry.objects.log_create(
                user,
                action=LogEntry.Action.UPDATE,
                changes={"sso_links": [str(count), "0"]},
                additional_data={**user.get_additional_data(), "command": "unlink_sso"},
            )
            self.stdout.write(
                f"OK {user.email}: {count} links removed, {ended} sessions ended"
            )
        if not people:
            self.stdout.write("OK Nobody is linked to a provider")
