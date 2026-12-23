"""Own addresses, below /api/guard/ (guard.settings.MODULES)."""

from django.urls import path

from guard import api

urlpatterns = [
    path("second-factor/", api.SecondFactor.as_view()),
    path("sso/", api.SingleSignOn.as_view()),
]
