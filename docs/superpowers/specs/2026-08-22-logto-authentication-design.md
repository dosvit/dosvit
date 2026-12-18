# Logto authentication design

- Status: Approved
- Date: 2026-08-22
- Scope: self-hosted Logto, municipality and system organizations, public Nuxt authentication, an oauth2-proxy gate for administration, API token verification, repeatable provisioning, and Compose/Kubernetes deployment

## 1. Purpose

DOSVIT will use one self-hosted Logto tenant as the identity authority for the preview deployment. Its public issuer is:

`https://id.dosvit.preview.dev.terion.pro`

Logto owns credentials, login, sessions, external identity linking, recovery, and organization membership. DOSVIT owns municipality routing, business authorization, the local actor projection, and audit records.

This design preserves the existing public Nuxt session flow, replaces the admin Nuxt application's direct Logto session with oauth2-proxy, and defines two signed-token contracts at the API boundary:

1. municipality-scoped Logto access tokens used by public Nuxt; and
2. Logto ID tokens verified by oauth2-proxy and forwarded through admin Nuxt.

The API remains the final authorization authority for both contracts. No proxy-generated identity or profile header is an authorization input.

## 2. Goals and non-goals

### 2.1 Goals

- Run Logto as a first-class service in the authenticated Compose stack and Kubernetes deployment.
- Expose the Logto OIDC issuer at `id.dosvit.preview.dev.terion.pro` with TLS.
- Maintain one Logto organization per municipality and bind its immutable Logto organization ID to the platform municipality registry.
- Maintain one dedicated system organization for DOSVIT-wide operators.
- Preserve the canonical municipality role IDs `member`, `manager`, and `admin` while showing the product labels **User**, **Moderator**, and **Admin**.
- Reserve `platform-operator` for membership in the system organization.
- Keep public authentication optional in explicitly unauthenticated local development, but fail closed on partial production authentication configuration.
- Put every public admin route behind oauth2-proxy and make admin Nuxt unreachable from a public ingress or public container port.
- Validate every authorization token cryptographically in the API, even when oauth2-proxy has already verified it.
- Reconcile Logto resources, scopes, roles, applications, organizations, and DOSVIT bindings repeatably as a release gate alongside database migrations.
- Define deterministic failure behavior, tests, operational documentation, and rollout ordering.

### 2.2 Non-goals

- This specification does not implement application, infrastructure, dependency, migration, or test changes.
- It does not replace Logto with a DOSVIT credential store.
- It does not authorize requests from email addresses, names, domains, proxy profile headers, or UI state.
- It does not automate assignment of human users to the system organization.
- It does not redesign the existing membership-operation journal described in `docs/adr/0005-logto-identity.md`.
- It does not define an implementation task breakdown; one implementation plan will follow this approved design.

## 3. Current repository baseline

The implementation must evolve the current boundaries rather than introduce a second authentication stack:

- `apps/public-web/auth/logto-config.ts` configures the public Logto session and requests Logto profile/organization scopes plus the canonical member API scopes.
- `apps/public-web/server/routes/rpc/[...path].ts` resolves a municipality organization token from the server-side Logto session and forwards it as `Authorization: Bearer ...` to the API.
- `apps/admin-web/auth/logto-config.ts` currently configures a separate direct Logto Nuxt session.
- `apps/admin-web/server/routes/rpc/[...path].ts` currently exchanges that session for a municipality organization access token before proxying to the API.
- `apps/api/src/request-auth.ts` and `packages/auth-logto/src/organization-token.ts` currently accept municipality organization access tokens and verify signature, issuer, audience, expiry, organization ID, and scopes.
- `packages/auth-logto/src/access-policy.ts` is the canonical role-to-permission map.
- `packages/auth-logto/src/municipality-organization.ts` and `packages/database/src/provision-municipality-logto-organization.ts` already provide exact-match municipality organization inspection, idempotent creation/binding, dry-run/apply behavior, and fail-closed drift handling.
- `infra/compose.yaml` already contains a profile-gated Logto service, while the authenticated self-contained stack currently builds public and admin Nuxt with authentication disabled.
- `infra/compose.traefik.yaml` currently routes `admin-web` directly. The authenticated design must instead route oauth2-proxy and leave `admin-web` internal.
- `infra/k8s/base/` currently deploys public Nuxt, admin Nuxt, the API, jobs, ingresses, and a suspended migration Job. It does not yet deploy Logto or oauth2-proxy, and its admin ingress currently targets admin Nuxt directly.

## 4. Architecture

### 4.1 Components

| Component | Responsibility | Publicly reachable |
| --- | --- | --- |
| Logto public endpoint | OIDC discovery, authorization, token, logout, Account Center, and other end-user identity endpoints | Yes, at `id.dosvit.preview.dev.terion.pro` |
| Logto administration console and Management API access | Identity administration and release-time reconciliation | Administration console is private; the provisioner uses the internal Logto Service and no Management API credential is exposed to browsers |
| Public Nuxt | Public site, optional user session, municipality organization token acquisition, server-side RPC proxy | Yes |
| oauth2-proxy | Mandatory OIDC authentication gate for every admin browser request; verifies the Logto ID token and replaces inbound auth headers | Yes, as the only upstream behind each admin hostname |
| Admin Nuxt | Admin UI and server-side RPC proxy; forwards the verified ID token received from oauth2-proxy | No; private service only |
| DOSVIT API | Verifies signed tokens, resolves municipality, derives permissions, and enforces endpoint policy | Internal for browser traffic; any integration ingress remains separately restricted |
| Identity provisioner | Reconciles Logto policy, clients, organizations, and platform organization bindings | No; one-shot release job/command |
| Platform PostgreSQL | Municipality registry, Logto organization bindings, actor projections, membership-operation journal, and audits | No |

### 4.2 Network shape

Public traffic follows these paths:

- Public application: browser -> public ingress/router -> public Nuxt -> internal API.
- Identity: browser -> Logto ingress/router -> Logto.
- Administration: browser -> admin ingress/router -> oauth2-proxy -> private admin Nuxt -> internal API.

There is no browser -> admin Nuxt path and no ingress/router -> admin Nuxt path. The admin Nuxt Service or Compose service is addressable only on the private application network. Health checks may reach it from the local orchestrator, but they do not create a public route.

The API is not exposed merely to support either Nuxt application. Both Nuxt applications use their own `/rpc` server routes and contact the API over the private network. If the existing restricted integration API ingress is retained, it must have its own authentication policy and must not be treated as part of the browser authentication path.

## 5. Organization and role model

### 5.1 Municipality organizations

Each platform municipality has exactly one Logto organization. The platform registry stores the immutable Logto organization ID. A municipality organization is identified by DOSVIT-owned metadata containing the platform municipality UUID, municipality key, and the `managedBy: dosvit-identity-bootstrap` marker, matching the existing behavior in `packages/auth-logto/src/municipality-organization.ts`.

Municipality access is limited to roles held in the target municipality's organization:

| Canonical role ID | Product label | Access |
| --- | --- | --- |
| `member` | User | Authenticated public self-service operations whose required scopes are in `dosvitMemberApiScopes`; no admin access |
| `manager` | Moderator | Ordinary municipality administration according to `dosvitManagerApiScopes`; no membership management, municipality feature management, or privileged synchronization |
| `admin` | Admin | Municipality administration according to `dosvitAdminApiScopes`, including the admin-only permissions defined in `packages/auth-logto/src/access-policy.ts` |

The canonical IDs are protocol and persistence identifiers. Product UI, invitations, and operator documentation use the labels User, Moderator, and Admin without renaming the role IDs.

A user may belong to more than one municipality organization. A role in municipality A grants no access to municipality B. For every request, the API resolves the target municipality from the trusted routing context, loads its bound Logto organization ID, and evaluates only role entries for that organization.

### 5.2 System organization

The deployment contains exactly one dedicated Logto system organization. It is not bound to a municipality and cannot be selected as a public site's municipality organization. Its desired state is name `DOSVIT System`, description `Identity organization for DOSVIT platform operators.`, and custom data `{ dosvitOrganizationKind: 'system', dosvitSystemKey: 'dosvit-platform', managedBy: 'dosvit-identity-bootstrap' }`. Its immutable organization ID is supplied to the API and provisioning job as deployment configuration.

The only DOSVIT authorization role recognized from the system organization is:

| Canonical role ID | Product meaning | Access |
| --- | --- | --- |
| `platform-operator` | System-wide administrator | Full DOSVIT administration across all municipalities, using `dosvitPlatformOperatorApiScopes` |

A `platform-operator` role grants system-wide access only when the signed `organization_roles` claim prefixes it with the configured system organization ID. The same role name in a municipality organization, a different organization, a proxy header, or a local profile field grants nothing.

System organization membership and `platform-operator` assignment are manual, security-reviewed operator actions. The provisioner creates and validates the organization and role policy but does not add, remove, invite, or assign human users. An explicit operator roster is maintained outside the automated release job.

Municipality `member`, `manager`, and `admin` roles must not be used in the system organization. Conversely, `platform-operator` must not be assigned in municipality organizations. Provisioning and readiness checks report either condition as security drift but do not automatically mutate human membership.

### 5.3 Canonical permissions

`packages/auth-logto/src/access-policy.ts` remains the single source of truth for role-to-API-permission mapping. The implementation may reorganize exports, but it must not create a separate proxy-only or UI-only permission table.

For municipality organization access tokens, the API authorizes from the verified token scopes as it does today.

For admin ID tokens, the API authorizes from verified `organization_roles` entries and derives effective permissions through the canonical role-to-permission map. The API does not trust a scope header supplied by oauth2-proxy, does not infer permissions from a product label, and does not accept arbitrary role names.

## 6. Token contracts and request flows

### 6.1 Public Nuxt flow

The public flow preserves the server-side Logto integration already represented by `apps/public-web/auth/logto-config.ts` and `apps/public-web/server/routes/rpc/[...path].ts`:

1. An anonymous browser may read public content without a token.
2. A user signs in through public Nuxt and Logto.
3. Public Nuxt stores its encrypted, HTTP-only Logto session cookie. The browser does not receive a DOSVIT API bearer token from application JavaScript.
4. For an authenticated RPC call, public Nuxt resolves the municipality from its server-side configured host or the validated request hostname.
5. Public Nuxt obtains a Logto organization access token for the DOSVIT API resource and the resolved municipality organization.
6. Public Nuxt sends the token to the API as `Authorization: Bearer <organization-access-token>`, strips the browser cookie from the upstream request, and supplies the municipality routing header.
7. The API verifies signature, issuer, API-resource audience, expiry, required claims, and exact `organization_id` equality with the municipality binding.
8. The API authorizes the operation from the verified scope set.

Missing public credentials remain an anonymous request only where the endpoint permits anonymous access. A present malformed, invalid, expired, wrong-audience, or wrong-organization credential never degrades to anonymous.

### 6.2 Admin oauth2-proxy flow

The admin flow replaces the direct Logto session currently configured in `apps/admin-web/auth/logto-config.ts`:

1. The browser requests an admin hostname.
2. The ingress/router sends the request to oauth2-proxy, never to admin Nuxt.
3. Without a valid oauth2-proxy session, oauth2-proxy redirects the browser to the Logto authorization endpoint.
4. oauth2-proxy uses a dedicated confidential Logto web application and requests `openid`, `profile`, `email`, `urn:logto:scope:organizations`, and `urn:logto:scope:organization_roles`.
5. Logto returns an ID token whose signed `organization_roles` array contains organization-qualified role strings such as `<organization-id>:manager`.
6. oauth2-proxy validates the OIDC response and ID token according to its configured issuer, client ID, signature keys, nonce/state handling, and expiry rules, then creates its secure session.
7. Before proxying, oauth2-proxy removes any browser-supplied `Authorization` header and any browser-supplied identity/profile headers that it manages.
8. oauth2-proxy places the verified Logto ID token in `Authorization: Bearer <id-token>` on the upstream request. It may also set profile headers for display, but those headers are not trusted for authorization.
9. Admin Nuxt receives the request only from oauth2-proxy. It does not initiate a second Logto login, does not exchange the ID token for an organization access token, and does not derive authorization from proxy profile headers.
10. For `/rpc`, admin Nuxt forwards the exact bearer ID token server-side to the API, strips browser cookies from the API request, and supplies the target municipality routing context.
11. The API independently validates the ID token and authorizes from its signed `organization_roles` claim.

The oauth2-proxy gate is mandatory for all public admin application paths, including HTML, assets, Nuxt data endpoints, and RPC. oauth2-proxy and admin Nuxt may expose minimal health endpoints only to the orchestrator/private network; those endpoints must not proxy or return application content.

### 6.3 API verification of two token types

The API accepts two non-interchangeable signed token contracts from trusted server-side RPC proxies:

| Token type | Required audience | Required authorization claims | Intended caller |
| --- | --- | --- | --- |
| Municipality organization access token | `DOSVIT_LOGTO_API_RESOURCE` | `sub`, `organization_id`, `scope`, `exp` | Public Nuxt and existing organization-token integrations |
| Admin ID token | Dedicated oauth2-proxy Logto client ID | `sub`, `organization_roles`, `exp` plus normal OIDC ID-token claims | Admin Nuxt after oauth2-proxy |

Both verifiers require a valid Logto signature from the configured issuer, a matching audience, and a non-expired token. The two configured audiences must be distinct; startup fails if they are equal or missing in an authenticated production deployment.

Token classification must never authorize from an unverified payload. The implementation may inspect an unverified audience only to select a verifier, but authorization begins only after one complete verifier succeeds. A token that matches neither contract, ambiguously matches both contracts, or contains conflicting claim shapes is rejected.

The admin ID-token verifier parses `organization_roles` as a bounded array of non-empty strings. Each accepted entry must have exactly the shape `<organization-id>:<canonical-role-id>`. Unknown roles, malformed entries, and roles for unrelated organizations do not grant permissions. Malformed claim structure rejects the token rather than silently dropping the claim.

For a municipality-targeted admin request, the API grants access only when one of these rules is true:

1. the token contains `<target-municipality-organization-id>:manager`;
2. the token contains `<target-municipality-organization-id>:admin`; or
3. the token contains `<system-organization-id>:platform-operator`.

`member` alone cannot use the admin API. A manager or admin role from another municipality cannot use the target municipality. A `platform-operator` role outside the configured system organization cannot use any municipality. Endpoint-specific permissions are then derived from the accepted role through `packages/auth-logto/src/access-policy.ts`; for example, a manager still cannot call an admin-only endpoint.

### 6.4 Role freshness and revocation

The admin role set is a signed snapshot in the ID token held by oauth2-proxy. oauth2-proxy must refresh its OIDC session before the ID token expires. The API always enforces token expiry and never extends token life based on the proxy session cookie.

Normal role additions and removals become effective no later than the configured oauth2-proxy refresh/ID-token lifetime. For urgent revocation, operators remove the Logto membership or role and invalidate the user's Logto/oauth2-proxy sessions. The production runbook must record the configured maximum propagation interval and the emergency invalidation command.

## 7. Trust boundaries and header policy

### 7.1 Signed authorization inputs

Only cryptographically verified Logto token claims are authorization inputs:

- organization access token `organization_id` and `scope` for the public flow;
- ID token `organization_roles` for the admin flow; and
- `sub` as the stable external actor subject after token verification.

The API re-verifies every bearer token. oauth2-proxy verification is a perimeter control, not a substitute for API verification.

### 7.2 Presentation-only proxy headers

Headers such as `X-Forwarded-User`, `X-Forwarded-Email`, `X-Forwarded-Preferred-Username`, `X-Forwarded-Groups`, and similar oauth2-proxy identity headers are presentation-only. Admin Nuxt may use them to display an account name or email after normal sanitization. They must not:

- grant a role or permission;
- select a municipality or organization;
- populate audit actor IDs without a matching verified token subject;
- be forwarded to the API as proof of identity; or
- override a signed token claim.

The browser is untrusted and may send headers with the same names. The edge and oauth2-proxy must strip inbound versions before setting their own. Admin Nuxt must also remove these headers from outbound API calls unless a non-authoritative display use is explicitly documented.

### 7.3 Routing context

The target municipality is selected independently of identity. Public Nuxt uses the validated public hostname. Admin Nuxt uses the existing server-side municipality host resolution represented by `resolveAdminMunicipalityHost` and its configured host map. A user-controlled query parameter, profile header, email domain, or token display claim cannot select the tenant.

The API compares the resolved target municipality's stored Logto organization ID with the verified authorization claim. Identity never overrides host-to-municipality routing.

### 7.4 Service reachability

Admin Nuxt is private even though oauth2-proxy forwards an ID token to it. Defense in depth requires:

- no public Compose port for admin Nuxt in the authenticated routed profile;
- no Traefik router for admin Nuxt;
- no Kubernetes Ingress backend targeting admin Nuxt;
- a Kubernetes NetworkPolicy allowing admin Nuxt ingress only from oauth2-proxy and orchestrator health checks where required;
- a NetworkPolicy allowing admin Nuxt egress only to the API, DNS, telemetry, and other explicitly required internal services; and
- stripping or replacing inbound authorization headers at oauth2-proxy.

Direct requests to admin Nuxt application or RPC paths that lack the proxy-supplied bearer token fail closed and do not perform an anonymous API call. Internal `/health/live` and `/health/ready` endpoints may return health status without a bearer token, but they are not publicly routed and return no application data.

## 8. Provisioning and migration ordering

Identity provisioning is a separate idempotent release operation, not a side effect hidden inside an irreversible SQL migration. It is ordered with migrations and blocks workload promotion.

### 8.1 Required release order

1. Provision the Logto PostgreSQL database, role, persistent storage, and private configuration.
2. Start the pinned Logto version and allow Logto's own database migrations to complete.
3. Wait for the OIDC discovery endpoint and internal Management API access through the Logto Service to become healthy.
4. Run platform database migrations.
5. Run tenant fleet migrations for the explicit municipality set, using the existing migration gate in `infra/k8s/base/fleet-migration-job.yaml` as the model.
6. Run the identity provisioner in dry-run mode and archive its sanitized result.
7. Run the identity provisioner in apply mode.
8. Run the same identity provisioner again and require an `unchanged` result.
9. Verify the manually maintained system-operator roster and security-drift checks.
10. Deploy or promote the API version that accepts both token contracts.
11. Deploy public Nuxt, oauth2-proxy, and private admin Nuxt.
12. Switch public/admin/identity ingress only after readiness and end-to-end checks pass.

A failure in steps 1-9 blocks promotion of new application workloads. The release controller must not continue on a partially reconciled identity state.

### 8.2 Provisioned state

The provisioner owns and reconciles:

- the DOSVIT API resource indicator and access-token lifetime;
- the canonical API scopes and descriptions;
- the role definitions and role-to-scope mappings for `member`, `manager`, `admin`, and `platform-operator`;
- the dedicated public Nuxt Logto application and its exact redirect/logout URIs;
- the dedicated oauth2-proxy Logto application and its exact redirect/logout URIs;
- the ID-token organization role claim prerequisites for the oauth2-proxy application;
- exactly one DOSVIT system organization;
- exactly one organization for each selected platform municipality; and
- the platform municipality-to-Logto organization bindings and their audits.

Human users, credentials, social identities, municipality memberships, invitations, and role assignments are not general provisioning ownership. Existing DOSVIT membership operations continue through the journaled application workflows. System-organization membership remains manual.

### 8.3 Existing environment migration

The first authenticated rollout follows this sequence:

1. Reconcile the API resource, canonical scopes, and role definitions without changing human assignments.
2. Create and bind missing municipality organizations using the existing dry-run/apply contract in `docs/operators/municipality-logto-organization.md`.
3. Create the system organization and record its immutable organization ID in secret/configuration management.
4. Have authorized operators manually add the reviewed system administrator roster and assign `platform-operator` only in the system organization.
5. Verify each reviewed operator can obtain an ID token containing `<system-organization-id>:platform-operator`.
6. Remove any legacy `platform-operator` assignments from municipality organizations through an audited manual operation.
7. Verify no municipality organization contains `platform-operator` and the system organization contains no municipality roles.
8. Enable admin ingress through oauth2-proxy only after the API access matrix passes.

No rollout step renames existing `member`, `manager`, or `admin` role IDs.

## 9. Idempotency and drift rules

### 9.1 Idempotent convergence

A successful apply followed immediately by another apply must make no writes and report `unchanged`. Retries after interruption must converge by inspecting remote and platform state rather than blindly creating a second resource.

The municipality organization behavior remains consistent with `packages/auth-logto/src/municipality-organization.ts` and `packages/database/src/municipality-logto-organization.ts`: the Logto write and platform binding cannot be one distributed transaction, so a retry finds the exact organization and completes only the missing binding/audit transaction.

Every singleton is matched by an immutable identifier:

- API resource by exact resource indicator;
- applications by persisted/configured Logto application ID and expected application type;
- system organization by persisted organization ID plus DOSVIT ownership metadata;
- municipality organizations by bound organization ID or exact DOSVIT municipality metadata;
- roles and scopes by canonical ID/name within their expected owner.

Duplicate matches are always an error.

### 9.2 Automatically repairable owned drift

The provisioner may reconcile fields wholly owned by DOSVIT when the immutable identity is unambiguous:

- resource display name and token lifetime;
- canonical scope descriptions;
- role descriptions and exact role-to-scope mappings;
- application redirect, post-logout, and allowed-origin lists;
- application organization/role claim settings; and
- other non-secret client settings explicitly declared by the implementation.

The apply output records that reconciliation occurred without printing secrets or raw tokens.

### 9.3 Fail-closed drift

The provisioner stops without destructive repair when it observes:

- duplicate resources, clients, roles, scopes, system organizations, or municipality claims;
- an issuer or public identity domain different from the deployment contract;
- an application ID that exists with the wrong application type or ownership marker;
- a stored system organization ID that is missing, reused, or has conflicting ownership metadata;
- a municipality binding that points to a missing organization;
- a municipality organization whose UUID/key ownership metadata conflicts with the platform registry;
- one Logto organization claimed by multiple municipalities;
- `platform-operator` assigned outside the system organization;
- municipality roles assigned inside the system organization; or
- an unknown change that would require deleting a user, membership, role assignment, application, organization, scope, or resource.

Unknown Logto resources that are not DOSVIT-owned are left untouched. The automated provisioner does not delete identity objects or silently repair human membership. Operators resolve fail-closed drift through a documented, audited procedure and rerun dry-run before apply.

## 10. Deployment, configuration, and secrets

### 10.1 Compose

The authenticated Compose profile includes:

- PostgreSQL with a dedicated Logto database and role;
- the pinned Logto image with persistent data and health checks;
- an identity-provision one-shot service that depends on Logto health and database migration completion;
- public Nuxt built and run with public authentication enabled;
- oauth2-proxy configured against the Logto issuer;
- admin Nuxt built without the direct `@logto/nuxt` session boundary used for production admin authentication; and
- the API configured with both accepted token audiences and the system organization ID.

In the routed overlay:

- `id.dosvit.preview.dev.terion.pro` routes to Logto's public endpoint;
- each public municipality hostname routes to public Nuxt;
- each admin hostname routes to oauth2-proxy;
- oauth2-proxy's upstream is the private `admin-web:3000` service;
- `admin-web` has no Traefik labels and no host-published port; and
- the API remains internal for browser RPC traffic.

An explicitly unauthenticated local developer profile may continue to omit Logto and oauth2-proxy, but it must not be presented as the production-like authenticated stack and must not expose an authentication-disabled admin service on a shared or public network.

### 10.2 Kubernetes

`infra/k8s/base/` gains declarative resources for:

- Logto Deployment/Service, or a StatefulSet only if the selected storage layout requires it;
- Logto public Ingress at `id.dosvit.preview.dev.terion.pro`;
- oauth2-proxy Deployment/Service;
- an admin Ingress whose backend is oauth2-proxy;
- private admin Nuxt Service with no Ingress;
- NetworkPolicies for Logto, oauth2-proxy, admin Nuxt, API, DNS, and provisioning traffic;
- an identity-provision Job with `backoffLimit: 0`, a deadline, sanitized logs, and a promotion-gate annotation; and
- ConfigMap and Secret references for the configuration below.

The existing admin Ingress in `infra/k8s/base/ingresses.yaml` must stop targeting `dosvit-admin-web`. The admin Nuxt Deployment remains independently health-checked, but its readiness does not make it publicly reachable.

The identity-provision Job runs after platform and tenant migration Jobs and before application rollout. It uses the same immutable application image as the release, receives no browser-facing Service, and has network access only to the internal Logto Service, platform PostgreSQL, DNS, and telemetry.

### 10.3 Required non-secret configuration

Names may be exposed through the repository's existing Nuxt runtime mapping, but the deployment contract contains these values:

- `DOSVIT_LOGTO_ENDPOINT=https://id.dosvit.preview.dev.terion.pro`
- `DOSVIT_LOGTO_API_RESOURCE` with the stable DOSVIT API resource indicator
- public and admin external origins
- public Logto application ID
- oauth2-proxy Logto application/client ID
- `DOSVIT_LOGTO_ADMIN_ID_TOKEN_AUDIENCE` equal to the oauth2-proxy client ID
- `DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID`
- Logto Management API resource indicator when it differs from the self-hosted default
- oauth2-proxy OIDC issuer URL, redirect URL, upstream URL, requested scopes, secure-cookie policy, refresh interval, and header-replacement behavior
- municipality/admin hostname maps already used by the Nuxt applications

Authenticated production processes validate absolute HTTPS origins, reject missing values, reject equal API-resource and admin-ID-token audiences, and fail startup rather than falling back to anonymous admin behavior.

### 10.4 Secrets

Secrets are supplied through environment injection or mounted Secret references and never committed to ConfigMaps, Compose files, command arguments, images, or logs:

- Logto database password/connection credentials;
- Logto Management API client secret;
- public Nuxt Logto client secret;
- public Nuxt cookie encryption key;
- oauth2-proxy Logto client secret;
- oauth2-proxy cookie encryption secret;
- platform and tenant database credentials; and
- any provider, SMTP, or Logto connector credentials.

Admin Nuxt does not need the oauth2-proxy client secret or oauth2-proxy cookie secret. The API needs the public issuer, accepted audiences, and system organization ID, but not the oauth2-proxy client secret.

Secrets must support overlap during rotation where the component allows it. Rotation must not require exposing admin Nuxt directly. After rotation, old sessions may be invalidated deliberately and users reauthenticate through oauth2-proxy.

## 11. Failure behavior

### 11.1 Runtime authentication failures

- oauth2-proxy cannot reach Logto during a new admin login: return a gateway/authentication failure and do not contact admin Nuxt.
- oauth2-proxy receives an invalid OIDC response or cannot validate the ID token: reject the login and create no session.
- An Admin Nuxt application or RPC path receives no proxy-supplied bearer token: return 401 and make no authenticated API call.
- Admin Nuxt receives a bearer token but the API rejects signature, issuer, audience, expiry, or claim shape: return 401 without revealing token details.
- The token is valid but lacks a permitted role for the target municipality: return 403.
- The token is valid for a different municipality organization: return 403.
- A public request has no token: continue anonymously only for anonymous endpoints.
- Any flow presents a malformed or invalid token: never degrade to anonymous.
- JWKS refresh is unavailable: already cached valid keys may continue according to verifier cache behavior; an unknown key or unverifiable token fails closed. No stale-key bypass is added.

User-facing errors remain generic. Logs include a request/correlation ID, token contract, stable failure code, and target municipality ID where permitted, but never include raw bearer tokens, cookies, client secrets, or full ID-token claims.

### 11.2 Configuration and readiness failures

Authenticated production startup or readiness fails when:

- the issuer, audience, system organization ID, or required client configuration is missing;
- public/admin callback origins are not exact HTTPS origins;
- the API and admin ID-token audiences are equal;
- oauth2-proxy cannot load secure cookie/client-secret configuration;
- admin Nuxt is configured as publicly reachable without oauth2-proxy;
- the identity provisioner has not converged; or
- security drift exists in system/municipality role placement.

Logto, oauth2-proxy, Nuxt, and API liveness probes must not depend on a successful end-user login. Readiness may depend on local configuration validity and required downstream connectivity, but it must be bounded and must not leak identity data.

### 11.3 Provisioning failures

Provisioning emits sanitized structured outcomes and exits non-zero on ambiguity, drift, unavailable dependencies, or partial convergence. A retry inspects current state. It does not blindly repeat non-idempotent user or invitation operations. Release automation preserves the dry-run/apply evidence and blocks workload promotion.

## 12. Test strategy

### 12.1 Unit tests

Add focused tests for:

- organization access token verification remaining compatible with the current public flow;
- admin ID-token signature, issuer, audience, expiry, subject, and `organization_roles` validation;
- exact parsing of `<organization-id>:<role-id>` entries;
- malformed, missing, oversized, duplicate, unknown, or conflicting role claims;
- the access matrix for member, manager, admin, cross-municipality roles, system `platform-operator`, and misplaced `platform-operator`;
- canonical role-to-permission derivation from `packages/auth-logto/src/access-policy.ts`;
- prevention of token confusion between API-resource access tokens and oauth2-proxy ID tokens;
- configuration validation for distinct audiences and required production values;
- proxy profile headers never affecting authorization; and
- provisioning idempotency, duplicate detection, safe owned reconciliation, and fail-closed membership drift.

### 12.2 Service integration tests

Run integration tests with a fake or test OIDC issuer and real HTTP boundaries proving:

- oauth2-proxy replaces a browser-supplied `Authorization` header with the verified Logto ID token;
- oauth2-proxy strips spoofed profile headers before setting its presentation headers;
- unauthenticated admin requests never reach admin Nuxt;
- admin Nuxt forwards the bearer token only server-side and strips cookies from API requests;
- direct admin Nuxt application/RPC requests without the proxy token fail closed;
- the API independently rejects a token accepted only by a mocked proxy assertion;
- a municipality manager/admin can access only the matching municipality;
- a system `platform-operator` can access multiple municipalities;
- a municipality `platform-operator` cannot access any municipality through the system rule; and
- a public organization token continues to enforce exact municipality binding and scopes.

### 12.3 End-to-end tests

The authenticated deployment proof covers:

1. public anonymous browsing;
2. public member login and self-service RPC;
3. public wrong-organization denial;
4. admin redirect through oauth2-proxy and Logto;
5. municipality Moderator access to allowed admin operations;
6. municipality Admin access to admin-only operations;
7. User/member denial at the admin API;
8. cross-municipality denial for municipality staff;
9. system operator access to two municipalities;
10. expired/revoked admin session denial; and
11. logout clearing the oauth2-proxy session and preventing reuse.

### 12.4 Deployment validation

Release validation includes:

- Compose configuration rendering for the authenticated profile and routed overlay;
- proof that no authenticated Compose route or published port reaches admin Nuxt directly;
- Kubernetes `kustomize build`/schema validation;
- proof that admin Ingress targets oauth2-proxy and no Ingress targets admin Nuxt;
- NetworkPolicy reachability tests;
- Logto discovery and callback checks at the exact preview hostname;
- identity provision dry-run, apply, and second unchanged apply; and
- secret scans ensuring no client secret, cookie secret, credential, token, or private key enters committed manifests or logs.

## 13. Documentation requirements

Implementation updates the following documentation in the same release:

- `docs/operators/container-stack.md` with authenticated Compose startup, health checks, shutdown, and recovery;
- `docs/operators/municipality-logto-organization.md` with the combined release-time provisioning order and unchanged second-apply requirement;
- a system-operator runbook covering manual roster changes, security review, emergency revocation, and drift remediation;
- a Logto operations runbook covering backup/restore, signing-key rotation, Management API credentials, upgrades, and public-versus-private endpoints;
- Kubernetes deployment documentation covering migration/provisioning gates, ingress, NetworkPolicy, and Secret creation;
- authentication troubleshooting with stable 401/403/provisioning failure codes and safe logging guidance; and
- the product role glossary mapping User -> `member`, Moderator -> `manager`, Admin -> `admin`, and system-wide administrator -> system-organization `platform-operator`.

Documentation must continue to state that profile headers are presentation-only and signed token claims are authoritative.

## 14. Rollout and rollback

### 14.1 Rollout phases

1. **Prepare DNS, TLS, persistence, and secrets.** Establish `id.dosvit.preview.dev.terion.pro`, internal Management API reachability, backup/restore, and secret injection.
2. **Deploy Logto without application cutover.** Verify discovery, signing keys, database persistence, and private administration.
3. **Run database migrations.** Complete platform and explicit tenant fleet migrations.
4. **Reconcile identity state.** Dry-run, apply, and require an unchanged second apply for resources, clients, the system organization, municipality organizations, and bindings.
5. **Establish the system operator roster.** Assign reviewed humans manually, verify signed role claims, and remove misplaced legacy operator assignments.
6. **Deploy API dual-token verification.** Keep the current public organization-token flow working while adding admin ID-token verification and role authorization.
7. **Enable public authentication.** Configure the public Logto application and validate municipality-scoped login.
8. **Insert oauth2-proxy and privatize admin Nuxt.** Change Compose/Kubernetes routes so the proxy is the only admin entry point before enabling admin traffic.
9. **Run the complete access matrix and observability checks.** Include spoofed-header, wrong-organization, expired-token, and direct-upstream tests.
10. **Promote traffic.** Retain release evidence for migrations, identity reconciliation, roster review, and end-to-end tests.

### 14.2 Rollback rules

- Never roll back by routing public traffic directly to admin Nuxt.
- If oauth2-proxy or admin token verification fails after cutover, disable the admin route while retaining private admin Nuxt and Logto for diagnosis.
- The API rollout should remain backward-compatible with the existing public organization access-token contract, allowing the public application to roll back independently.
- Do not delete Logto organizations, applications, memberships, or platform bindings during rollback.
- Database and identity changes are forward-reconciled. Rerun the pinned provisioner after correcting configuration rather than applying ad hoc destructive changes.
- If public authentication must be disabled temporarily, use the explicit public-auth feature boundary only where anonymous product behavior is acceptable; admin authentication has no anonymous production fallback.

## 15. Acceptance criteria

The design is implemented when all of the following are true:

- Logto is self-hosted and reachable at `https://id.dosvit.preview.dev.terion.pro`.
- Every selected municipality is bound to exactly one current Logto organization.
- Exactly one current system organization exists.
- Canonical municipality role IDs remain `member`, `manager`, and `admin`, displayed as User, Moderator, and Admin.
- System-wide administrators are manually assigned `platform-operator` in the system organization only.
- Public Nuxt continues to send municipality organization access tokens to the API.
- Every public admin request passes through oauth2-proxy.
- Admin Nuxt is not publicly reachable except through oauth2-proxy.
- oauth2-proxy supplies a verified Logto ID token to admin Nuxt, and admin Nuxt forwards it only server-side.
- The API independently validates that ID token and authorizes from signed `organization_roles` through the canonical role-to-permission map.
- Proxy profile headers are documented, implemented, and tested as presentation-only.
- Provisioning is ordered after migrations, is safe to retry, reports drift, and produces `unchanged` on a second apply.
- Compose and Kubernetes enforce the same trust boundaries.
- Unit, integration, end-to-end, deployment, and secret-scan checks pass before promotion.
