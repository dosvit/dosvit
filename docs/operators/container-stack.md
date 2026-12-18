# The containerised stack

## Purpose

One command builds the repository into images and boots the whole seeded site:
PostgreSQL, object storage, image processing, the API, the public site and the
administration site, with the fictional test fleet already in the database.

```bash
bun run stack:up
```

- public site: <http://localhost:3000>
- administration site: <http://localhost:3001>
- API: <http://127.0.0.1:4000>

`bun run stack:logs` follows them, `bun run stack:down` stops them, and
`bun run stack:reset` also discards the volumes so the next start seeds from
nothing. The first build takes several minutes — two Nuxt builds and a
workspace install — and later starts reuse the layer cache.

This is the same fictional fleet `bun run dev` serves, so it is a way to hand
somebody the whole product without asking them to install Bun, run migrations
or learn the repository. It is not a production topology: see
`infra/k8s` for that.

## Credentials

Every setting has a working default in `compose.yaml`, so the stack starts
without any configuration. To give an installation credentials that are not
published in this repository:

```bash
bun run stack:env                              # writes infra/.env
bun run stack:env -- --host hromada.example.org
bun run stack:env -- --rotate                  # replace what is already there
```

It writes **`infra/.env`**, not the repository root one. Compose resolves
`${…}` against the project directory, which is the directory holding the
compose file; the root `.env` is a different file for a different job
(`bun run dev`), and keeping them apart means generating credentials for a
deployment cannot rotate the ones a developer is running against. The file is
written owner-only, and `.gitignore` already covers it.

Re-running preserves what is already there, so it is safe to run before every
start; only `--rotate` replaces values. Two things it will not do:

- **Rotate the PostgreSQL administrator password while the cluster exists.**
  PostgreSQL applies `POSTGRES_PASSWORD` once, when it initialises the data
  directory, and ignores it afterwards — so a new one would not change the
  cluster, only lock the seeder out of it. The volume decides, and
  `bun run stack:reset` is how you start over.
- **Touch anything else about an existing fleet.** The role passwords *are*
  rotatable: the provisioner re-applies them on every `db:bootstrap`, which
  the seeder runs on every start.

Generated values reach the containers because `compose.yaml` reads each of
them through `${…}` rather than relying on the built-in defaults. Without that
the file would be written, and silently ignored.

## What starts

`bun run stack:up` is the loopback-only, unauthenticated developer stack:

| Service | Role |
| --- | --- |
| `postgres` | The platform database and three fictional tenant databases |
| `versity` | S3-compatible object storage on a posix volume |
| `versity-bucket` | Creates the bucket directory, then exits |
| `imagor` | Real image transforms, backed by versity |
| `seed` | Provisions, migrates and seeds the fictional fleet, then exits |
| `dosvit-api` | The Bun API, waiting for `seed` to finish |
| `public-web`, `admin-web` | The two Nuxt hosts, waiting for a healthy API |

Both web hosts build with authentication **off**. The administration site is
therefore open to anyone who can reach the port, which is why every port is
published on `127.0.0.1` only. Never attach this mode to public routing or use
it for a real municipality.

## Authenticated Compose deployment

Shared preview and production-like Compose deployments add
`infra/compose.authenticated.yaml`. Validate and inspect the rendered graph
before starting it:

```bash
bun run compose:validate
bun run stack:config:authenticated
bun run stack:up:authenticated
bun run stack:logs:authenticated
```

This is the production-like graph with externally managed identity. The
self-bootstrapping preview that `stack:up:routed` starts is described under
[Behind a reverse proxy](#behind-a-reverse-proxy).

`stack:up:authenticated` keeps entry ports on loopback. The overlay adds the
Logto database lifecycle, pinned Logto service, identity reconciliation
services, and oauth2-proxy. It builds Public Web with Logto enabled, builds
Admin Web in authenticated upstream mode, removes Admin Web's host port, and
publishes only oauth2-proxy on `127.0.0.1:${DOSVIT_OAUTH2_PROXY_PORT:-4180}`.

The current Compose dependency graph is fail-closed and executes:

1. `logto-database-bootstrap`;
2. `platform-migration`;
3. `logto-migration`, followed by `logto-database-lockdown` and Logto discovery
   readiness;
4. `identity-dry-run`, `identity-apply`, and `identity-unchanged` (the final
   service verifies `"outcome":"unchanged"`);
5. `seed`, which runs the production tenant fleet migration; and
6. `dosvit-api`, Public Web, private Admin Web, and oauth2-proxy.

The externally managed inputs and exact Kubernetes Secret keys are documented
in the [production deployment baseline](./production-deployment-runbook.md).
For Compose, place credentials in ignored `infra/.env`. The authentication-
specific required names are:

- non-secret/control-plane values:
  `DOSVIT_LOGTO_ENDPOINT`, `DOSVIT_LOGTO_API_RESOURCE`,
  `DOSVIT_LOGTO_MANAGEMENT_API_RESOURCE`,
  `DOSVIT_LOGTO_PUBLIC_APPLICATION_ID`,
  `DOSVIT_LOGTO_ADMIN_APPLICATION_ID`,
  `DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS`,
  `DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS`,
  `DOSVIT_LOGTO_ADMIN_REDIRECT_URIS`,
  `DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS`,
  `DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID`,
  `DOSVIT_IDENTITY_MUNICIPALITY_IDS`, `DOSVIT_PUBLIC_PUBLIC_ORIGIN`,
  `DOSVIT_ADMIN_PUBLIC_ORIGIN`, `DOSVIT_ADMIN_WHITELIST_DOMAINS`,
  `DOSVIT_PROVISION_OPERATOR_ID`, `DOSVIT_PROVISION_OPERATOR_SUBJECT`,
  `DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID`, and optional
  `DOSVIT_PROVISION_OPERATOR_DISPLAY_NAME`;
- secrets: `DOSVIT_POSTGRES_ADMIN_PASSWORD`,
  `DOSVIT_LOGTO_DATABASE_PASSWORD`, `DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID`,
  `DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET`,
  `DOSVIT_PUBLIC_LOGTO_APP_SECRET`,
  `DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY`,
  `DOSVIT_LOGTO_ADMIN_APPLICATION_SECRET`, and
  `DOSVIT_OAUTH2_PROXY_COOKIE_SECRET`; and
- database inputs: `DOSVIT_PLATFORM_DATABASE_URL` and the host path
  `DOSVIT_TENANT_DATABASE_CREDENTIALS_FILE`.

The public and admin Logto application IDs, their client secrets, the
Management client, and the system organization ID are first-bootstrap inputs;
the provisioner does not invent or recover them. See
[Logto operations](./logto-operations.md).

## The two-names problem

A container reaches object storage as `versity:7070`; a browser can only reach
the port published on the host, `localhost:7070`. Most settings only ever need
one of the two, and the stack gives each the right one:

- **Image URLs** are generated by the API and never fetched by it, so
  `DOSVIT_IMAGOR_PUBLIC_URL` is the browser's name throughout.
- **`exists` / `stat` / uploads** are server-side, so `DOSVIT_S3_ENDPOINT` is
  the internal name.
- **Download URLs** are signed by the API and followed by the browser, so they
  need both: `DOSVIT_S3_PUBLIC_ENDPOINT` is the browser's name, and the URL is
  signed against it. A SigV4 signature covers the host, so a URL signed for
  one name and fetched at the other is rejected — the two cannot be swapped
  after the fact.

Imagor URLs are signed here rather than unsigned, because an unsigned Imagor
endpoint is only accepted on loopback and the seeder reaches Imagor by service
name.

## Behind a reverse proxy

`infra/compose.traefik.yaml` is an authenticated-only overlay that puts the
browser-facing services on Traefik and rewrites the URLs the API generates to
match. It is layered over one of two identity overlays.

### The routed preview

```bash
bun run stack:env -- --host hromada.example.org
bun run stack:config:routed    # optional: inspect the rendered graph
bun run stack:up:routed
```

`stack:up:routed` composes the base stack, `infra/compose.identity.local.yaml`,
`infra/compose.preview.yaml` and the Traefik overlay. It keeps the local
database runtime and fictional fleet and adds Logto, authenticated builds of
both Nuxt hosts, oauth2-proxy in front of Admin Web, and the local identity
graph. Nothing is typed into a Console:

1. the command first reruns `stack:env`, which derives the identity hostname,
   origins and callback URLs from `DEPLOYMENT_HOST` and generates the Logto
   client identifiers, secrets, cookie keys and fictional account passwords
   that are still missing from `infra/.env` (existing values are kept;
   `--rotate` replaces them);
2. the base `seed` bootstraps and seeds the fleet, then the Logto database is
   bootstrapped, migrated with the pinned Logto CLI and locked down;
3. `identity-logto-clients-local` writes the Management client, the Public Web
   and Admin Web applications and the system organization straight into
   Logto's database, keyed by the identifiers in `infra/.env` — the one
   DOSVIT tool that touches Logto's tables, because Logto OSS offers only its
   Console for the first Management client;
4. Logto starts, issuing for `https://id.${DEPLOYMENT_HOST}` behind Traefik
   while in-stack callers reach it as `logto:3301`;
5. the local identity graph applies, verifies and re-applies (the last run
   must report `"outcome":"unchanged"`); and
6. the API, Public Web, private Admin Web and oauth2-proxy start.

oauth2-proxy validates the public issuer but skips OIDC discovery and redeems
codes and fetches keys inside the network, so bringing the stack up never
waits on public DNS or certificate issuance. Sign in at
`admin.${DEPLOYMENT_HOST}` as `dosvit_test_hromada_admin` with
`DOSVIT_TEST_HROMADA_ADMIN_PASSWORD` from `infra/.env`.

### The production-like release

```bash
bun run stack:env -- --host hromada.example.org
# Add the authenticated values listed above to infra/.env.
bun run stack:config:authenticated:routed
bun run stack:up:authenticated:routed
```

`stack:env` generates the storage/image credentials and routing defaults; for
this shape it does not create Logto clients, application secrets, the system
organization, or production database credentials — those are the externally
managed first-bootstrap inputs.

| Host | Service | Why a browser reaches it |
| --- | --- | --- |
| `${DEPLOYMENT_HOST}` | `public-web` | the public site and public Logto session |
| `admin.${DEPLOYMENT_HOST}` | `oauth2-proxy` | the sole administration entry point |
| `${DOSVIT_IDENTITY_HOST}` | `logto` port `3301` | OIDC and end-user identity routes |
| `images.${DEPLOYMENT_HOST}` | `imagor` | every page references absolute image URLs |
| `storage.${DEPLOYMENT_HOST}` | `versity` | presigned download URLs point straight at it |

`admin-web` has no Traefik labels, host-published port, or membership in the
public Traefik network. oauth2-proxy removes browser-supplied authorization and
managed profile headers, sets a verified Logto ID token as the upstream bearer
token, and sends requests to private `admin-web:3000`. The API independently
verifies that signed token. `X-Forwarded-User`, `X-Forwarded-Email`,
`X-Forwarded-Preferred-Username`, `X-Forwarded-Groups`, and similar headers are
presentation-only and never authorize or select a municipality.

`DEPLOYMENT_SCHEME` (default `https`), `DEPLOYMENT_CERT_RESOLVER` (default
`letsencrypt`) and `DEPLOYMENT_NETWORK` (default `dokploy-network`) are the
remaining knobs, and `bun run stack:config:routed` prints the rendered result
without starting anything.

The API is **not** routed. Browsers never call it — they call the Nuxt host's
own `/rpc`, which proxies inside the network — so publishing it would expose
the whole RPC surface for nothing.

Routing and URL generation move together on purpose. A presigned download is
signed for the host the browser will send, so `DOSVIT_S3_PUBLIC_ENDPOINT` has
to be `storage.${DEPLOYMENT_HOST}` the moment that is where the browser goes;
the overlay sets it alongside the labels rather than leaving the two to be
kept in step by hand. (An Imagor signature covers only the path, so that one
survives a change of host, but it is set in the same place for the same
reason.) TLS terminating at Traefik is fine: a SigV4 signature covers the host
and path, never the scheme.

The overlay refuses to render until `DOSVIT_S3_ACCESS_KEY`,
`DOSVIT_S3_SECRET_KEY` and `DOSVIT_IMAGOR_SECRET` are set. Object storage and
image transforms become internet-facing here, and the repository's local
defaults are published in this repository: the access key would let anyone
write to the bucket and the signing secret would let anyone transform anything
in it.

Both routed shapes are authenticated, but they remain single-host Compose
topologies rather than an HA or disaster-recovery design. The preview also
keeps the local database runtime and fictional fleet; use only reviewed real
data, secrets, DNS, TLS, backups, and external access controls on the
production-like release.

## What is left out

`search`, `geocoding`, `jobs`, `mail`, and `observability` remain separate
Compose profiles. The unauthenticated base stack also omits identity, while the
authenticated and routed stack includes Logto and oauth2-proxy. The API treats
search, geocoding, and the job publisher as optional and degrades exactly as
`bun run dev` does without them. To add one, start it alongside:

```bash
docker compose -f infra/compose.yaml --profile stack --profile search up -d
```

Search additionally needs `DOSVIT_MEILISEARCH_URL` on the `api` service and a
worker to build the projections, so it is more than a profile flag.

## Authenticated health, shutdown, and recovery

For the loopback authenticated stack, `--wait` requires Compose health and
one-shot dependencies to succeed. For routed mode, inspect status because the
start command intentionally does not use `--wait`:

```bash
docker compose -f infra/compose.yaml -f infra/compose.authenticated.yaml \
  -f infra/compose.traefik.yaml --profile stack ps
docker compose -f infra/compose.yaml -f infra/compose.authenticated.yaml \
  -f infra/compose.traefik.yaml --profile stack logs \
  logto identity-dry-run identity-apply identity-unchanged oauth2-proxy
```

Require Logto discovery health, successful completion of all three identity
services, `unchanged` from the last one, API/Public/Admin readiness, and an
admin request that redirects through oauth2-proxy. Stop with the matching
configuration so the correct project graph is removed:

```bash
bun run stack:down:authenticated
bun run stack:down:routed
```

Do not use `stack:reset` or `down --volumes` as an authentication repair: they
delete local database/storage volumes. If identity reconciliation fails, keep
Logto and PostgreSQL data, correct the configuration or reviewed drift, rerun
dry-run/apply/unchanged, and recreate workloads. Never recover by routing
traffic directly to Admin Web or by deleting Logto organizations,
applications, memberships, or platform bindings. See
[Authentication troubleshooting](./authentication-troubleshooting.md) and
[Logto operations](./logto-operations.md).

## Troubleshooting

**`bun run stack:up` rebuilds everything every time** — the build context is
the repository, so a change to any tracked file invalidates the workspace
layer. That is correct; only the install layer is expensive and it is cached
on `bun.lock`.

**The seeder exits non-zero with a refusal to seed** — both seeders check that
their target is unmistakably a test environment. Inside the stack that check
is satisfied by `DOSVIT_ALLOW_REMOTE_TEST_SEED`, already set on the `seed`
service. If you pointed the stack at a database of your own, it will refuse,
and it is right to.

**Images 404 but pages render** — Imagor could not read from versity. Check
`docker compose -f infra/compose.yaml logs imagor` and that the bucket
directory exists in the `dosvit-object-data` volume.

**A download link 404s** — `DOSVIT_S3_PUBLIC_ENDPOINT` does not match the port
versity is published on. It is the name the browser uses, not the one the API
dials.
