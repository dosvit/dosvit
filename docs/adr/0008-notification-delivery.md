# ADR 0008: Feature-owned notification delivery

- Status: Accepted
- Date: 2026-07-30

## Context

Workflow features send different messages at different state transitions.
Their wording and trigger semantics are domain behavior, while SMTP delivery,
retry, and durable status repeat.

## Decision

Features own typed templates and trigger decisions. Municipality databases
store immutable delivery requests and attempt state. Inngest performs delivery
through one small SMTP adapter and a deterministic test adapter. An
idempotency key prevents duplicate logical delivery.

## Consequences

- There is no generic template editor or notification workflow engine.
- Delivery failure cannot roll back already committed domain changes.
- Personal addresses and message bodies require redacted logs and retention
  policy.

## Required proof

Template rendering, recipient policy, retry/backoff, duplicate suppression,
failure visibility, suppression/unsubscribe where applicable, and test capture
must be verified.

## Repository implementation status

The shared delivery boundary now backs feature-owned Petitions, Appeals, Jobs,
Survey, and Public Discussions templates/outboxes. Tenant migration `0049`
adds durable actor-addressed Survey and Public Discussions intents: reply
intents commit with the comment, Survey finish targets accepted participants,
and Public Discussion close targets observed participants. Inngest materializes
deduplicated requests and uses shared retry, suppression, terminal-state, and
compare-and-set acknowledgement behavior. Recipient sets that require an
authoritative Logto membership/role directory—opened/all-active-member,
moderator, and consultation-reminder fan-out—are counted and skipped rather
than guessed. Production delivery/legal/retention policy remains open.
