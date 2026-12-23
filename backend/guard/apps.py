from django.apps import AppConfig


class GuardConfig(AppConfig):
    name = "guard"

    def ready(self):
        from guard import checks

        try:
            # Listens to a signal. allauth would load it only when it is first used.
            from guard import mfa, upstream  # noqa: F401
            from guard.models import ProviderProof
            from guard.policy import (
                names,
                provider,
                records,
                recurring,
                risk_reduction,
            )

            # Upstream asks every model how its rows belong to a domain. These belong to none, and
            # no page or API shows them.
            ProviderProof.IAM_SCOPE_FIELD = upstream.Folder.IAM_NOT_IMPLEMENTED
            names.connect()
            records.connect()
            recurring.connect()
            risk_reduction.connect()
            provider.connect()
        except Exception as error:
            # Without its rules the app does not start. Only `manage.py check` goes on,
            # because it has to say why.
            if not checks.is_the_check_command():
                raise
            checks.start_error = error
