"""guard's views in front of upstream's, at the same addresses (guard.settings.MODULES)."""

from django.urls import path

from guard import api, sso

urlpatterns = [
    path("settings/sso/info/", api.SignInPage.as_view()),
    path("iam/sso/redirect/", sso.to_provider),
    path("accounts/oidc/<str:provider_id>/login/callback/", sso.oidc_callback),
    path("accounts/saml/<str:organization_slug>/acs/finish/", sso.saml_finish),
    path("accounts/saml/<str:organization_slug>/sls/", sso.saml_signed_out),
]
