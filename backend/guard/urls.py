"""Own addresses, below /api/guard/ (guard.settings.MODULES)."""

from django.urls import path

from guard import api
from guard.policy import saves

urlpatterns = [
    path("second-factor/", api.SecondFactor.as_view()),
    path("sso/", api.SingleSignOn.as_view()),
    path("versions/", saves.Versions.as_view()),
]
