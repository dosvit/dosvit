# ADR 0004: Database per municipality

- Status: Accepted
- Date: 2026-07-30

## Context

Municipality isolation is important, PostgreSQL RLS was rejected as too
operationally difficult, and schema-per-municipality still leaves one
application credential able to cross tenants.

## Decision

Use one platform PostgreSQL database plus one same-shaped ordinary database per
municipality, initially in a shared cluster. Use no RLS and no dynamic
`search_path`. The platform registry maps trusted municipality IDs to immutable
database metadata. A server-only router opens bounded lazy tenant pools. One
checksummed tenant migration stream is applied to the whole fleet.

## Consequences

- Normal credentials can be denied access to every other product database.
- Tenant databases can be dumped, restored, moved, or deleted independently.
- Cross-database foreign keys and transactions are impossible.
- Fleet migration state, connection limits, partial failure, and drift are
  explicit platform responsibilities.

## Required proof

Three-database empty/previous/failure/resume tests, credential denial,
backup/restore, fleet timing, and behind-database promotion blocking are
mandatory.
