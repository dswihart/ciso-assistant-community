#!/usr/bin/env bash
# The checks of the overlay (AD-14). Needs upstream's development packages: uv sync.
#   ci.sh fast   on each commit
#   ci.sh slow   before each deploy: also upstream's own tests, with guard in report-only mode
# The last lines give the result of each check: OK or FAIL.
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1

case "${1-}" in
fast | slow) ;;
*)
  echo "Use: ci.sh fast, or ci.sh slow" >&2
  exit 2
  ;;
esac

results=()
failed=0
check() {
  local name=$1
  shift
  if "$@"; then
    results+=("OK $name")
  else
    results+=("FAIL $name")
    failed=1
  fi
}

# A key for this run only. On a host the key file is part of the backup set.
GUARD_MFA_KEY_FILE=$(mktemp)
export GUARD_MFA_KEY_FILE
trap 'rm -f "$GUARD_MFA_KEY_FILE"' EXIT
python -c "import base64, os; print(base64.b64encode(os.urandom(32)).decode())" >"$GUARD_MFA_KEY_FILE"

export DJANGO_SETTINGS_MODULE=guard.settings
check "start check" python manage.py check --tag guard
check "no missing migration" python manage.py makemigrations --check --dry-run
check "guard's tests" python -m pytest --ds=guard.settings guard/tests
if [ "$1" = slow ]; then
  export DJANGO_SETTINGS_MODULE=guard.settings_upstream_tests
  check "upstream's tests" python -m pytest --ds=guard.settings_upstream_tests --ignore=guard
fi

printf '%s\n' "${results[@]}"
exit $failed
