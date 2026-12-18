# Municipality Logto organization provisioning

## Purpose and boundary

This workflow provisions or finds one exact Logto organization for an existing
platform municipality and binds the returned organization ID into the platform
registry. It does not create, read, update, invite, or assign users and never
accesses passwords, provider subjects, sessions, or other credential data.

Apply reconciles the existing canonical DOSVIT API resource, scopes, and
`member`, `manager`, `admin`, and `platform-operator` organization roles. The
municipality organization must either be absent or exactly match its platform
UUID, key, public name, description, and DOSVIT ownership metadata. Existing
drift, duplicate claims, a missing already-bound organization, or reuse by
another municipality fails closed; the command never repairs organization
metadata implicitly.

## Prerequisites

- The municipality already exists in the platform registry.
- `DOSVIT_PLATFORM_DATABASE_URL` selects the platform PostgreSQL database.
- `DOSVIT_LOGTO_ENDPOINT`, `DOSVIT_LOGTO_API_RESOURCE`,
  `DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID`, and
  `DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET` select the existing server-side
  Management API application. Set `DOSVIT_LOGTO_MANAGEMENT_API_RESOURCE` only
  when the self-hosted instance does not use the default Management API
  indicator. Never place these values in command arguments or committed files.
- Apply additionally requires `DOSVIT_PROVISION_OPERATOR_ID`,
  `DOSVIT_PROVISION_OPERATOR_SUBJECT`,
  `DOSVIT_PROVISION_OPERATOR_ORGANIZATION_ID`, and optionally
  `DOSVIT_PROVISION_OPERATOR_DISPLAY_NAME` and
  `DOSVIT_PROVISION_REQUEST_ID`.

## Place in the authenticated release

The fleet identity command `bun run operator:provision:identity` wraps this
exact municipality binding behavior together with API resource, role,
application, system-organization, and role-placement reconciliation. The
release must preserve this order and stop on any failure:

1. prepare the Logto database and start the pinned Logto service;
2. require OIDC discovery and internal Management API reachability;
3. complete platform database migrations;
4. run identity dry-run, apply, and a second apply requiring `unchanged`;
5. complete the explicit production tenant fleet migration;
6. verify the manual system-operator roster and absence of role-placement
   drift; and
7. cut over the API, Public Web, private Admin Web, oauth2-proxy, and only then
   the public/admin/identity ingress routes.

The Kubernetes identity Job is suspended and annotated as a promotion gate.
Give both migration and identity Jobs release-specific names/artifacts so each
run is auditable. The checked-in identity Job executes dry-run, apply, and
unchanged verification in one pod; its final `grep` must succeed before
application promotion. Compose enforces the equivalent graph through
`identity-dry-run`, `identity-apply`, `identity-unchanged`, then `seed` for the
tenant migration.

For the fleet command, set the unique comma-separated
`DOSVIT_IDENTITY_MUNICIPALITY_IDS`. Each selected municipality must already be
non-test, have a `ready` tenant route in the platform registry, and be included
in the reviewed tenant migration cohort.

## Dry-run and apply

Dry-run is the default and performs only platform and Logto organization reads:

```sh
bun run operator:provision:municipality-organization -- \
  --municipality-id MUNICIPALITY_UUID
```

Its outcome is one of `would-create-and-bind`, `would-bind-existing`, or
`unchanged`. After review, apply to that same UUID:

```sh
bun run operator:provision:municipality-organization -- \
  --municipality-id MUNICIPALITY_UUID \
  --apply \
  --confirm BIND_ONE_MUNICIPALITY_LOGTO_ORGANIZATION
```

Apply returns `created-and-bound`, `existing-bound`, or `unchanged`. Run the
same apply command once more and require `unchanged` before treating the
binding as reconciled.

The Logto write and PostgreSQL commit cannot form one distributed transaction.
If Logto succeeds but the registry commit fails, rerunning finds the same exact
organization and retries only the atomic platform binding plus audit. The
platform organization ID update and
`platform.municipality.logto-organization.bound` audit event always commit or
roll back together.

## Fleet identity command

With the full non-secret configuration and external credentials loaded, run the
same command used by the Kubernetes identity Job:

```sh
bun run operator:provision:identity
bun run operator:provision:identity -- \
  --apply --confirm RECONCILE_DOSVIT_LOGTO_IDENTITY
bun run operator:provision:identity -- \
  --apply --confirm RECONCILE_DOSVIT_LOGTO_IDENTITY
```

The first command must report `"mode":"dry-run"`. The second applies reviewed
changes. The third must report `"status":"succeeded"` and
`"outcome":"unchanged"`. Archive sanitized output from all three. Do not
promote workloads after only one successful apply.

Application IDs, client secrets, and the system organization ID are externally
managed bootstrap inputs. The command updates matching applications but does
not create missing ones; see [Logto operations](./logto-operations.md).

## Membership roles

The organization binding command does not create, invite, or assign humans.
Membership operations must target the exact bound Logto organization ID and use
the canonical protocol role even when the product displays another label:

| Product label | Canonical role |
| --- | --- |
| User | `member` |
| Moderator | `manager` |
| Admin | `admin` |

A role in one municipality does not authorize another. Never assign
`platform-operator` here; it is valid only in the dedicated system organization
and is maintained through the manual
[system operator roster](./system-operator-roster.md).

## Output and diagnosis

Success output contains only status, mode, municipality UUID, and outcome.
Failure output contains those coordinates plus a stable error code. Neither
path prints Logto organization IDs, actor subjects, municipality names, client
credentials, URLs, raw API responses, or database errors. Use access-controlled
Logto/PostgreSQL logs to investigate a stable failure code; do not broaden CLI
output.
