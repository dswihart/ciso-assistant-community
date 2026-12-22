"""The first middleware: shut addresses, and the mark for imports (AD-5, AD-11)."""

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
        try:
            return self.get_response(request)
        finally:
            context.import_door.reset(mark)
