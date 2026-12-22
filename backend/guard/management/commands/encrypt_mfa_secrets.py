"""Encrypts the second factors that were stored before guard (AD-18)."""

import sys

from allauth.mfa.adapter import get_adapter
from allauth.mfa.models import Authenticator
from django.core.exceptions import ImproperlyConfigured
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from guard.mfa import GuardMFAAdapter, is_encrypted, read_key


def secrets_in(data):
    """Where allauth keeps secrets: (holder, key) pairs, so that each can be read and replaced."""
    for key in "secret", "seed":
        if key in data:
            yield data, key
    codes = data.get("migrated_codes") or []
    for position in range(len(codes)):
        yield codes, position


class Command(BaseCommand):
    help = (
        "Encrypts the secrets of second factors that are still readable in the database. "
        "It can run again at any time and changes nothing when there is nothing to do."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--check",
            action="store_true",
            help="Change nothing. Fail when a secret is readable or does not fit the key.",
        )

    def handle(self, *args, check=False, **options):
        try:
            done, still_readable = self.convert(check)
        except (ImproperlyConfigured, CommandError) as error:
            if not check:
                raise CommandError(str(error)) from error
            self.stdout.write(f"FAIL {error}")
            sys.exit(1)
        if still_readable:
            self.stdout.write(
                f"FAIL {still_readable} secrets of second factors are readable in the"
                " database. Run manage.py encrypt_mfa_secrets."
            )
            sys.exit(1)
        self.stdout.write(f"OK {done} secrets of second factors are encrypted")

    @transaction.atomic
    def convert(self, check):
        adapter = get_adapter()
        if not isinstance(adapter, GuardMFAAdapter):
            raise CommandError(
                "MFA_ADAPTER is not guard's, so nobody could sign in with an encrypted"
                " second factor. Nothing was changed."
            )
        read_key()
        done = still_readable = 0
        not_ours = set()
        for row in Authenticator.objects.select_for_update().order_by("pk"):
            replaced = False
            for holder, key in secrets_in(row.data):
                stored = holder[key]
                if is_encrypted(stored):
                    try:
                        adapter.decrypt(stored)
                    except ImproperlyConfigured:
                        not_ours.add(row.user.email)
                    done += 1
                elif check:
                    still_readable += 1
                else:
                    holder[key] = adapter.encrypt(stored)
                    if adapter.decrypt(holder[key]) != stored:
                        raise CommandError(
                            "Encrypting did not work. Nothing was changed."
                        )
                    replaced = True
                    done += 1
            if replaced:
                row.save(update_fields=["data"])
        if not_ours:
            raise CommandError(
                "Second factors of these people were encrypted with another key:"
                f" {', '.join(sorted(not_ours))}. Put the right key file back, or run"
                " manage.py reset_mfa for each of them. Nothing was changed."
            )
        return done, still_readable
