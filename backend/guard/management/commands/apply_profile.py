"""Write guard/profile.py into the app's own settings (AD-5). Part of each deploy."""

import sys

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from guard import profile, upstream

MODULES = "feature-flags"


def word(value):
    return {"True": "on", "False": "off", "None": "not set"}.get(str(value), value)


class Command(BaseCommand):
    help = (
        "Sets the modules and settings of guard/profile.py and names each value that "
        "differed. Deletes nothing."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--check",
            action="store_true",
            help="Change nothing. Name the differences and fail when there are any.",
        )

    @transaction.atomic
    def handle(self, *args, check=False, **options):
        differences = 0
        for name in (MODULES, *profile.SETTINGS):
            rows = upstream.GlobalSettings.objects.select_for_update()
            row = rows.filter(name=name).first()
            wanted = self.wanted(name, row.value if row else {})
            if row is None:
                if any(wanted.values()):
                    raise CommandError(
                        f"The app has no {name} settings yet. Run manage.py migrate first."
                    )
                continue
            found = {key: row.value.get(key) for key in sorted(wanted)}
            differs = {key: wanted[key] for key in found if found[key] != wanted[key]}
            for key, value in differs.items():
                what = f"module {key}" if name == MODULES else f"setting {name} {key}"
                was, now = word(found[key]), word(value)
                self.stdout.write(
                    f"DRIFT {what}: {was}, should be {now}"
                    if check
                    else f"CHANGED {what}: {was}, now {now}"
                )
            differences += len(differs)
            if differs and not check:
                row.value = {**row.value, **differs}
                row.save()
        if check and differences:
            values = "value differs" if differences == 1 else "values differ"
            self.stdout.write(f"FAIL {differences} {values} from guard/profile.py")
            sys.exit(1)
        transaction.on_commit(upstream.clear_feature_flags_cache)
        self.stdout.write(
            f"OK {len(profile.MODULES_ON)} modules are on, all others are off"
        )

    def wanted(self, name, stored):
        if name != MODULES:
            return profile.SETTINGS[name]
        # A switch that is stored but not known at the moment counts too.
        switches = {key for key, value in stored.items() if isinstance(value, bool)}
        switches |= upstream.get_supported_feature_flags()
        return {module: module in profile.MODULES_ON for module in switches}
