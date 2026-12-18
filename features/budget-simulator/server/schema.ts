import { sql } from 'drizzle-orm'
import {
  check,
  integer,
  pgTable,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core'

export const budgetSimulatorSettings = pgTable(
  'budget_simulator_settings',
  {
    key: varchar({ length: 16 }).primaryKey(),
    providerPath: varchar({ length: 50 }),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check(
      'budget_simulator_settings_singleton_check',
      sql`${table.key} = 'default'`,
    ),
    check(
      'budget_simulator_settings_provider_path_check',
      sql`${table.providerPath} is null or ${table.providerPath} ~ '^[a-z0-9]([a-z0-9_-]{0,48}[a-z0-9])?$'`,
    ),
    check(
      'budget_simulator_settings_revision_check',
      sql`${table.revision} >= 1`,
    ),
    check(
      'budget_simulator_settings_timestamps_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)
