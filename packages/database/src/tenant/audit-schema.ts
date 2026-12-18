import { sql } from 'drizzle-orm'
import {
  check,
  foreignKey,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

import { tenantActors } from './actor-schema'
import { tenantIdentity } from './system-schema'

export type AuditJsonValue =
  | boolean
  | number
  | string
  | null
  | { readonly [key: string]: AuditJsonValue }
  | readonly AuditJsonValue[]

export const auditActorType = pgEnum('audit_actor_type', [
  'authenticated',
  'system',
])

/**
 * Append-only municipality audit history. Actor identity is copied into each
 * row so later profile changes cannot alter the historical attribution.
 */
export const auditEvents = pgTable(
  'audit_events',
  {
    id: uuid().primaryKey(),
    municipalityId: uuid()
      .notNull()
      .references(() => tenantIdentity.municipalityId, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    actorType: auditActorType().notNull(),
    actorId: uuid(),
    actorSubject: varchar({ length: 255 }),
    actorOrganizationId: varchar({ length: 80 }),
    actorDisplayName: text(),
    systemActor: varchar({ length: 120 }),
    requestId: varchar({ length: 128 }),
    featureKey: varchar({ length: 80 }).notNull(),
    action: varchar({ length: 120 }).notNull(),
    targetType: varchar({ length: 120 }),
    targetId: varchar({ length: 255 }),
    details: jsonb().$type<AuditJsonValue>().notNull(),
    occurredAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    recordedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    foreignKey({
      name: 'audit_events_actor_identity_fk',
      columns: [
        table.actorId,
        table.municipalityId,
        table.actorOrganizationId,
        table.actorSubject,
      ],
      foreignColumns: [
        tenantActors.id,
        tenantActors.municipalityId,
        tenantActors.logtoOrganizationId,
        tenantActors.logtoSubject,
      ],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    check(
      'audit_events_actor_shape_check',
      sql`(
        (
          ${table.actorType} = 'authenticated'
          and ${table.actorId} is not null
          and ${table.actorSubject} is not null
          and ${table.actorOrganizationId} is not null
          and ${table.systemActor} is null
        )
        or
        (
          ${table.actorType} = 'system'
          and ${table.actorId} is null
          and ${table.actorSubject} is null
          and ${table.actorOrganizationId} is null
          and ${table.actorDisplayName} is null
          and ${table.systemActor} is not null
        )
      )`,
    ),
    check(
      'audit_events_target_shape_check',
      sql`(
        (${table.targetType} is null and ${table.targetId} is null)
        or
        (${table.targetType} is not null and ${table.targetId} is not null)
      )`,
    ),
    index('audit_events_occurred_at_index').on(table.occurredAt),
    index('audit_events_actor_index').on(table.actorId),
    index('audit_events_target_index').on(
      table.targetType,
      table.targetId,
      table.occurredAt,
    ),
  ],
)
