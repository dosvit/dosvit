# Public Discussions feature

The feature owns its contract-backed domain, persistence adapter, and both Nuxt
surfaces. It does not contain sample UI data: every screen calls the composed
`publicDiscussions` oRPC contract.

## Public routes

- `/public-discussions` — overview, participation statistics, latest materials,
  and upcoming meetings.
- `/public-discussions/list` — searchable public material list;
  `/public-discussions/acts` remains an alias.
- `/public-discussions/show/:id` — material, section reactions, scoped comment
  threads, related documents, and meetings.
- `/public-discussions/consultations` — searchable upcoming/past meeting list.
- `/public-discussions/consultation/:id` — meeting details, mapped address, and
  agenda materials.
- `/public-discussions/about` — municipality-authored explanation of the
  participation process.

Public reads work anonymously. Comment and reaction failures explicitly explain
that municipality membership is required; the server remains authoritative for
that rule.

## Admin routes

- `/public-discussions` — combined material and meeting workspace.
- `/public-discussions/acts/new` and `/public-discussions/acts/:id` — full act
  editor and lifecycle controls.
- `/public-discussions/consultations/new` and
  `/public-discussions/consultations/:id` — meeting editor and archive action.
- `/public-discussions/dictionaries` — category, type, and tag management with
  optimistic revision checks.
- `/public-discussions/settings` — public introduction editor.

The host application is responsible for composing the public/admin Nuxt module,
providing the common chrome, authentication entry points, and mounting the oRPC
client. A dedicated cross-material moderation queue and Photon address picker
remain host-level follow-up work; contextual public comments and manual address
entry already use the production contract.
