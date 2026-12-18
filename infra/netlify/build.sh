#!/usr/bin/env bash
#
# Builds the public site for a Netlify deploy preview seeded with the
# fictional fleet.
#
# Netlify runs this from `apps/public-web` (the site's base directory), but
# everything up to the Nuxt build is a workspace-wide concern, so the script
# takes itself back to the repository root first.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"

# Netlify installs dependencies before running the build command, but only for
# the site's base directory; a second install at the root is a no-op when that
# already covered the workspace and the difference between a build and a
# resolution error when it did not.
echo "--- Installing workspace dependencies"
bun install --frozen-lockfile

echo "--- Seeding the preview database"
bun infra/netlify/seed-preview-database.ts

echo "--- Building @dosvit/public-web"
: "${DEPLOY_PRIME_URL:=${URL:?Netlify must provide DEPLOY_PRIME_URL or URL}}"
cd apps/public-web
CI=true \
NUXT_TELEMETRY_DISABLED=1 \
NITRO_PRESET=netlify \
NODE_ENV=production \
DOSVIT_PUBLIC_AUTH_ENABLED=false \
DOSVIT_PUBLIC_WEB_APP_VERSION="${COMMIT_REF:-preview}" \
NUXT_PUBLIC_DOSVIT_API_BASE_URL="${DEPLOY_PRIME_URL}/.netlify/functions/api" \
NUXT_PUBLIC_DOSVIT_MUNICIPALITY_HOST="${DOSVIT_PREVIEW_MUNICIPALITY_HOST:-test.dosvit.localhost}" \
  node node_modules/nuxt/bin/nuxt.mjs build
cd "$root"

# Nitro writes its SSR handler to `<nuxt root>/.netlify/functions-internal`,
# and Netlify looks for that directory beside the configuration file. The
# generated function imports only its own siblings, so relocating the whole
# directory is a move rather than a rewrite.
echo "--- Relocating the SSR handler for Netlify"
rm -rf "$root/.netlify/functions-internal"
mkdir -p "$root/.netlify"
mv apps/public-web/.netlify/functions-internal "$root/.netlify/functions-internal"

echo "--- Publishing seeded media"
bun infra/netlify/publish-preview-media.ts "$root/apps/public-web/dist"

echo "--- Preview build complete"
