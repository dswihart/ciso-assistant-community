"""Single sign-on, from the provider back into the app (AD-4).

These views stand in front of upstream's at the same addresses (guard/sso_urls.py). Upstream and
allauth check the answer of the provider. guard decides who it is (guard/policy/identity.py) and
gives the token in one place only: with the provider's proof of a second factor, after guard's own
second factor, or for a person who has none yet, and then the API is shut until one is set up.
"""

import functools
from urllib.parse import parse_qs, urlencode, urlsplit

import structlog
from allauth.account.internal.flows.login import record_authentication
from allauth.account.stages import LoginStageController
from allauth.account.utils import perform_login
from allauth.core.exceptions import ImmediateHttpResponse
from allauth.mfa.stages import AuthenticateStage
from allauth.socialaccount.providers.oauth2.client import OAuth2Error
from allauth.socialaccount.providers.oauth2.views import OAuth2CallbackView
from allauth.socialaccount.providers.saml.views import sls
from django.conf import settings
from django.contrib.auth import logout
from django.http import HttpResponseRedirect
from django.utils.http import url_has_allowed_host_and_scheme
from django.views.decorators.http import require_GET, require_POST
from knox.crypto import hash_token
from knox.models import AuthToken
from onelogin.saml2.constants import OneLogin_Saml2_Constants
from onelogin.saml2.xml_utils import OneLogin_Saml2_XML

from guard import upstream
from guard.mfa import GuardTokenStrategy
from guard.policy import identity, proof
from guard.policy.provider import NoProvider

logger = structlog.get_logger(__name__)

NOT_REACHED = "forkSsoNotReached"
CODE_PAGE = "/sso/code"

# What the sign-in page may say. Every other reason gets the general text.
REASONS = {
    NOT_REACHED,
    identity.LINKED_ELSEWHERE,
    identity.SUBJECT_CHANGES,
    upstream.AuthError.EMAIL_NOT_VERIFIED,
    upstream.AuthError.EMAIL_VERIFICATION_CLAIM_MISSING,
    upstream.AuthError.USER_DOES_NOT_EXIST,
}


def instead_of(upstreams_view):
    """guard's view in the place of upstream's. It never ends in an error page, and it never says
    more than the sign-in page can explain."""

    def decorate(view):
        @functools.wraps(view)
        def answer(request, *args, **kwargs):
            if settings.GUARD_REPORT_ONLY:
                return upstreams_view()(request, *args, **kwargs)
            try:
                response = view(request, *args, **kwargs)
            except identity.Refused as refused:
                response = _refuse(request, refused.code)
            except NoProvider:
                logger.warning("guard.sso_no_provider")
                response = _refuse(request)
            except Exception as error:
                logger.error("guard.sso_failed", exc_info=error)
                response = _refuse(request)
            response["Cache-Control"] = "no-store"
            return response

        return answer

    return decorate


@instead_of(lambda: upstream.RedirectToProviderView.as_view())
@require_POST
def to_provider(request):
    if request.POST.get("process") != "login":
        return _refuse(request)
    if request.user.is_authenticated:
        logout(request)  # a new sign-in starts with a session of its own
    response = upstream.RedirectToProviderView.as_view()(request)
    if "error" in parse_qs(urlsplit(response.get("Location", "")).query):
        return _refuse(request, NOT_REACHED)
    return response


class SignedAnswer(upstream.NonceValidatingOpenIDConnectAdapter):
    """Upstream's check of the ID token, and guard's rules for it."""

    proven = False

    def _decode_id_token(self, app, id_token):
        # Every ID token needs a right signature, also one that comes from the provider directly.
        self.did_fetch_access_token = False
        claims = super()._decode_id_token(app, id_token)
        if claims.get("azp", app.client_id) != app.client_id:
            raise OAuth2Error("The ID token was made for another app.")
        if not (claims.get("exp") and claims.get("iat")):
            raise OAuth2Error("The ID token does not say how long it counts.")
        return claims

    def complete_login(self, request, app, token, **kwargs):
        sociallogin = super().complete_login(request, app, token, **kwargs)
        said = sociallogin.account.extra_data
        if not said.get("id_token"):
            raise OAuth2Error("The provider sent no ID token.")
        identity.from_id_token(
            sociallogin, said["id_token"], said.get("userinfo") or {}
        )
        self.proven = proof.in_id_token(said["id_token"])
        return sociallogin


@instead_of(lambda: upstream.callback)
@require_GET
def oidc_callback(request, provider_id):
    adapter = SignedAnswer(request, provider_id)
    response = OAuth2CallbackView.adapter_view(adapter)(request)
    return _finish(request, response.get("Location", ""), adapter.proven)


def _answers_its_question(auth) -> bool:
    """The assertion itself has to name the question of this browser. Any other is refused."""
    asked = auth.get_last_response_in_response_to()
    confirmations = OneLogin_Saml2_XML.query(
        OneLogin_Saml2_XML.to_etree(auth.get_last_response_xml()),
        "/samlp:Response/saml:Assertion/saml:Subject/saml:SubjectConfirmation",
    )
    named = [
        data.get("InResponseTo")
        for confirmation in confirmations
        for data in confirmation.findall(
            "saml:SubjectConfirmationData", OneLogin_Saml2_Constants.NSMAP
        )
    ]
    return bool(asked) and len(named) == len(confirmations) and {*named} == {asked}


class SettledAssertion(upstream.FinishACSView):
    """Upstream's check of the assertion. Whose account it is stands before upstream looks."""

    person = None
    proven = False

    def get_provider(self, organization_slug):
        provider = super().get_provider(organization_slug)
        read = provider.sociallogin_from_response

        def settled(request, auth):
            if not _answers_its_question(auth):
                raise identity.Refused(upstream.AuthError.FAILED_SSO)
            sociallogin = read(request, auth)
            identity.from_assertion(sociallogin, auth)
            self.person = sociallogin.guard_settled.person
            self.proven = proof.in_assertion(auth.get_last_authn_contexts())
            return sociallogin

        provider.sociallogin_from_response = settled
        return provider


@instead_of(lambda: upstream.FinishACSView.as_view())
@require_GET
def saml_finish(request, organization_slug):
    view = SettledAssertion()
    view.setup(request)
    response = view.dispatch(request, organization_slug)
    location = response.get("Location", "")
    cookie = response.cookies.get("token")
    if cookie is None:
        return _finish(request, location, proven=False)
    # This token never leaves the server. guard gives its own at the end of _finish().
    row = AuthToken.objects.select_related("user").get(digest=hash_token(cookie.value))
    user = row.user
    row.delete()
    if view.person not in (None, user):
        raise identity.Refused(identity.LINKED_ELSEWHERE)
    perform_login(request, user, email_verification="none", redirect_url="/")
    return _finish(request, location, view.proven)


@instead_of(lambda: sls)
def saml_signed_out(request, organization_slug):
    """The provider sends the browser back here after a sign-out. The app has ended its session
    before, so nothing in the message is needed, also not the address it names."""
    return HttpResponseRedirect(_public("/login"))


def _finish(request, location: str, proven: bool):
    asked_for = parse_qs(urlsplit(location).query)
    if "error" in asked_for:
        return _refuse(request, asked_for["error"][0])
    next_page = _own_page(asked_for.get("next", [""])[0])

    stage = LoginStageController.enter(request, AuthenticateStage.key)
    if stage and proven:
        record_authentication(request, stage.login.user, **proof.BY_PROVIDER)
        stage.exit()
        stage = None
    if stage:
        request.session.save()
        response = HttpResponseRedirect(
            _public(f"{CODE_PAGE}?{urlencode({'next': next_page})}")
        )
        response.delete_cookie("token")
    elif request.user.is_authenticated:
        if proven and not proof.is_in_session(request, request.user):
            record_authentication(request, request.user, **proof.BY_PROVIDER)
        try:
            token = GuardTokenStrategy().create_access_token(request)
        except ImmediateHttpResponse:  # a second factor was set up a moment ago
            return _refuse(request)
        response = HttpResponseRedirect(_public(next_page))
        _set_cookie(response, "token", token)
    else:
        return _refuse(request)
    _set_cookie(response, "allauth_session_token", request.session.session_key)
    return response


def _refuse(request, reason: str = ""):
    if reason not in REASONS:
        reason = upstream.AuthError.FAILED_SSO
    logger.warning("guard.sso_refused", reason=reason)
    return HttpResponseRedirect(_public(f"/login?{urlencode({'error': reason})}"))


def _own_page(page: str) -> str:
    """A page of the app itself, or the start page."""
    return page if url_has_allowed_host_and_scheme(page, allowed_hosts=None) else "/"


def _public(path: str) -> str:
    return settings.CISO_ASSISTANT_URL.rstrip("/") + path


def _set_cookie(response, name: str, value: str) -> None:
    """The same cookies as after a sign-in with a password."""
    response.set_cookie(
        name,
        value,
        httponly=True,
        secure=settings.SESSION_COOKIE_SECURE,
        samesite="Lax",
    )
