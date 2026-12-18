# ADR 0007: Inngest background jobs

- Status: Accepted
- Date: 2026-07-30

## Context

Retained features need scheduled imports, notifications, search indexing,
expiry, and other retryable work. The rewrite should not recreate a universal
event bus or per-feature scheduler services.

## Decision

Use Inngest for durable background execution. The worker is one product
deployable that statically registers feature functions. Every tenant event and
function carries a stable municipality ID and a municipality-scoped
idempotency key. Jobs resolve tenant databases through the same
server-controlled registry as requests.

A fleet-wide scheduled reconciliation is the explicit exception: it has no
tenant event, enumerates ready municipalities through that registry, and uses a
bounded deterministic generation derived from the run ID. All functions that
mutate the same replaceable search index use one shared environment-scoped
concurrency key. The whole external mutation stays inside one awaited step so
incremental writes and index swaps cannot overlap.

## Consequences

- Features own job behavior without owning worker deployments.
- Retry/concurrency policies are explicit per function.
- Feature disablement must prevent new work and define handling for queued work.

## Required proof

Retry, cancellation, idempotency, disabled-feature gating, municipality
isolation, scheduling, observability, and local development must be tested.
