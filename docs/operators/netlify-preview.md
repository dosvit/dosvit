# Seeded Netlify deploy preview

## Purpose

Point a Netlify project at this repository and every deploy publishes
`@dosvit/public-web` against a freshly seeded copy of the fictional test fleet
— the same three municipalities, the same fixtures, the same imagery a
developer sees after `bun run seed:test`. It exists so a change to the public
site can be looked at, on a URL, without anyone installing Docker.

It is a rehearsal of the fictional fleet, not of production. Every record it
serves is invented, no real identity provider is attached, and nothing written
through it survives the next deploy.

## Setup

1. Create a Netlify project from this repository. `netlify.toml` at the root
   supplies the build command, the publish directory and the functions
   directory; leave the base directory unset.
2. Provision the database:

```bash
netlify db init
```

   That sets `NETLIFY_DB_URL` for builds, functions and every deploy preview.
   Deploy previews get their own database branch, so seeding one never touches
   another. To use a database of your own instead, set
   `DOSVIT_PREVIEW_DATABASE_URL` to a PostgreSQL URL.
3. Deploy. The first build takes a few minutes; most of it is `nuxt build`.

Nothing else has to be configured. Role passwords, the object-store keys and
the Imagor signing secret are all derived from the database URL's own password
(`infra/netlify/preview-environment.ts`), so the build that seeds the fleet and
the function that serves it agree without a shared secret in this repository.

### Optional settings

| Variable | Effect |
| --- | --- |
| `DOSVIT_PREVIEW_MUNICIPALITY_HOST` | Which seeded municipality the site serves. Defaults to `test.dosvit.localhost`; `veselka.dosvit.localhost` and `obrii.dosvit.localhost` are also seeded. |
| `NUXT_DOSVIT_API_BASE_URL` | Where the SSR host reaches the API. The build points it at `${DEPLOY_PRIME_URL}/.netlify/functions/api`; override it when the site answers on a custom domain. |
| `DOSVIT_PREVIEW_DATABASE_URL` | A database of your own instead of Netlify DB. Add `?sslmode=disable` for a loopback cluster. |

## What the build does

`infra/netlify/build.sh`, in order:

1. `bun install --frozen-lockfile` at the workspace root.
2. `infra/netlify/seed-preview-database.ts` — derives the fleet's coordinates
   from `NETLIFY_DB_URL` and runs the repository's own `db:bootstrap`,
   `db:reset:test` and `db:seed:test`. About fifteen seconds.
3. `nuxt build` with `NITRO_PRESET=netlify` and public authentication off.
4. Moves Nitro's SSR handler from `apps/public-web/.netlify/functions-internal`
   to the repository root, where Netlify looks for it.
5. `infra/netlify/publish-preview-media.ts` — regenerates the 156 seeded
   originals from their fixture rows and writes them into the published
   directory.

## How the pieces are wired

```
browser ──▶ /                        Nitro SSR handler (functions-internal)
        ──▶ /rpc/*                   Nitro proxy ──▶ /.netlify/functions/api
        ──▶ /.netlify/functions/imagor/…  302 ──▶ /__s3/…
        ──▶ /__s3/…                  published static originals
                                     Netlify DB (branch per deploy preview)
```

The API is the real one: `infra/netlify/functions/api.ts` mounts
`createApiRuntime` from `@dosvit/api/runtime`, the same composition root the
Bun server uses. Netlify matches functions before redirects and before static
assets, and Nitro's SSR handler already claims `/*`, so both DOSVIT functions
stay on their reserved `/.netlify/functions/` URLs rather than competing for a
prettier path.

## What a preview cannot do

- **No identity provider.** Logto is a container. `DOSVIT_PUBLIC_AUTH_ENABLED`
  is off, so member sign-in is absent and anything behind it is unreachable.
  The administration app is not published for the same reason.
- **No image processing.** Imagor is a container. Transform URLs resolve to
  the unresized original and the browser scales it; a thumbnail therefore
  costs its full-size bytes.
- **No renamed downloads.** A static asset cannot honour the
  `response-content-disposition` of a presigned URL, so a document arrives
  under its object key rather than its original filename.
- **No search, geocoding or background jobs.** Meilisearch, Photon and Inngest
  are containers; the API treats all three as optional and the features that
  use them degrade rather than fail.
- **No writes that outlive the deploy.** The next build resets the fleet.

## Adding the administration app

Create a second Netlify project from the same repository with the base
directory set to `apps/admin-web`, and give it a `netlify.toml` that mirrors
the root one. It needs `DOSVIT_ADMIN_AUTH_ENABLED=false` and the same
`NETLIFY_DB_URL`; the seeding step belongs to whichever site builds first.

## Troubleshooting

**`No preview database is configured`** — the build found none of
`NETLIFY_DB_URL`, `NETLIFY_DATABASE_URL` or `DOSVIT_PREVIEW_DATABASE_URL`. Run
`netlify db init`.

**`must be able to SET ROLE` or `permission denied to alter role`** — the
database's administrator is neither a superuser nor a `CREATEROLE` role. The
provisioner accommodates a `CREATEROLE` administrator (see
`packages/database/src/provision-local-databases.ts`) but cannot create a fleet
without one.

**Pages render but every panel reports an error** — the SSR host cannot reach
the API. Check `NUXT_DOSVIT_API_BASE_URL` against the site's real origin.

**Images 404** — the media step did not run, or the fixtures changed without
the database being reseeded. Both are fixed by a clean redeploy.
