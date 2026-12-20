#!/bin/sh

set -eu

infra_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
credentials_file=$(mktemp)
local_rendered_file=$(mktemp)
local_identity_rendered_file=$(mktemp)
authenticated_rendered_file=$(mktemp)
preview_rendered_file=$(mktemp)
trap 'rm -f "$credentials_file" "$local_rendered_file" "$local_identity_rendered_file" "$authenticated_rendered_file" "$preview_rendered_file"' EXIT HUP INT TERM
printf '{"version":1,"databases":[]}\n' > "$credentials_file"

# The base file is the explicit loopback-only developer topology.
docker compose \
  -f "$infra_dir/compose.yaml" \
  --profile identity \
  --profile storage \
  --profile images \
  --profile jobs \
  --profile mail \
  --profile search \
  --profile geocoding \
  --profile observability \
  config --quiet

docker compose \
  -f "$infra_dir/compose.yaml" \
  --profile stack \
  config --format json > "$local_rendered_file"

# Validation-only values exercise interpolation without committing or reading
# operator secrets. The rendered document is temporary and removed on exit.
export DOSVIT_POSTGRES_ADMIN_PASSWORD=compose-validation-admin
export DOSVIT_LOGTO_DATABASE_PASSWORD=compose-validation-logto
export DOSVIT_PLATFORM_DATABASE_URL='postgresql://owner:password@platform.validation/dosvit_platform?sslmode=verify-full'
export DOSVIT_TENANT_DATABASE_CREDENTIALS_FILE=$credentials_file
export DOSVIT_LOGTO_API_RESOURCE=https://api.validation.dosvit.invalid
export DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID=management-validation
export DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET=management-validation-secret
export DOSVIT_LOGTO_PUBLIC_APPLICATION_ID=public-validation
export DOSVIT_LOGTO_ADMIN_APPLICATION_ID=admin-validation
export DOSVIT_LOGTO_ADMIN_APPLICATION_SECRET=admin-validation-secret
export DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS=https://dosvit.preview.dev.terion.pro/auth/callback
export DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS=https://dosvit.preview.dev.terion.pro
export DOSVIT_LOGTO_ADMIN_REDIRECT_URIS=https://admin.dosvit.preview.dev.terion.pro/oauth2/callback
export DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS=https://admin.dosvit.preview.dev.terion.pro
export DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID=system-validation
export DOSVIT_IDENTITY_MUNICIPALITY_IDS=00000000-0000-4000-8000-000000000001
export DOSVIT_PROVISION_OPERATOR_ID=00000000-0000-4000-8000-000000000002
export DOSVIT_PROVISION_OPERATOR_SUBJECT=operator-validation
export DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID=system-validation
export DOSVIT_PUBLIC_PUBLIC_ORIGIN=https://dosvit.preview.dev.terion.pro
export DOSVIT_PUBLIC_LOGTO_APP_SECRET=public-validation-secret
export DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY=compose-validation-cookie-key-ABCDEFGH-0123456789
DOSVIT_OAUTH2_PROXY_COOKIE_SECRET=$(openssl rand -base64 16)
export DOSVIT_OAUTH2_PROXY_COOKIE_SECRET
export DOSVIT_ADMIN_PUBLIC_ORIGIN=https://admin.dosvit.preview.dev.terion.pro
export DOSVIT_ADMIN_WHITELIST_DOMAINS=.dosvit.preview.dev.terion.pro
export DOSVIT_S3_ACCESS_KEY=compose-validation-access
export DOSVIT_S3_SECRET_KEY=compose-validation-storage
export DOSVIT_IMAGOR_SECRET=compose-validation-imagor
export DOSVIT_IDENTITY_HOST=id.dosvit.preview.dev.terion.pro
export DOSVIT_LOGTO_ENDPOINT=https://id.dosvit.preview.dev.terion.pro
export DOSVIT_TEST_HROMADA_ADMIN_PASSWORD=compose-validation-admin-account
export DOSVIT_TEST_HROMADA_CITIZEN_PASSWORD=compose-validation-citizen-account

docker compose \
  -f "$infra_dir/compose.yaml" \
  -f "$infra_dir/compose.identity.local.yaml" \
  --profile identity-provision \
  config --format json > "$local_identity_rendered_file"

compose_files="-f $infra_dir/compose.yaml -f $infra_dir/compose.authenticated.yaml -f $infra_dir/compose.traefik.yaml"
# shellcheck disable=SC2086
docker compose $compose_files --profile stack config --quiet
# shellcheck disable=SC2086
docker compose $compose_files --profile stack config --format json > "$authenticated_rendered_file"
bun "$infra_dir/validate-authenticated-compose.ts" \
  "$authenticated_rendered_file" \
  "$local_rendered_file"

# The routed preview: base stack, local identity graph, preview overlay, Traefik.
preview_files="-f $infra_dir/compose.yaml -f $infra_dir/compose.identity.local.yaml -f $infra_dir/compose.preview.yaml -f $infra_dir/compose.traefik.yaml"
# shellcheck disable=SC2086
docker compose $preview_files --profile stack --profile identity-provision config --quiet
# shellcheck disable=SC2086
docker compose $preview_files --profile stack --profile identity-provision config --format json > "$preview_rendered_file"
bun "$infra_dir/validate-preview-compose.ts" "$preview_rendered_file"

# The standalone self-hosted overlay (built-in Traefik + optional background services).
export DEPLOYMENT_HOST=dosvit.preview.dev.terion.pro
selfhost_files="$preview_files -f $infra_dir/compose.selfhost.yaml"
# shellcheck disable=SC2086
docker compose $selfhost_files \
  --profile stack \
  --profile identity-provision \
  --profile search \
  --profile jobs \
  --profile geocoding \
  --profile observability \
  config --quiet

