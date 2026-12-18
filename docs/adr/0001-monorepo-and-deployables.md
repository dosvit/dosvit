# ADR 0001: Bun/Turborepo modular monolith

- Status: Accepted
- Date: 2026-07-30

## Context

The legacy product split ordinary product changes across application services,
version catalogs, SDKs, gateways, and separately composed frontends. The team
and fleet do not need independent feature deployment.

## Decision

Use one Bun workspace and lockfile with Turborepo as the task graph. Public
Nuxt, admin Nuxt, API, and worker are separately runnable deployables built and
promoted from one repository and one product version. Features remain
package-level modules and are never independently versioned or deployed.

## Consequences

- Cross-feature changes stay atomic and type-checked.
- Process boundaries may scale independently without becoming product-service
  ownership boundaries.
- There is no application store, dependency solver, feature release train, or
  runtime module discovery.

## Required proof

CI must install once and run formatting, linting, types, tests, migrations, and
production builds reproducibly.
