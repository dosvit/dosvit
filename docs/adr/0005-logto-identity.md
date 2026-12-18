# ADR 0005: Self-hosted Logto identity

- Status: Accepted
- Date: 2026-07-30

## Context

DOSVIT needs staff and citizen login, invitations, external identities, MFA,
password recovery, organization membership, and scoped authorization. These
are identity-provider responsibilities.

## Decision

Run self-hosted Logto. Each municipality is one Logto organization. Initial
organization roles are `member`, `manager`, and `admin`, backed by explicit
business permissions. API callers use organization-scoped resource tokens; the
API verifies signature, issuer, audience, expiry, organization, and scopes.

Keep a minimal local actor projection for stable domain foreign keys, separate
staff/citizen profiles, legacy provider mappings, audit snapshots, and a
cross-municipality platform-operator role. Do not store credentials locally.

Wrap every organization-membership mutation in a DOSVIT-owned operation UUID.
The platform database commits a dispatch journal row before Logto is called
and atomically appends the immutable outcome audit when that row reaches
`applied`, `rejected`, or `ambiguous`. A salted scrypt digest detects operation
UUID reuse without retaining invitee email or the requested member/invitation
selector. A newly created invitation ID is retained only after Logto state
proves the operation applied, so the original response can be recovered.

`pending` means that dispatch may already have happened. After an uncertain
response, the API may only reconcile observable desired state; it must not
blindly repeat a remote request. Logto invitation-message resend has neither
an idempotency key nor an observable delivery result, so an uncertain resend
remains `ambiguous` and requires explicit operator/provider evidence.

## Consequences

- Logto is authoritative for credentials, sessions, membership, and identity
  linking.
- Business data does not depend on mutable external subject attributes.
- Organization context must match the hostname-resolved municipality on every
  protected request.
- Administration clients must preserve one operation UUID across retries of
  the same logical mutation and use a new UUID when the input changes.
- An ambiguous resend is deliberately unavailable for automatic retry. The
  production operating policy must define who may resolve it, accepted
  evidence, and journal retention before rollout.

## Required proof

Two organizations, staff invite/login, citizen login, provider/account linking,
custom domains, token enforcement, revocation, local mapping, and migration
strategy must run in automated tests.

## Implementation evidence

The repository now contains automated role/scope coverage, organization-token
enforcement, public/admin login boundaries, membership/invitation management,
strict invitation-acceptance and explicit-link verifiers, custom-domain URI
generation, repeatable security/Account Center reconciliation, and a
collision-safe deterministic legacy identity planner. The local fictional
fleet proves the persisted Logto policy, three organizations, two users, three
roles, 98 API scopes, and platform mappings through supported APIs.

Platform migration `0006` adds the durable membership-operation journal.
Focused API and PostgreSQL tests prove client-stable deduplication, private
input fingerprints, outcome/audit coupling, invitation and role
reconciliation, and that an ambiguous resend is never dispatched twice.

Production email delivery/acceptance, real Ukrainian provider conformance,
final domains/issuer, and private legacy-data rehearsals require external
inputs. Their gate and current evidence are recorded in
[`logto-operations.md`](../operators/logto-operations.md).
