# ADR 0010: Tiptap rich text and server sanitation

- Status: Accepted
- Date: 2026-07-30

## Context

Content features need structured editing, legacy HTML import, SSR, search text,
and protection from unsafe markup.

## Decision

Use Tiptap with a deliberately limited extension allow-list. Define one
canonical stored representation per content field. Sanitize and normalize at
every server write/import boundary; client editor configuration is never a
security boundary. Legacy imports produce an exception report for discarded or
rewritten markup.

## Consequences

- Features reuse serialization rules without receiving a generic CMS schema.
- Unsupported HTML is rejected or normalized deliberately.
- Renderer, search projection, migration, and editor versions must remain
  compatible with stored content.

## Required proof

Round trips, malicious markup, legacy fixtures, SSR output, links/media,
accessibility, and search extraction must be tested.
