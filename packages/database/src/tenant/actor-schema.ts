import {
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

import { tenantIdentity } from './system-schema'

/**
 * A municipality-local projection of a Logto user.
 *
 * Logto remains authoritative for credentials, organization membership, and
 * roles. This table supplies stable product foreign keys plus the small
 * display/contact snapshot needed by municipality-owned domain records.
 */
export const tenantActors = pgTable(
  'tenant_actors',
  {
    id: uuid().primaryKey(),
    municipalityId: uuid()
      .notNull()
      .references(() => tenantIdentity.municipalityId, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    logtoSubject: varchar({ length: 255 }).notNull(),
    logtoOrganizationId: varchar({ length: 80 }).notNull(),
    displayName: text(),
    email: varchar({ length: 254 }),
    phone: varchar({ length: 40 }),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('tenant_actors_logto_identity_unique').on(
      table.municipalityId,
      table.logtoOrganizationId,
      table.logtoSubject,
    ),
    uniqueIndex('tenant_actors_audit_identity_unique').on(
      table.id,
      table.municipalityId,
      table.logtoOrganizationId,
      table.logtoSubject,
    ),
    index('tenant_actors_municipality_index').on(table.municipalityId),
  ],
)
