# syntax=docker/dockerfile:1.7

ARG BUN_IMAGE=oven/bun:1.3.14-alpine@sha256:5acc90a93e91ff07bf72aa90a7c9f0fa189765aec90b47bdbf2152d2196383c0
ARG SOURCE_DATE_EPOCH=0

FROM ${BUN_IMAGE} AS bun-base
ARG SOURCE_DATE_EPOCH
RUN case "${SOURCE_DATE_EPOCH}" in \
      ''|*[!0-9]*) exit 1 ;; \
    esac
ENV SOURCE_DATE_EPOCH=${SOURCE_DATE_EPOCH}
# Floors, not exact pins: Alpine keeps only the newest patch of each package
# in its index, so an exact pin stops resolving as soon as the next fix
# ships. The floor is the audited fix; anything newer is accepted.
RUN apk add --no-cache \
    'libcrypto3>=3.5.7-r0' \
    'libssl3>=3.5.7-r0'

FROM bun-base AS workspace
WORKDIR /workspace
RUN apk add --no-cache nodejs
COPY . .
# Host file modes leak into the image, and the runtime user is not root.
RUN find . -exec touch -d "@${SOURCE_DATE_EPOCH}" {} + \
    && chmod -R a+rX .
# Share downloaded packages across targets without shipping the cache.
# Limit parallel requests and retry an interrupted transfer once.
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --frozen-lockfile --network-concurrency=12 || \
    (sleep 2 && bun install --frozen-lockfile --network-concurrency=12)

FROM bun-base AS production-workspace
WORKDIR /workspace
COPY . .
# Host file modes leak into the image, and the runtime user is not root.
RUN find . -exec touch -d "@${SOURCE_DATE_EPOCH}" {} + \
    && chmod -R a+rX .

FROM production-workspace AS api-production-workspace
RUN --mount=type=cache,target=/root/.bun/install/cache \
    set -- bun install --frozen-lockfile --network-concurrency=12 --omit=dev --omit=peer --filter @dosvit/api \
    && ("$@" || (sleep 2 && "$@")) \
    && find /workspace -exec touch -d "@${SOURCE_DATE_EPOCH}" {} +

FROM production-workspace AS jobs-production-workspace
RUN --mount=type=cache,target=/root/.bun/install/cache \
    set -- bun install --frozen-lockfile --network-concurrency=12 --omit=dev --omit=peer --filter @dosvit/jobs \
    && ("$@" || (sleep 2 && "$@")) \
    && find /workspace -exec touch -d "@${SOURCE_DATE_EPOCH}" {} +

FROM workspace AS public-web-build
WORKDIR /workspace/apps/public-web
# Whether the Logto module is compiled in at all. Unlike the API base URL and
# the municipality host, which Nitro reads from the environment at startup,
# this decides the module list and so can only be chosen while building.
ARG DOSVIT_PUBLIC_AUTH_ENABLED=true
ENV CI=true \
    NUXT_TELEMETRY_DISABLED=1 \
    NITRO_PRESET=bun \
    NODE_ENV=production \
    DOSVIT_PUBLIC_AUTH_ENABLED=${DOSVIT_PUBLIC_AUTH_ENABLED} \
    DOSVIT_LOGTO_ENDPOINT=https://identity.build.invalid \
    DOSVIT_LOGTO_API_RESOURCE=https://api.build.invalid \
    DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID=system-organization-build-placeholder \
    DOSVIT_PUBLIC_PUBLIC_ORIGIN=https://public.build.invalid \
    DOSVIT_PUBLIC_LOGTO_APP_ID=public-build-placeholder \
    DOSVIT_PUBLIC_LOGTO_APP_SECRET=build-placeholder-not-valid-at-runtime \
    DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY=build-placeholder-not-valid-at-runtime-000000000000 \
    NUXT_PUBLIC_DOSVIT_API_BASE_URL=http://dosvit-api:4000
RUN node node_modules/nuxt/bin/nuxt.mjs prepare
RUN node node_modules/nuxt/bin/nuxt.mjs build \
    && find .output -exec touch -d "@${SOURCE_DATE_EPOCH}" {} +

FROM workspace AS admin-web-build
WORKDIR /workspace/apps/admin-web
# See the note on the public build: this one is a build-time decision too.
ARG DOSVIT_ADMIN_AUTH_ENABLED=true
ENV CI=true \
    NUXT_TELEMETRY_DISABLED=1 \
    NITRO_PRESET=bun \
    NODE_ENV=production \
    DOSVIT_ADMIN_AUTH_ENABLED=${DOSVIT_ADMIN_AUTH_ENABLED} \
    DOSVIT_LOGTO_ENDPOINT=https://identity.build.invalid \
    DOSVIT_LOGTO_API_RESOURCE=https://api.build.invalid \
    DOSVIT_ADMIN_PUBLIC_ORIGIN=https://admin.build.invalid \
    NUXT_LOGTO_APP_ID=admin-build-placeholder \
    NUXT_LOGTO_APP_SECRET=build-placeholder-not-valid-at-runtime \
    NUXT_LOGTO_COOKIE_ENCRYPTION_KEY=build-placeholder-not-valid-at-runtime-000000000000 \
    NUXT_PUBLIC_DOSVIT_API_BASE_URL=http://dosvit-api:4000
RUN node node_modules/nuxt/bin/nuxt.mjs prepare
RUN node node_modules/nuxt/bin/nuxt.mjs build \
    && find .output -exec touch -d "@${SOURCE_DATE_EPOCH}" {} +

# The one-shot seeder for the self-contained stack.
#
# It runs from the full workspace rather than a pruned one because seeding is a
# development-time job: the fixtures, the migrator and the provisioner all live
# outside the API's production dependency closure. It exits when the fleet is
# ready, and the services that need a seeded database wait on that.
FROM workspace AS seed
WORKDIR /workspace
ENV NODE_ENV=development \
    DOSVIT_POSTGRES_PORT=5432
CMD ["bun", "run", "stack:seed"]

FROM api-production-workspace AS api
ENV NODE_ENV=production \
    DOSVIT_API_HOST=0.0.0.0 \
    DOSVIT_API_PORT=4000
EXPOSE 4000
USER bun
STOPSIGNAL SIGTERM
CMD ["bun", "--filter", "@dosvit/api", "start"]

FROM jobs-production-workspace AS jobs
ENV NODE_ENV=production \
    DOSVIT_JOBS_HEALTH_HOST=0.0.0.0 \
    DOSVIT_JOBS_HEALTH_PORT=8091
EXPOSE 8091
USER bun
STOPSIGNAL SIGTERM
CMD ["bun", "--filter", "@dosvit/jobs", "start"]

FROM bun-base AS public-web
WORKDIR /app
ENV NODE_ENV=production \
    NITRO_HOST=0.0.0.0 \
    NITRO_PORT=3000
COPY --from=public-web-build --chown=bun:bun /workspace/apps/public-web/.output ./
EXPOSE 3000
USER bun
STOPSIGNAL SIGTERM
CMD ["bun", "server/index.mjs"]

FROM bun-base AS admin-web
WORKDIR /app
ENV NODE_ENV=production \
    NITRO_HOST=0.0.0.0 \
    NITRO_PORT=3000
COPY --from=admin-web-build --chown=bun:bun /workspace/apps/admin-web/.output ./
EXPOSE 3000
USER bun
STOPSIGNAL SIGTERM
CMD ["bun", "server/index.mjs"]
