from django.apps import AppConfig


class GuardConfig(AppConfig):
    name = "guard"

    def ready(self):
        from guard import checks

        try:
            # Listens to a signal. allauth would load it only when it is first used.
            from guard import mfa  # noqa: F401
            from guard.policy import records

            records.connect()
        except Exception as error:
            # Without its rules the app does not start. Only `manage.py check` goes on,
            # because it has to say why.
            if not checks.is_the_check_command():
                raise
            checks.start_error = error
