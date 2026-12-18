# ADR 0011: Rebuildable Meilisearch projections

- Status: Accepted
- Date: 2026-07-30

## Context

Some retained features need typo-tolerant full-text search and autocomplete.
Search must not become another authoritative data store or bypass municipality
and publication authorization.

## Decision

PostgreSQL remains authoritative. Feature-owned Inngest jobs project committed
records into explicit Meilisearch indexes. Every document includes stable
municipality, feature, record, visibility, publication, and locale fields. The
API applies trusted filters and browsers never receive unrestricted keys.

## Consequences

- Indexes are disposable and fully rebuildable.
- Search outages do not prevent ordinary reads or writes.
- Ranking, synonyms, and document shapes stay feature-specific.

## Required proof

Idempotent updates, deletes, full rebuild, stale-event ordering, authorization
filters, disabled features, tenant isolation, and outage behavior must pass.
