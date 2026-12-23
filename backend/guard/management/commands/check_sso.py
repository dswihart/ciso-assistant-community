"""Looks whether single sign-on is set up right. Changes nothing and shows no secret."""

import sys

from allauth.mfa.models import Authenticator
from allauth.socialaccount.adapter import get_adapter
from allauth.socialaccount.providers.saml.utils import build_saml_config
from django.conf import settings
from django.core.management.base import BaseCommand
from django.test import RequestFactory

from guard import profile
from guard.policy import who
from guard.upstream import SSOSettings, User


class Command(BaseCommand):
    help = "Asks the identity provider for its settings and names what does not fit."

    def handle(self, *args, **options):
        if not profile.SSO_ON:
            self.stdout.write("OK Single sign-on is switched off in .env")
            return
        stored = SSOSettings.objects.get()
        if not stored.is_enabled:
            self.stdout.write(
                "OK Single sign-on is on in .env and off on the settings page. Nobody uses it yet"
            )
            return
        try:
            problems = [*_the_provider(), *_the_way_without_it()]
        except Exception as error:
            problems = [f"The provider does not answer: {type(error).__name__}"]
        for problem in problems:
            self.stdout.write(f"FAIL {problem}")
        if problems:
            sys.exit(1)
        self.stdout.write(f"OK The provider answers ({stored.provider})")


def _the_provider():
    adapter = get_adapter()
    apps = adapter.list_apps(None)
    if not apps:
        yield "The settings page names no provider that guard knows."
        return
    app = apps[0]
    request = RequestFactory().get("/", headers={"host": settings.ALLOWED_HOSTS[-1]})
    if app.provider == "saml":
        idp = build_saml_config(request, app.settings, app.client_id)["idp"]
        used = {"sign-in": idp["singleSignOnService"]["url"]}
        if not (idp.get("x509cert") or idp.get("x509certMulti")):
            yield "The provider names no certificate, so no answer can be checked."
        if not app.settings.get("trust_email_without_verified_claim") and not (
            app.settings.get("attribute_mapping") or {}
        ).get("email_verified"):
            yield (
                "Nothing says that the e-mail addresses are verified: no attribute is named, and"
                " the switch for it is off. Nobody can sign in."
            )
        if profile.SSO_PROOF["amr"] or profile.SSO_PROOF["acr"]:
            yield "GUARD_SSO_PROOF_AMR and _ACR are for OpenID Connect. SAML uses _CONTEXT."
    else:
        address = app.get_provider(request).server_url
        with adapter.get_requests_session() as session:
            answer = session.get(address)
        answer.raise_for_status()
        found = answer.json()
        names = "authorization_endpoint", "token_endpoint", "jwks_uri"
        used = {name: found[name] for name in names}
        levels = found.get("acr_values_supported")
        for level in profile.SSO_PROOF["acr"]:
            if levels and level not in levels:
                yield f"The provider does not know the level {level!r} of GUARD_SSO_PROOF_ACR."
        if profile.SSO_PROOF["context"]:
            yield "GUARD_SSO_PROOF_CONTEXT is for SAML. OpenID Connect uses _AMR or _ACR."
    for name, address in used.items():
        if not str(address).startswith("https://"):
            yield f"The {name} address of the provider does not start with https://."


def _the_way_without_it():
    """Somebody has to get in while the provider is down."""
    admins = [user for user in User.get_admin_users() if user.is_active]
    with_factor = set(
        Authenticator.objects.filter(
            user__in=admins, type__in=who.SECOND_FACTORS
        ).values_list("user_id", flat=True)
    )
    if not any(u.has_usable_password() and u.pk in with_factor for u in admins):
        yield (
            "No administrator has both a password and a second factor in this app. Nobody could"
            " sign in while the provider is down."
        )
