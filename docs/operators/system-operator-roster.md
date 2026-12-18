# System operator roster

## Boundary

System-wide DOSVIT administration is granted only by the canonical
`platform-operator` organization role in the one dedicated Logto organization
whose immutable ID is configured as `DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID`.
The role is effective only when the API verifies a signed ID-token
`organization_roles` entry of the form:

```text
<SYSTEM_ORGANIZATION_ID>:platform-operator
```

A profile field, email domain, group header, role with the same name in a
municipality organization, or membership in the system organization without
that role grants no authority. The identity provisioner validates placement but
intentionally never adds, removes, invites, or assigns human users.

Maintain the approved roster in the access-review system outside this
repository. Record the Logto user ID/subject, reviewer, reason, ticket, approval
time, and next review date. Require a second reviewer for every addition and
removal.

## Assign `platform-operator`

1. Confirm the release dry-run/apply/unchanged sequence succeeded and that the
   configured `DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID` identifies the organization
   named **DOSVIT System**. Do not select it by display name alone.
2. From a private Logto Console session, find the reviewed human by immutable
   Logto user ID/subject. Do not use email as the durable roster key.
3. Add the user to exactly the configured system organization.
4. Assign the organization role `platform-operator` in that organization.
5. Verify the user has none of `member`, `manager`, or `admin` in the system
   organization. Those roles belong only to municipality organizations.
6. Have the user sign out and sign in through an admin hostname so oauth2-proxy
   obtains a fresh ID token. In an access-controlled inspection path, verify the
   signed claim contains
   `<SYSTEM_ORGANIZATION_ID>:platform-operator`; never paste the token into a
   ticket, chat, shell history, or log.
7. Exercise one allowed operation in two different municipalities and retain
   only request IDs and authorization outcomes as evidence.
8. Run the production identity provisioner in dry-run mode again. It must not
   report `ROLE_PLACEMENT_DRIFT`.

## Revoke an operator

1. Remove `platform-operator` from the user in the system organization.
2. Remove the system-organization membership unless another reviewed purpose
   requires it. Record both actions in the access-review record.
3. Revoke the user's Logto sessions through the private Logto Console/session
   administration workflow. The repository has no CLI that revokes one human's
   Logto sessions; do not substitute an undocumented database edit.
4. Ask the user to visit `/oauth2/sign_out`; the admin UI sends them to
   `/oauth2/sign_in` afterward. This clears that browser's oauth2-proxy cookie,
   but it is not proof that every device or copied cookie is invalid.
5. Verify a new login no longer contains the system role and that access to at
   least two municipalities is denied.
6. Rerun identity dry-run and require no role-placement drift.

The Kubernetes base refreshes oauth2-proxy cookies every `5m` and expires them
at `8h`. Compose uses oauth2-proxy defaults because it does not set
`OAUTH2_PROXY_COOKIE_REFRESH` or `OAUTH2_PROXY_COOKIE_EXPIRE`. Role removal in
Logto therefore does **not** prove that an already issued oauth2-proxy session
has disappeared immediately. For urgent fleet-wide invalidation, rotate
`OAUTH2_PROXY_COOKIE_SECRET` in `dosvit-oauth2-proxy-secrets` and restart the
proxy:

```sh
kubectl -n dosvit rollout restart deployment/dosvit-oauth2-proxy
kubectl -n dosvit rollout status deployment/dosvit-oauth2-proxy
```

The Secret update must precede the restart. This signs out every administrator.
For Compose, replace `DOSVIT_OAUTH2_PROXY_COOKIE_SECRET` in `infra/.env` and
recreate the authenticated stack. Never expose `admin-web` directly to work
around a stale or revoked session.

## Municipality memberships and product labels

Human municipality membership remains an audited application/Logto operation,
not identity-bootstrap ownership. Assign the canonical role in the exact target
municipality organization:

| Product label | Canonical Logto role | Meaning |
| --- | --- | --- |
| User | `member` | Authenticated public self-service; no admin access |
| Moderator | `manager` | Ordinary municipality administration; not admin-only operations |
| Admin | `admin` | Municipality administration including admin-only permissions |

A user may have roles in several municipality organizations, but a role in one
municipality grants nothing in another. Never place `platform-operator` in a
municipality organization, and never place `member`, `manager`, or `admin` in
the system organization.

## Drift remediation

`ROLE_PLACEMENT_DRIFT` blocks identity reconciliation when a human role is in
the wrong organization. The provisioner will not repair it automatically.
Review every affected user, remove only the misplaced assignment through the
private Logto administration workflow, preserve the audit record, then run
identity dry-run, apply, and a second apply requiring `unchanged`. Do not delete
organizations or recreate users to clear drift.
