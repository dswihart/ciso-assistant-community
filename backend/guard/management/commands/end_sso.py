"""Part of the way back to the app without guard."""

from allauth.socialaccount.models import SocialAccount
from auditlog.models import LogEntry
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import connection, transaction
from django.db.models import Q
from knox.models import AuthToken

from guard import upstream
from guard.mfa import end_sessions
from guard.models import ProviderProof


class Command(BaseCommand):
    help = (
        "Ends the sessions of everybody who signs in through the identity provider. With"
        " --remove-provider it also takes the provider and its secrets out of the data."
    )
    # It has to work when the app does not start.
    requires_system_checks = []

    def add_arguments(self, parser):
        parser.add_argument(
            "--remove-provider",
            action="store_true",
            help="Before the data goes to the app without guard.",
        )

    @transaction.atomic
    def handle(self, *args, remove_provider=False, **options):
        # Without this table no guard with single sign-on has ever run on the data.
        if ProviderProof._meta.db_table in connection.introspection.table_names():
            self.end_all_sessions()
        self.stdout.write("OK Nobody is signed in through the provider any more")
        if remove_provider:
            for row in upstream.GlobalSettings.objects.filter(name="sso"):
                # As in an app where nobody has set one up.
                row.value = {
                    "client_id": "0",
                    "settings": upstream.DEFAULT_SAML_SETTINGS,
                }
                row.save()
            self.stdout.write(
                "OK The provider is no longer in the data. Single sign-on is off"
            )

    def end_all_sessions(self):
        proven = AuthToken.objects.filter(digest__in=ProviderProof.objects.values("pk"))
        people = get_user_model().objects.filter(
            Q(pk__in=SocialAccount.objects.values("user"))
            | Q(pk__in=proven.values("user"))
        )
        for user in people:
            tokens = AuthToken.objects.filter(
                user=user, personalaccesstoken=None, scim_token=None
            )
            ended = tokens.count()
            tokens.delete()
            if not ended + end_sessions(user):
                continue
            LogEntry.objects.log_create(
                user,
                action=LogEntry.Action.UPDATE,
                changes={"sessions": [str(ended), "0"]},
                additional_data={**user.get_additional_data(), "command": "end_sso"},
            )
            self.stdout.write(f"OK {user.email}: {ended} sessions ended")
