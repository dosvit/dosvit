# DOSVIT

This directory contains the replacement for the legacy DOSVIT platform. The
new system is a modular monorepo: features own their contracts, schema, server
implementation, and Nuxt surfaces, while the product is built and released as
one system.

The legacy source remains under `legacy/` as migration evidence. New runtime
code must not depend on it.

## Current state

The replacement foundation is operational:

- Bun workspaces and Turborepo compose one API, one public Nuxt host, one
  administration Nuxt host, and independently owned feature packages;
- browser-safe, schema-first oRPC contracts are implemented by the API and
  consumed by both Nuxt hosts;
- PostgreSQL uses one platform database and one database per municipality,
  without row-level security;
- the local proof fleet contains three deterministic fictional
  municipalities with separate owners and runtime credentials;
- both Nuxt shells get municipality identity, theme, navigation, and feature
  enablement from the platform database;
- the public shell uses shadcn-vue primitives and the administration shell
  uses Nuxt UI;
- self-hosted Logto has a repeatable three-organization/two-user test seed,
  and a live administration login has completed an organization-scoped
  persistent write;
- the tenant schema contains stable Logto actor projections and append-only
  audit-event storage;
- a resumable legacy migration framework and guarded Core shell importer are
  implemented;
- all 24 compiled feature packages have schema-first contracts, tenant data,
  API implementations, deterministic fixtures, and public/administration Nuxt
  surfaces; the two unused legacy products remain explicitly deferred;
- the legacy-derived theme tokens, fonts, logos, responsive chrome,
  high-contrast/text-size controls, and an all-route Playwright regression
  harness are checked in;
- pinned local profiles provide Versity/Imagor, Meilisearch, Inngest, Mailpit,
  Photon with a Ukraine index, and the OpenTelemetry/Victoria stack.

This is a broad working replacement, not a completed production migration.
The pinned Core export has been transformed and reconciled locally, and one
Core-imported municipality shell has been provisioned and rendered. No private
feature records or real object bytes have been imported, per-feature
real-source migration and production-provider acceptance remain, and all 88
municipality cutovers are still open.

Architecture decision records, operator runbooks, and the Ukrainian
self-hosting guide are in [`docs/adr`](docs/adr/README.md),
[`docs/operators`](docs/operators/container-stack.md), and
[`docs/self-hosting-guide-uk.md`](docs/self-hosting-guide-uk.md).

## Quick local preview

For the database-backed public and administration shells, use the fictional
municipality and keep authentication disabled initially:

```bash
cp .env.example .env
bun install
bun run db:up
bun run db:bootstrap
bun run dev
```

If `.env` already exists, merge any missing names from `.env.example` instead
of replacing local credentials. The development command loads non-secret
defaults from `.env.example` first and then applies `.env` overrides.

Open:

- public site: `http://localhost:3000`;
- administration site: `http://localhost:3001`;
- API: `http://127.0.0.1:4000` with the checked-in defaults.

The configured municipality host is `test.dosvit.localhost`; both Nuxt server
proxies send it to the API, so no hosts-file edit is required. To include the
seeded images and files, run these before `bun run dev`:

```bash
bun run storage:up
bun run storage:bootstrap
bun run storage:seed:test
```

To preview host-based tenant routing, set
`NUXT_PUBLIC_DOSVIT_MUNICIPALITY_HOST=` in `.env`, restart development, and
open `test.dosvit.localhost`, `veselka.dosvit.localhost`, or
`obrii.dosvit.localhost` on port `3000` or `3001`.

Authentication-free mode is intended for visual and isolated UI work. For a
real Logto login and authorized administration mutations, complete the
one-time local identity setup below and then enable the documented auth
settings.

## Whole stack in one command

To run everything from containers instead of from source — no Bun, no
migrations, no seeding by hand:

```bash
bun run stack:env   # optional: generates infra/.env with private credentials
bun run stack:up
```

That builds the repository into images and boots PostgreSQL, object storage,
image processing, the API and both Nuxt hosts with the fictional fleet already
seeded, on <http://localhost:3000> and <http://localhost:3001>. Stop it with
`bun run stack:down`, or `bun run stack:reset` to discard the volumes too.
Authentication is off and search, geocoding and background jobs are left out.

To publish the stack behind Traefik — on `${DEPLOYMENT_HOST}`, `id.`,
`admin.`, `images.` and `storage.` — with Logto running alongside and both
hosts built with authentication:

```bash
bun run stack:env -- --host hromada.example.org
bun run stack:up:routed
```

The second command generates any missing identity credentials into
`infra/.env`, bootstraps Logto's clients from them, and provisions the
fictional organizations and accounts. Details are in
[`infra/README.md`](infra/README.md#routed-preview).

[docs/operators/container-stack.md](docs/operators/container-stack.md) explains
what starts, what does not, which secrets stop being optional once it is
routed, and why.

For standalone VPS/server self-hosting with a built-in Traefik reverse proxy,
automatic Let's Encrypt TLS, backup/restore scripts, and the full Ukrainian
administrator guide, see
[docs/self-hosting-guide-uk.md](docs/self-hosting-guide-uk.md) and
[`infra/selfhost.sh`](infra/selfhost.sh).

## Shared preview

The same seeded public site can be published on a URL instead of a laptop:
point a Netlify project at this repository and run `netlify db init`. Every
deploy then seeds the fictional fleet into its own database branch and builds
`@dosvit/public-web` against it. See
[docs/operators/netlify-preview.md](docs/operators/netlify-preview.md) for the
setup, the wiring, and what a preview deliberately cannot do — there is no
identity provider, no image processing, and no search behind it.

## Local database proof

The bootstrap provisions:

- `dosvit_platform`, containing municipality routing, tenant-database
  registry, feature enablement, and migration ledgers;
- `dosvit_test_hromada`, `dosvit_test_veselka`, and `dosvit_test_obrii`,
  containing isolated business data for three fictional municipalities;
- separate non-login owners and constrained runtime roles for every product
  database.

The fixtures use fixed IDs and timestamps, reserved local hosts, and
non-personal `.test` contact data. They are suitable for repeatable assertions
and are guarded against accidental use as production data.

```bash
cp .env.example .env
bun install
bun run db:up
bun run db:bootstrap
bun run db:verify:test
bun run integration:test
```

`db:bootstrap` and `db:verify:test` may be run repeatedly. Verification
constructs empty, current, and behind municipality databases; injects a fleet
migration failure; resumes it; rejects checksum drift; and checks
database-credential isolation.

Run `bun run db:generate` only after changing a platform or feature-owned
Drizzle schema. Generated migrations are committed to `migrations/`.

## Local identity provisioning

Provision all local database and Logto identity settings with one repeatable
command:

```bash
bun run identity:provision
```

The **only required values** are this canonical pair in ignored `infra/.env`:

```dotenv
DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID=...
DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET=...
```

Logto OSS cannot create its first trusted Management API client through that
same client. Once per new Logto volume, run `bun run identity:bootstrap`, open
`http://localhost:3302`, create the first local administrator, then create one
machine-to-machine application with the built-in **Logto Management API
access** role and copy its ID/secret to `infra/.env`. Public/Admin application
secrets are deliberately outside this command.

Compose then owns the full convergence order: PostgreSQL readiness; local
platform/tenant database bootstrap, migrations, and fictional fleet seed;
Logto database bootstrap, pinned migration, and privilege lockdown; healthy
OIDC discovery; identity apply; supported-API verification; and a real second
apply. It provisions the DOSVIT API resource/scopes, organization template scopes and
roles, system and fictional municipality organizations, fictional memberships,
security policy, Account Center origins, and platform organization bindings.
All other local values have deterministic Compose-only defaults.

Success ends with structured JSON containing `outcome: "unchanged"`. Rerun the
same command to repair drift; already-correct resources and municipality
bindings are not rewritten. Follow the graph with
`bun run identity:provision:logs`. Credential values, passwords, and Logto user
subjects are never printed, and the provisioner never writes Logto internal
tables. More detail is in [`infra/README.md`](infra/README.md).

## Development and validation

Start the API and both Nuxt hosts with:

```bash
bun run dev
```

The public host uses port `3000`, administration uses `3001`, and the API uses
`4000`. Authentication is opt-in for isolated UI work and is enabled through
the private settings documented in `apps/admin-web/README.md`.

Run the repository gates with:

```bash
bun run check
bun run build
bun run integration:test
./infra/validate-compose.sh
```

Compose profiles provide pinned local Logto, Versity, Imagor, Inngest,
Mailpit, Meilisearch, Photon, OpenTelemetry, VictoriaMetrics, VictoriaLogs,
VictoriaTraces, and Grafana services. Their relevant application adapters and
guarded integration proofs are implemented. Start the reproducible
Ukraine-only Photon profile and prove forward/reverse lookup with:

```bash
bun run geocoding:up
bun run geocoding:test:integration
```

See [`infra/README.md`](infra/README.md) for every optional capability,
resource expectation, bootstrap guard, and proof command.

## Core shell dry-run

The real non-personal Core export can be parsed into a deterministic migration
plan without connecting to PostgreSQL:

```bash
DOSVIT_CORE_EXPORT_PATH=migrations/legacy/core/module_municipality.sql \
DOSVIT_CORE_MANIFEST_PATH=migrations/legacy/core/2026-07-30.manifest.json \
bun run migration:core-shell
```

The current dry-run transforms 3,818 allowlisted records for all 88 current
municipalities and performs zero writes. It exits nonzero because five source
decisions require reviewed, version-controlled exceptions before apply.
See [`migrations/legacy/core/README.md`](migrations/legacy/core/README.md) for
the guarded workflow.
