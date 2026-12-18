import { sql } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

import { tenantActors } from './actor-schema'

/**
 * Municipality-local employment metadata for a staff actor. Logto remains
 * authoritative for credentials, organization membership, roles, and access.
 */
export const staffProfiles = pgTable(
  'staff_profiles',
  {
    id: uuid().primaryKey(),
    actorId: uuid()
      .notNull()
      .references(() => tenantActors.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    position: text(),
    revision: integer().notNull().default(0),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('staff_profiles_actor_unique').on(table.actorId),
    index('staff_profiles_updated_index').on(table.updatedAt, table.id),
    check(
      'staff_profiles_position_check',
      sql`${table.position} is null or (length(btrim(${table.position})) between 1 and 300 and ${table.position} = btrim(${table.position}))`,
    ),
    check(
      'staff_profiles_revision_check',
      sql`${table.revision} between 0 and 2147483647`,
    ),
    check(
      'staff_profiles_timestamps_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)
