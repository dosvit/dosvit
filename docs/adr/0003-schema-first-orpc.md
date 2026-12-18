# ADR 0003: Schema-first oRPC

- Status: Accepted
- Date: 2026-07-30

## Context

The legacy GraphQL gateway dynamically composed application schemas and
required service discovery, caches, invalidation, and client SDK machinery.
The replacement needs typed calls, not runtime schema composition.

## Decision

Browser-safe Zod schemas and `@orpc/contract` procedures live in the contracts
workspace package. Server feature modules use `implement(contract)` and the API
statically composes the checked root router. Clients import contracts and never
server routers, repositories, environment access, or database types.

## Consequences

- Contract changes fail at build time across implementers and consumers.
- Transport, auth, database, and framework behavior stay out of contracts.
- There is no GraphQL gateway or generated SDK release process.

## Required proof

Every feature must have contract, implementation, transport, authorization,
validation, and browser-consumption tests.
