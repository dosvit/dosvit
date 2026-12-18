# ADR 0012: Ukrainian-only initial localization

- Status: Accepted
- Date: 2026-07-30

## Context

All current Core clients use the Ukrainian product behavior and no exported
client config requires another locale. The legacy translated-content machinery
would add complexity without a current requirement.

## Decision

Use fixed `uk-UA` interface messages and locale-aware date/number formatting.
Keep feature-specific Ukrainian copy with the feature that owns the screen;
keep only genuinely shared shell, validation, and accessibility messages in a
small code-owned shared catalog. Do not add a runtime i18n framework,
per-client locale settings, or a generic multilingual content model. A feature
may model another language only when a concrete approved content requirement
exists.

## Consequences

- Repeated validation, accessibility, system messages, and formatting helpers
  have one source of truth without turning all product copy into indirection.
- Legacy localization columns are mapped deliberately rather than copied as a
  framework.

## Required proof

Ukrainian UI, dates, numbers, sorting, pluralization, validation, and imported
content rendering must be covered by tests.

## Repository implementation status

Both Nuxt hosts load Zod's Ukrainian locale during early application startup,
before feature forms validate input. The public-host check resets Zod to
English, applies the DOSVIT initializer, and verifies that a validation error is
Ukrainian rather than an English fallback. This is the intended fixed `uk-UA`
policy; no runtime locale switch or generic i18n framework has been added.

The browser-safe `@dosvit/localization` package now owns one
`Intl.PluralRules('uk-UA')`-backed `ukrainianPlural` primitive. Feature copy
continues to own the actual `one`/`few`/`many` phrases so grammatical context
is explicit, including forms used after a preposition. Public and admin
cardinal counters use the primitive instead of fixed genitive plurals or local
modulo rules. Invariant units such as `фото`, category headings where the label
precedes the value, and ratios with an already fixed governing total are not
forced through the helper. Focused tests cover zero, Ukrainian teens,
one/few/many endings, 21/22/25-style values, and contextual singular forms in
survey validation.
