"""Own addresses below /api/guard/, and one of upstream's. They only read."""

from django.conf import settings
from django.urls import reverse
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from guard import profile, upstream
from guard.policy import who


class SecondFactor(APIView):
    """Which second factor lets this session in: `own`, or the one of the identity `provider`."""

    def get(self, request):
        return Response({"by": who.second_factor_of(request.user, request.auth)})


class SignInPage(APIView):
    """In the place of upstream's view: what the sign-in page asks before anybody is signed in.
    A provider that is stored as switched on is not offered while .env says no."""

    permission_classes = [AllowAny]

    def get(self, request):
        said = upstream.get_sso_info(request._request).data
        if not profile.SSO_ON and not settings.GUARD_REPORT_ONLY:
            said = {**said, "is_enabled": False, "auto_login": False}
        return Response(said)


class SingleSignOn(APIView):
    """What the settings page shows beside upstream's form: the switches of .env, and the addresses
    that belong into the settings of the identity provider."""

    def get(self, request):
        if not request.user.is_admin():
            raise PermissionDenied()
        base = settings.CISO_ASSISTANT_URL.rstrip("/")
        return Response(
            {
                "on": profile.SSO_ON,
                "new_accounts": profile.SSO_NEW_ACCOUNTS,
                "proof": profile.SSO_PROOF,
                "redirect_uri": base
                + reverse("openid_connect_callback", args=["openid_connect"]),
                "acs_url": base + reverse("saml_acs", args=["0"]),
                "sls_url": base + reverse("saml_sls", args=["0"]),
                "metadata_url": base + reverse("saml_metadata", args=["0"]),
                "signed_out_url": f"{base}/login",
            }
        )
