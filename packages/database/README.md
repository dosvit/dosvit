# `@dosvit/database`

This package owns the platform registry, one-database-per-municipality runtime,
Drizzle schemas, fleet migrations, and guarded database/identity operator
workflows. Logto credentials remain in `@dosvit/auth-logto`; the database
package receives only the narrow organization-management boundary needed by a
workflow.

## Municipality Logto organization

The default command is a read-only plan for exactly one existing platform
municipality:

```sh
bun run operator:provision:municipality-organization -- \
  --municipality-id 10000000-0000-4000-8000-000000000001
```

Apply additionally requires the exact confirmation and the existing
`DOSVIT_PROVISION_OPERATOR_*` audit identity:

```sh
bun run operator:provision:municipality-organization -- \
  --municipality-id 10000000-0000-4000-8000-000000000001 \
  --apply \
  --confirm BIND_ONE_MUNICIPALITY_LOGTO_ORGANIZATION
```

Apply reconciles the canonical DOSVIT API resource, scopes, and organization
roles, but its typed Logto port contains no user or credential operations. It
creates at most one organization, then commits the platform binding and audit
event in one PostgreSQL transaction. An exact rerun returns `unchanged` and
does not write another Logto object or audit event.

See the [operator runbook](../../docs/operators/municipality-logto-organization.md)
for prerequisites, failure behavior, and privacy guarantees.
