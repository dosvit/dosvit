# Authentication troubleshooting

## Start with the status code

**401 Unauthorized** means authentication could not be established. Typical
causes are a missing bearer token on a protected path, expired token, invalid
signature, wrong issuer or audience, malformed claims, failed oauth2-proxy OIDC
exchange, or direct access to private Admin Nuxt without the proxy-supplied
token. A present invalid public token never degrades to anonymous access.

**403 Forbidden** means the token was valid but did not authorize the requested
municipality or operation. Typical causes are User/`member` attempting an admin
operation, Moderator/`manager` attempting an Admin-only operation, a role held
only in another municipality, or `platform-operator` assigned outside the
configured system organization.

Do not change a 403 into a 401 by hiding role or municipality errors, and do not
solve either status by trusting an oauth2-proxy profile header.

## Diagnosis sequence

1. Retain the request/correlation ID, target hostname, HTTP status, release
   version, and UTC timestamp.
2. Confirm the hostname resolves to the expected municipality. The host map and
   platform registry choose the tenant; identity claims do not.
3. For admin traffic, confirm ingress/router targets oauth2-proxy and no ingress
   or host port targets `admin-web`/`dosvit-admin-web` directly.
4. Confirm Logto discovery is healthy at
   `/oidc/.well-known/openid-configuration` and that the configured issuer is
   exact.
5. For a 401, verify which signed token contract was expected:
   `DOSVIT_LOGTO_API_RESOURCE` for a public municipality access token or
   `DOSVIT_LOGTO_ADMIN_APPLICATION_ID` for an admin ID token. These audiences
   must differ.
6. For a 403, compare the target municipality's stored Logto organization ID
   with the verified claim. An entry for municipality A must be denied at
   municipality B.
7. Check role placement: `member`, `manager`, and `admin` belong in municipality
   organizations; `platform-operator` belongs only in
   `DOSVIT_LOGTO_SYSTEM_ORGANIZATION_ID`.
8. Reproduce after a complete sign-out/sign-in before declaring a current role
   assignment ineffective.

## Stale oauth2-proxy sessions

The Kubernetes base sets `OAUTH2_PROXY_COOKIE_REFRESH=5m` and
`OAUTH2_PROXY_COOKIE_EXPIRE=8h`. The role set in an admin ID token is a signed
snapshot, so a recently changed role may remain visible until refresh. Compose
does not override those two oauth2-proxy defaults.

For normal changes, visit `/oauth2/sign_out`, then `/oauth2/sign_in`, and retest.
For an urgent individual revocation, remove the Logto role/membership and revoke
the user's Logto sessions. For immediate fleet-wide invalidation, rotate
`OAUTH2_PROXY_COOKIE_SECRET` and restart oauth2-proxy as described in
[System operator roster](./system-operator-roster.md). Restarting without
changing the cookie secret does not invalidate a still-valid cookie.

## Logout and revocation

- Admin logout starts at `/oauth2/sign_out`; the UI returns to
  `/oauth2/sign_in`.
- Public logout is `/auth/logout`.
- Browser logout clears that browser's application/proxy session. It does not
  replace server-side Logto session revocation for an incident.
- Removing a role prevents newly issued tokens from carrying it, but already
  issued tokens remain bounded by their expiry and proxy refresh behavior.
- Never expose Admin Nuxt directly as a logout or recovery workaround.

## Safe logs

Application and provisioning logs may include a request/correlation ID, stable
failure code, token contract name, target municipality UUID where policy
permits, mode, outcome, and change type. They must never include:

- bearer or ID/access tokens, authorization headers, JWKS private material;
- session cookies or oauth2-proxy cookie contents;
- client, cookie, database, connector, SMTP, or provider secrets;
- complete token claims, raw Logto Management API responses, or password-reset
  data; or
- email addresses merely to make an authorization decision easier to debug.

The identity provisioner intentionally emits sanitized JSON. Its stable
control-plane codes are `APPLICATION_MISSING`, `APPLICATION_CONFLICT`,
`SYSTEM_ORGANIZATION_DRIFT`, and `ROLE_PLACEMENT_DRIFT`; other failures are
reported as `IDENTITY_RECONCILIATION_FAILED`. Investigate those codes in
access-controlled Logto/PostgreSQL telemetry instead of adding verbose secret-
or identity-bearing output.

## Signed claims versus presentation headers

Only API-verified signed claims authorize requests:

- public access-token `organization_id` and `scope`;
- admin ID-token `organization_roles`; and
- verified `sub` for the actor subject.

`X-Forwarded-User`, `X-Forwarded-Email`,
`X-Forwarded-Preferred-Username`, `X-Forwarded-Groups`, and similar proxy
headers are presentation-only. They may display a sanitized account label after
oauth2-proxy replaces browser-supplied values, but they cannot grant a role,
select a municipality, identify an audit actor without the matching verified
`sub`, or override a signed claim. Admin Nuxt removes them from API requests.
