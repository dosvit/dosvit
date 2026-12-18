import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import type * as tenantSchema from './schema'

/**
 * The query surface needed by tenant repositories. A normal tenant database
 * and a Drizzle transaction both satisfy this type, so an audit insert can
 * share the domain write transaction that it records.
 */
export type TenantDatabaseSession = Pick<
  NodePgDatabase<typeof tenantSchema>,
  'insert' | 'select'
>
