# ADR 0013: OpenTelemetry and Victoria stack

- Status: Accepted
- Date: 2026-07-30

## Context

Requests, jobs, imports, tenant routing, external adapters, and fleet migrations
need correlated operational evidence without coupling application code to a
vendor-specific client.

## Decision

Instrument API, Nuxt servers, worker, migration tools, and adapters with
OpenTelemetry. Send telemetry through a collector to VictoriaMetrics,
VictoriaLogs, and VictoriaTraces, visualized in Grafana. Carry request, job,
municipality, feature, migration-run, and trace identifiers while excluding
secrets and personal content.

Observe PostgreSQL at the code-owned operation/session boundary and through
bounded aggregate pool lifecycle, saturation, lease, connection, idle, and
waiter metrics. Do not collect SQL text, normalized statement fingerprints,
statement classes, query values, physical database/host coordinates, or
automatic production query plans. Explicit offline query-plan tests and
database-native diagnostics under a separate operator-controlled incident
procedure are the accepted low-level boundary. This keeps ordinary telemetry
low-cardinality and prevents a sanitization scheme from becoming a shadow SQL
logging system.

## Consequences

- Telemetry backends can change behind OpenTelemetry.
- Cardinality and sensitive-data policy must be enforced centrally.
- Slow or pathological statements are investigated through explicit
  operator/database evidence, not always-on application statement telemetry.
- Health endpoints and actionable service-level signals are product
  deliverables, not deployment afterthoughts.

## Required proof

Correlated request/job traces, redaction, database-operation/external spans, migration
dashboards, alerts, retention, and telemetry-outage behavior must be tested.

## Repository implementation status

The shared Node boundary now covers the API, both Nuxt hosts, Inngest jobs,
selected upstream HTTP adapters, and tenant fleet migration tooling. Compose
loads fifteen vmalert rules and two Grafana dashboards. Jobs-owned bounded
metrics now expose official-data fleet sync outcomes/freshness, ready
notification queue depth/age, and periodic search-index rebuild freshness;
static validation and the live API/three-signal probes cover the currently
automatable evidence. The
[observability runbook](../operators/observability-runbook.md) records exact
correlation/privacy conventions and distinguishes these local proofs from the
still-open production notifier, Victoria HA/durability/retention, production
Victoria manifests/overlays, and wider adapter instrumentation gates. A
separate stateless Kubernetes application baseline now exports OTLP to an
externally operated endpoint; it does not provision or operate the Victoria
services.
