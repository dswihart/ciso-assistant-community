"""The first two middlewares: shut addresses and what guard remembers about the request (AD-5,
AD-11), and the public address of the app for single sign-on (AD-4)."""

from urllib.parse import urlsplit

import structlog
from django.conf import settings
from django.http import JsonResponse

from guard import context
from guard.policy import doors

logger = structlog.get_logger(__name__)


class ShutAddresses:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path_info
        if doors.is_shut(path, request.method):
            if not settings.GUARD_REPORT_ONLY:
                return JsonResponse({"error": "guard.shut"}, status=404)
            door = doors.door_at(path).address
            logger.warning("guard.would_refuse", rule="guard.shut", door=door)
        mark = context.import_door.set(doors.is_import_door(path))
        reported = context.reported.set(set())
        running = context.running.set(request)
        try:
            return self.get_response(request)
        finally:
            context.import_door.reset(mark)
            context.reported.reset(reported)
            context.running.reset(running)


class PublicAddress:
    """The identity provider compares the address of the app letter by letter, and it is part of
    what is signed. So for single sign-on it comes from APP_URL, and not from what the proxies in
    front pass on: one of them may listen on another port or know the app by another name."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if doors.is_sso(request.path_info):
            public = urlsplit(settings.CISO_ASSISTANT_URL)
            request.META["HTTP_HOST"] = public.netloc
            request.META["HTTP_X_FORWARDED_PROTO"] = public.scheme
            request.META.pop("HTTP_X_FORWARDED_HOST", None)
            request.META.pop("HTTP_X_FORWARDED_PORT", None)
        return self.get_response(request)
