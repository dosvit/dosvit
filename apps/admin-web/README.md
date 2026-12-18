# DOSVIT admin web

The authenticated admin host is a private oauth2-proxy upstream. oauth2-proxy
owns the Logto OIDC session and must replace inbound identity headers before it
forwards requests to Admin Nuxt.

## Trusted upstream contract

Set `DOSVIT_ADMIN_AUTH_ENABLED=true` for an authenticated deployment. In this
mode every application request except the private health endpoints requires:

```http
Authorization: Bearer <verified Logto ID token>
```

oauth2-proxy may also provide these presentation-only headers:

- `X-Forwarded-User`
- `X-Forwarded-Preferred-Username`
- `X-Forwarded-Email`
- `X-Forwarded-Groups`

Admin Nuxt validates their shape for display but never derives a municipality,
role, permission, or audit actor from them. The bearer token remains server-only
and is forwarded unchanged to the API, which independently verifies and
authorizes it. Cookies and all proxy identity/profile headers are removed from
the API request.

The browser-facing identity routes belong to oauth2-proxy:

- Start login: `/oauth2/start`
- Login page: `/oauth2/sign_in`
- Start logout: `/oauth2/sign_out`
- OIDC callback: `/oauth2/callback`

Admin Nuxt does not register a Logto callback or create a second Logto session.

## Local development

An isolated local UI process may set `DOSVIT_ADMIN_AUTH_ENABLED=false`. RPC
requests still require one of the explicitly configured browser-regression
bearer tokens; Admin Nuxt never falls back to an anonymous API request.
Authenticated production deployments must set `DOSVIT_ADMIN_AUTH_ENABLED=true`.
