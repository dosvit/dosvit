# Logto operations

## Public and private surfaces

The public Logto endpoint serves OIDC discovery, authorization, token, logout,
and end-user Account Center traffic. In the preview contract it is
`https://id.dosvit.preview.dev.terion.pro`; Kubernetes routes the `dosvit-logto`
Ingress to the `dosvit-logto` Service on port `3301`.

The Logto Console, database administration, and Management API credentials are
operator-only surfaces. Do not publish the Console port or place Management
credentials in a browser, ConfigMap, command argument, image, or log. The
identity provision Job reaches Logto through the internal Service.

## First bootstrap

The repository reconciler deliberately uses externally managed immutable IDs.
It does not create either Logto application and it fails with
`APPLICATION_MISSING` when a configured ID does not exist. It also requires the
system organization to exist at the configured immutable ID before its first
successful apply.

Before the first authenticated release, use the private Logto Console to create:

1. a machine-to-machine Management API application with the built-in Logto
   Management API access role;
2. a **Traditional Web** application for Public Web;
3. a different **Traditional Web** application for Admin Web/oauth2-proxy; and
4. one system organization that will become **DOSVIT System**.

Store the resulting IDs as:

- `DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID`;
- `DOSVIT_LOGTO_PUBLIC_APPLICATION_ID`;
- `DOSVIT_LOGTO_ADMIN_APPLICATION_ID`; and
- `DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID`.

Store the three client secrets only in the external secret provider. The public
application secret is injected as `DOSVIT_PUBLIC_LOGTO_APP_SECRET` in Compose or
in `dosvit-public-web-secrets`. The admin application secret is injected as
`DOSVIT_LOGTO_ADMIN_APPLICATION_SECRET` in Compose or
`OAUTH2_PROXY_CLIENT_SECRET` in `dosvit-oauth2-proxy-secrets`. The Management
secret is injected wherever the current manifests reference
`DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET`.

On the first dry-run, the system organization may have no DOSVIT ownership
metadata. If its immutable ID is unique and unambiguous, apply sets the exact
name, description, and DOSVIT ownership metadata. A missing, duplicate, reused,
or conflicting organization fails with `SYSTEM_ORGANIZATION_DRIFT`.

## Redirect and application reconciliation

Generate the fleet overlay and review its `logto-redirect-policy.json`. Supply
the exact comma-separated URI sets to the identity provisioner:

- `DOSVIT_LOGTO_PUBLIC_REDIRECT_URIS`;
- `DOSVIT_LOGTO_PUBLIC_POST_LOGOUT_REDIRECT_URIS`;
- `DOSVIT_LOGTO_ADMIN_REDIRECT_URIS`; and
- `DOSVIT_LOGTO_ADMIN_POST_LOGOUT_REDIRECT_URIS`.

The public callback is `/auth/callback`; the admin callback is
`/oauth2/callback`. Every value must be an absolute reviewed URL. The
provisioner reconciles application name, description, redirect URIs,
post-logout URIs, CORS origins derived from those URIs, and DOSVIT ownership
metadata. A second apply must report `unchanged`.

`APPLICATION_CONFLICT` means the configured application is not Traditional Web
or has conflicting ownership metadata. Stop and correct the externally managed
application or configuration; do not point the setting at a different client
merely to make the release pass. Apply the generated redirect policy before DNS
or ingress cutover, then test every public and admin hostname.

## Backup, restore, and upgrades

Treat Logto's PostgreSQL database, the configured public issuer, connector and
SMTP secrets, application IDs, system organization ID, and signing-key
continuity as one recovery unit.

Before every Logto upgrade or signing-key operation:

1. take and verify a database backup using the platform PostgreSQL process;
2. record the pinned Logto image digest and non-secret `dosvit-logto-config`;
3. confirm the external secret provider can restore `DB_URL`, Management and
   application client secrets, cookie keys, and connector credentials;
4. perform a restore drill into an isolated environment with the original
   issuer contract; and
5. verify OIDC discovery, JWKS, both callbacks, token verification, and identity
   dry-run before promotion.

The Kubernetes base sets `PRIVATE_KEY_ROTATION_GRACE_PERIOD=86400`. Keep old
verification keys available for at least the configured grace period and all
still-valid tokens; never delete old signing material merely because a new key
was generated. After restore, compare the issuer and JWKS behavior before
allowing application traffic. A database restore that loses current signing
state can invalidate every session and token and must be handled as an identity
incident.

Upgrade the pinned Logto image separately from application cutover. Allow its
database migration to complete, wait for
`/oidc/.well-known/openid-configuration`, run identity dry-run/apply/unchanged,
and complete login/logout and cross-municipality tests before changing ingress.
Do not downgrade Logto or its database as an ordinary rollback.

## Credential rotation

Never print the old or new value. Update the external provider first, then
restart only the consumers after the new version is materialized.

| Credential | Kubernetes consumers | Effect and safe sequence |
| --- | --- | --- |
| Management client | `dosvit-api-secrets`, `dosvit-jobs-secrets`, `dosvit-identity-provision-secrets` | Prefer a replacement M2M client so old and new overlap. Grant the same Management API role, update all three Secrets, roll API/jobs, run identity dry-run, then retire the old client. |
| Public application secret | `dosvit-public-web-secrets` | Rotate in Logto and the Secret as one change, roll `dosvit-public-web`, then test `/auth/callback`. Existing public sessions may be invalidated. |
| Admin application secret | `dosvit-oauth2-proxy-secrets` | Rotate in Logto and the Secret, roll `dosvit-oauth2-proxy`, then test `/oauth2/callback`. |
| oauth2-proxy cookie secret | `dosvit-oauth2-proxy-secrets` | Replace with a valid 16-, 24-, or 32-byte base64 secret and restart the proxy. All admin proxy sessions become invalid. |
| Public cookie encryption key | `dosvit-public-web-secrets` | Replace and roll Public Web. Existing public Logto cookies can no longer be decrypted and users must sign in again. |
| Logto database credential | `dosvit-logto-secrets` key `DB_URL` | Coordinate PostgreSQL role password and Secret update, then roll Logto and verify discovery. Do not change only one side. |

Compose uses the corresponding
`DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID`,
`DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET`,
`DOSVIT_PUBLIC_LOGTO_APP_SECRET`,
`DOSVIT_LOGTO_ADMIN_APPLICATION_SECRET`,
`DOSVIT_PUBLIC_LOGTO_COOKIE_ENCRYPTION_KEY`, and
`DOSVIT_OAUTH2_PROXY_COOKIE_SECRET` values in `infra/.env`.

## Rollback

Rollback application images only when they remain compatible with forward
migrations. Never roll identity state backward by deleting Logto applications,
organizations, memberships, role assignments, or platform bindings. Never
route admin traffic directly to Admin Nuxt. If authentication is unhealthy,
disable the admin Ingress/router, keep Logto and private Admin Nuxt available
for diagnosis, correct configuration, and forward-reconcile with the pinned
provisioner.

## Invitation and password recovery email connector

Production registration, staff invitations, and password recovery require a
working Logto email connector backed by the platform's external SMTP provider:

1. Configure and verify the Logto SMTP/email connector in the private Logto
   Console before enabling self-service password recovery or sending team
   invitations.
2. Keep `DOSVIT_LOGTO_EMAIL_RECOVERY_ENABLED` aligned with the actual Logto
   connector state (`true` only when the production email connector is active
   and verified).
3. Verify password-policy enforcement (12-character minimum for password-backed
   accounts) and optional MFA (`TOTP` and `WebAuthn`) in the target tenant
   before pilot cutover.

## Ukrainian identity provider boundary (`BankID NBU` / `ID.GOV.UA`)

Public Web and Admin Web authenticate exclusively against Logto as the single
OIDC authority (`logto-oidc`). Ukrainian state identity providers (`BankID NBU`,
`ID.GOV.UA` / Дія.Підпис) integrate at the Logto boundary as `brokered-oidc`
upstream providers:

- Configure the external provider in Logto through a standard OIDC social/enterprise
  connector after legal onboarding, client registration, and certificate/key
  setup are completed for the deployment.
- Keep Public Web (`/auth/callback`) and Admin oauth2-proxy (`/oauth2/callback`)
  speaking only to Logto; never embed provider-specific secrets or direct
  callback handling inside the Nuxt applications.
- Mapped external identities resolve to standard Logto `sub` accounts and
  participate in the same organization-scoped `member`, `manager`, `admin`, and
  `platform-operator` authorization model.
