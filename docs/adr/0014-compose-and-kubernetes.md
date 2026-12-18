# ADR 0014: Compose locally and Kubernetes in production

- Status: Accepted
- Date: 2026-07-30

## Context

Developers need one reproducible local environment. Production must run several
stateless product processes plus stateful identity, database, object, search,
job, geocoder, and telemetry dependencies.

## Decision

Use Docker Compose for local development and integration tests. Kubernetes is
the expected production platform. Public web, admin web, API, and worker share
one release version and can scale independently. Stateful services require
explicit storage, backup/restore, upgrade, availability, and ownership design;
Kubernetes alone is not that design.

## Consequences

- Local service versions and essential topology mirror production contracts
  without pretending Compose is production.
- Application promotion is blocked until compatible platform and tenant
  migrations complete.
- Secrets enter through deployment secret mechanisms, never source files.

## Required proof

Rendered production overlays, probes, ingress trust boundaries,
zero/low-downtime promotion, restore drills, capacity, stateful upgrades, and
named operational ownership must be approved.

## Repository implementation status

The repository now contains one four-target production Dockerfile and a
statically validated Kustomize base for the API, jobs worker, both Nuxt hosts,
Logto, oauth2-proxy, restricted ingress boundaries, health probes, NetworkPolicy,
external Secret contracts, a suspended municipality-fleet migration Job, and a
suspended identity dry-run/apply/unchanged promotion Job. The base intentionally
uses one replica and invalid fail-closed values.

This extends, rather than reverses, the original stateful-service caution:
Kubernetes now operates the pinned Logto process and its network boundary, but
it does not provision or own Logto's PostgreSQL server, storage class, backups,
PITR, failover, or disaster recovery. It also does not operate S3/Imagor,
Meilisearch, Photon, Inngest, SMTP, or Victoria. Production overlays, immutable
images, external Secrets, DNS/TLS/edge policy, stateful ownership, capacity,
restore drills, identity reconciliation, and live rollout rehearsal remain
external gates; see the
[production deployment baseline](../operators/production-deployment-runbook.md).
