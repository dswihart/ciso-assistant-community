"""Which identity provider may be used, and which of its settings guard decides (AD-4).

- A provider counts only while GUARD_SSO in .env is on and the settings page says enabled.
- Some settings have one safe value. It is used whatever the database says.
- "Force single sign-on" is not stored, and neither is an address without https://.
- The app's secret at the provider and its private key are locked with the key file for second
  factors (AD-18).
- When the provider does not answer, the log gets one line and no error trace.
"""

import functools
from urllib.error import URLError

import structlog
from allauth.socialaccount.models import SocialApp
from django.conf import settings
from django.db.models.signals import pre_save
from django.http import HttpResponseRedirect
from requests import RequestException

from guard import profile, upstream
from guard.policy import identity
from guard.policy.records import refuse
from guard.upstream import SocialAccountAdapter, SSOSettings

logger = structlog.get_logger(__name__)

PROTOCOLS = ("openid_connect", "saml")


class NoProvider(SocialApp.DoesNotExist, SSOSettings.DoesNotExist, ValueError):
    """allauth waits for the first one and upstream for the second one. The third one ends a
    sign-in that waits for the code."""


def is_switched_on() -> bool:
    """In .env and on the settings page."""
    return profile.SSO_ON and bool(SSOSettings.objects.get().is_enabled)


class GuardSocialAccountAdapter(SocialAccountAdapter):
    def list_apps(self, request, provider=None, client_id=None):
        apps = super().list_apps(request, provider=provider, client_id=client_id)
        if settings.GUARD_REPORT_ONLY:
            return apps
        return [
            _with_safe_values(app)
            for app in apps
            if profile.SSO_ON
            and app.is_enabled
            and app.provider in PROTOCOLS
            # The address names the protocol. A provider of the other one is refused there.
            and (provider not in PROTOCOLS or provider == app.provider)
        ]

    def get_app(self, request, provider, client_id=None):
        try:
            return super().get_app(request, provider, client_id=client_id)
        except SSOSettings.DoesNotExist as error:
            raise NoProvider("There is no provider that is switched on.") from error

    def pre_social_login(self, request, sociallogin):
        if settings.GUARD_REPORT_ONLY:
            return super().pre_social_login(request, sociallogin)
        super().pre_social_login(request, sociallogin)
        identity.confirm(sociallogin)


def _with_safe_values(app):
    """The app was read for this request only. Nothing of this is stored."""
    _unlock(app)
    if app.provider == "saml":
        app.settings["advanced"] = {
            **(app.settings.get("advanced") or {}),
            "strict": True,
            "reject_deprecated_algorithm": True,
            # Only an answer to a question that the app itself has asked.
            "reject_idp_initiated_sso": True,
        }
    elif profile.SSO_PROOF["acr"]:
        # Providers with levels ask for the second factor only when the app wants that level.
        app.settings["auth_params"] = {
            **(app.settings.get("auth_params") or {}),
            "acr_values": " ".join(profile.SSO_PROOF["acr"]),
        }
    return app


def _unlock(app) -> None:
    from guard.mfa import GuardMFAAdapter

    unlock = GuardMFAAdapter().decrypt
    app.secret = unlock(app.secret or "")
    app.settings = dict(app.settings or {})
    advanced = dict(app.settings.get("advanced") or {})
    if advanced.get("private_key"):
        advanced["private_key"] = unlock(advanced["private_key"])
    app.settings["advanced"] = advanced


def _lock(value: dict) -> None:
    from guard.mfa import GuardMFAAdapter, is_encrypted

    for holder, name in (
        (value, "secret"),
        ((value.get("settings") or {}).get("advanced") or {}, "private_key"),
    ):
        if holder.get(name) and not is_encrypted(holder[name]):
            holder[name] = GuardMFAAdapter().encrypt(holder[name])


def _unlocks_first(get_provider):
    """For the sign-out, which reads the settings without the adapter above."""

    @functools.wraps(get_provider)
    def wrapper(self, request):
        _unlock(self)
        return get_provider(self, request)

    return wrapper


def _in_one_line(instead):
    """The provider is down: one line in the log, and `instead()` as the answer."""

    def rule(ask):
        @functools.wraps(ask)
        def wrapper(*args, **kwargs):
            try:
                return ask(*args, **kwargs)
            except (RequestException, URLError, TimeoutError) as error:
                if settings.GUARD_REPORT_ONLY:
                    raise
                logger.warning("guard.sso_provider_silent", reason=type(error).__name__)
                return instead()

        return wrapper

    return rule


def _not_reached():
    """guard.sso.to_provider makes the address of the sign-in page out of it."""
    code = upstream.AuthError.FAILED_TO_CONTACT_PROVIDER
    return HttpResponseRedirect(f"/login?error={code}")


def before_save(sender, instance, raw=False, **kwargs) -> None:
    value = instance.value
    if raw or instance.name != "sso" or not isinstance(value, dict):
        return
    if not settings.GUARD_REPORT_ONLY:
        _lock(value)
    if value.get("force_sso"):
        refuse(
            "guard.force_sso",
            "Single sign-on cannot be forced. It would take the passwords away, and nobody could"
            " sign in while the provider is down.",
        )
    if not value.get("is_enabled"):
        return
    if not profile.SSO_ON:
        refuse(
            "guard.sso_off",
            "Single sign-on is switched off on the server. Set GUARD_SSO=on in .env first.",
        )
    details = value.get("settings") or {}
    if value.get("provider") == "saml":
        idp = details.get("idp") or {}
        used = [idp.get("metadata_url") or idp.get("sso_url")]
    else:
        used = [details.get("server_url")]
    if any(address and not address.startswith("https://") for address in used):
        refuse(
            "guard.sso_https",
            "The address of the provider has to start with https://.",
        )


def connect() -> None:
    """Called by GuardConfig.ready()."""
    pre_save.connect(
        before_save, sender=upstream.GlobalSettings, dispatch_uid="guard.sso"
    )
    upstream.wrap("iam.sso.models", "SSOSettings.get_provider", _unlocks_first)
    upstream.wrap("iam.sso.oidc.views", "oidc_redirect", _in_one_line(_not_reached))
    upstream.wrap("iam.sso.saml.views", "saml_redirect", _in_one_line(_not_reached))
    no_address = _in_one_line(lambda: None)  # then only this app signs the person out
    upstream.wrap("iam.sso.slo", "_build_oidc_logout_url", no_address)
    upstream.wrap("iam.sso.slo", "_build_saml_logout_url", no_address)
