# ADR 0002: Static Nuxt composition and UI foundations

- Status: Accepted
- Date: 2026-07-31

## Context

Features are mostly self-contained inside common public and administration
chrome. Nuxt Layers were judged cumbersome and runtime federation would restore
deployment, dependency, and outage problems that the rewrite removes.

## Decision

Each host explicitly imports a small build-time feature definition and Nuxt
module. Features own canonical routes and lazy page components. Hosts own
conflict policy, client/auth context, themes, errors, loading, and chrome.

The public host uses source-owned shadcn-vue primitives themed to DOSVIT's
legacy visual language. The administration host uses Nuxt UI for its
application-shell and CRUD primitives. Public features do not import Nuxt UI;
admin features do not import the public shadcn-vue component source.

## Consequences

- One router, dependency graph, SSR model, and release remain.
- Enabled features are runtime data, but compiled feature availability is a
  build-time fact.
- Component libraries provide primitives; neither library's demo aesthetic is
  the product design.

## Required proof

SSR, hydration, route conflicts, unknown enabled keys, lazy bundles, package
boundaries, accessibility, and visual regression must be tested.
