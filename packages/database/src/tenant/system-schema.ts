import { pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'

/**
 * One defensive identity record per municipality database. Business feature
 * tables remain feature-owned; this row lets tooling prove that a restored or
 * rerouted physical database belongs to the expected municipality.
 */
export const tenantIdentity = pgTable('dosvit_tenant_identity', {
  municipalityId: uuid().primaryKey(),
  databaseName: varchar({ length: 63 }).notNull(),
  createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
})
