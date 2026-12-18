#!/bin/sh

set -u

env_file=${DOSVIT_IDENTITY_ENV_FILE:-infra/.env}

read_env_value() {
  name=$1
  [ -f "$env_file" ] || return 0
  awk -v name="$name" '
    $0 ~ "^[[:space:]]*(export[[:space:]]+)?" name "[[:space:]]*=" {
      line = $0
      sub("^[[:space:]]*(export[[:space:]]+)?" name "[[:space:]]*=[[:space:]]*", "", line)
      sub(/[[:space:]]+$/, "", line)
      if ((substr(line, 1, 1) == "\"" && substr(line, length(line), 1) == "\"") ||
          (substr(line, 1, 1) == "\047" && substr(line, length(line), 1) == "\047")) {
        line = substr(line, 2, length(line) - 2)
      }
      print line
      exit
    }
  ' "$env_file"
}

client_id=${DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID:-}
client_secret=${DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET:-}
[ -n "$client_id" ] || client_id=$(read_env_value DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID)
[ -n "$client_secret" ] || client_secret=$(read_env_value DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET)

if [ -z "$client_id" ] || [ -z "$client_secret" ]; then
  printf '%s\n' \
    'Local identity provisioning requires DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID and DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET in ignored infra/.env.' \
    'Create one Logto Management API M2M app/role in the local Console; credential values are never printed.' >&2
  exit 2
fi

if [ "${DOSVIT_IDENTITY_PROVISION_PREFLIGHT_ONLY:-0}" = 1 ]; then
  exit 0
fi

if [ ! -f "$env_file" ]; then
  printf 'Local identity environment file not found: %s\n' "$env_file" >&2
  exit 2
fi

compose() {
  docker compose \
    --env-file "$env_file" \
    -f infra/compose.yaml \
    -f infra/compose.identity.local.yaml \
    --profile identity-provision \
    "$@"
}

compose up --build --force-recreate --detach --wait identity-unchanged-local
status=$?
compose logs --no-color \
  identity-platform-bootstrap \
  identity-logto-database-bootstrap \
  identity-logto-migration \
  identity-logto-database-lockdown \
  logto \
  identity-apply-local \
  identity-verify-local \
  identity-unchanged-local

if [ "$status" -ne 0 ]; then
  exit "$status"
fi

container_id=$(compose ps -q identity-unchanged-local)
if [ -z "$container_id" ]; then
  echo 'Local identity convergence did not create its terminal service.' >&2
  exit 1
fi

exit_code=$(docker inspect --format '{{.State.ExitCode}}' "$container_id")
if [ "$exit_code" -ne 0 ]; then
  echo 'Local identity convergence terminal service failed; inspect identity:provision:logs.' >&2
  exit "$exit_code"
fi
