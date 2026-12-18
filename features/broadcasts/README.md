# Broadcasts feature

Broadcasts is a statically composed municipality feature for council-meeting
recordings and surveillance streams. It owns its oRPC-backed domain,
PostgreSQL schema, repository/router, public Nuxt pages, and admin Nuxt pages;
the common hosts provide chrome, tenant resolution, Logto authorization, and
the oRPC client.

## Routes and behavior

- Public: `/broadcasts` and `/broadcasts/:broadcastId`.
- Admin: `/broadcasts`, `/broadcasts/about`,
  `/broadcasts/new/:videoKind`, and `/broadcasts/:broadcastId`.
- `publishedAt` from the legacy system is an event time. A published record
  remains public even when that event time is in the future.
- Board recordings may reference exact Documents session/convocation IDs.
  Surveillance rows cannot carry governance references.
- About content is stored as canonical Tiptap JSON plus sanitized HTML, one
  row per video kind.
- Feature disablement is platform configuration: it hides the public module
  without deleting municipality data.

## Persistence

The base schema is journaled in `migrations/tenant/0011_broadcasts.sql`.
Because journaled migrations are immutable, its omitted cover reference is
repaired only by `migrations/tenant/0032_yielding_killraven.sql`. The repair
adds nullable `broadcast_videos.cover_object_id`, a `RESTRICT` foreign key to
`stored_objects`, and a unique index. CRUD validates ready image ownership and
persists the reference. The administration UI supports upload, preview,
removal, and thumbnails; public cards and details render responsive Imagor
URLs and expose presentation-safe social metadata.

## Legacy migration

`@dosvit/legacy-migration/broadcasts` implements the strict importer. It:

- admits only serving `0.0.4-beta.12` and `0.0.4-beta.13` exports;
- rejects all older/unknown versions and v1 or mixed-schema residue;
- binds reviewed decisions to exact export, schema, and timezone evidence;
- requires explicit About, YouTube-conflict, discarded-row, and Documents
  mappings rather than guessing;
- verifies selected cover bytes before copying and before ready metadata;
- uses deterministic IDs, atomic checkpoints/mappings/audit, resume-safe
  batches, completed-checkpoint immutability, and exact reconciliation;
- retains data for inactive municipalities while producing no public routes.

Focused commands are `bun --filter @dosvit/legacy-migration test:broadcasts`
and `bun --filter @dosvit/legacy-migration test:broadcasts:integration`.
The fictional source factory supports all three repeatable test
municipalities, both serving versions, and active/inactive assignments without
personal data or live YouTube requests.
