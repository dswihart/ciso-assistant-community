#!/usr/bin/env bash
# The only way to start the app (AD-3).
#   start.sh web      start check, then upstream's startup.sh
#   start.sh worker   start check, then the job queue
# The check comes first. Upstream's startup.sh would repeat "database not ready" for ever
# when the overlay is broken.
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1

say() { echo "guard: $1" >&2; }
stop() {
  say "STOPPED. $1"
  exit 1
}

role=${1-web}
if [ $# -gt 1 ] || { [ "$role" != web ] && [ "$role" != worker ]; }; then
  stop "Start with web or worker, not with '$*'."
fi

# It has to be set for the container, not only here: docker exec uses it too.
if [ "${DJANGO_SETTINGS_MODULE-}" != guard.settings ]; then
  stop "DJANGO_SETTINGS_MODULE is '${DJANGO_SETTINGS_MODULE-}' and must be guard.settings."
fi

# Web and worker share one key (AD-17). Upstream's startup.sh makes the file when web starts.
if [ "$role" = worker ] && [ -z "${DJANGO_SECRET_KEY-}" ]; then
  DJANGO_SECRET_KEY=$(cat db/django_secret_key 2>/dev/null)
  if [ -z "$DJANGO_SECRET_KEY" ]; then
    stop "The worker needs the key of web. Set DJANGO_SECRET_KEY, or start web first."
  fi
  export DJANGO_SECRET_KEY
fi

report=$(python manage.py check --tag guard 2>&1)
result=$?
printf '%s\n' "$report" | sed -n 's/^?: (\(guard\.W[0-9]*\)) /guard: WARN \1: /p' >&2
if [ $result -ne 0 ]; then
  reasons=$(printf '%s\n' "$report" | sed -n 's/^?: (\(guard\.E[0-9]*\)) /\1: /p')
  if [ -z "$reasons" ]; then
    # The app broke before the check could run. The last line of the report says why.
    printf '%s\n' "$report" >&2
    reasons=$(printf '%s\n' "$report" | sed '/^[[:space:]]*$/d' | tail -n 1)
  fi
  say "STOPPED. The start check failed. Nothing was started or migrated."
  printf '%s\n' "$reasons" | sed 's/^/guard: FAIL /' >&2
  exit 1
fi
say "OK. The start check passed. Starting $role."

if [ "$role" = web ]; then
  exec bash startup.sh
fi
# The same call as in upstream's docker-compose.yml.
exec python manage.py run_huey -w 2 --scheduler-interval 60
