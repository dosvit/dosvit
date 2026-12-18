import { sql } from 'drizzle-orm'
import {
  bigint,
  check,
  foreignKey,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

const tenantIdentityReference = pgTable('dosvit_tenant_identity', {
  municipalityId: uuid().primaryKey(),
})

export const storedObjectState = pgEnum('stored_object_state', [
  'pending',
  'ready',
  'retired',
  'deleted',
])

export const storedObjects = pgTable(
  'stored_objects',
  {
    id: uuid().primaryKey(),
    municipalityId: uuid().notNull(),
    ownerFeature: varchar({ length: 63 }).notNull(),
    objectKey: text().notNull(),
    originalName: varchar({ length: 1_024 }).notNull(),
    mediaType: varchar({ length: 255 }).notNull(),
    sizeBytes: bigint({ mode: 'number' }).notNull(),
    sha256: varchar({ length: 64 }).notNull(),
    state: storedObjectState().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    readyAt: timestamp({ withTimezone: true, mode: 'date' }),
    retiredAt: timestamp({ withTimezone: true, mode: 'date' }),
    deletedAt: timestamp({ withTimezone: true, mode: 'date' }),
  },
  (table) => [
    foreignKey({
      name: 'stored_objects_municipality_identity_fk',
      columns: [table.municipalityId],
      foreignColumns: [tenantIdentityReference.municipalityId],
    })
      .onDelete('restrict')
      .onUpdate('restrict'),
    uniqueIndex('stored_objects_object_key_unique').on(table.objectKey),
    index('stored_objects_owner_state_index').on(
      table.ownerFeature,
      table.state,
      table.id,
    ),
    check(
      'stored_objects_owner_feature_check',
      sql`${table.ownerFeature} ~ '^[a-z][a-z0-9-]{0,62}$'`,
    ),
    check(
      'stored_objects_object_key_check',
      sql`length(${table.objectKey}) <= 1024
        and ${table.objectKey} ~ (
          '^originals/' || ${table.municipalityId}::text || '/' ||
          ${table.ownerFeature} || '/' || ${table.id}::text ||
          '\\.[a-z0-9]{1,10}$'
        )`,
    ),
    check(
      'stored_objects_original_name_check',
      sql`length(btrim(${table.originalName})) > 0`,
    ),
    check(
      'stored_objects_media_type_check',
      sql`${table.mediaType} ~* '^[a-z0-9!#$&^_.+-]+/[a-z0-9!#$&^_.+-]+$'`,
    ),
    check(
      'stored_objects_size_bytes_check',
      sql`${table.sizeBytes} between 0 and 9007199254740991`,
    ),
    check(
      'stored_objects_sha256_check',
      sql`${table.sha256} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'stored_objects_lifecycle_check',
      sql`(
        (${table.state} = 'pending' and
          ${table.readyAt} is null and
          ${table.retiredAt} is null and
          ${table.deletedAt} is null)
        or
        (${table.state} = 'ready' and
          ${table.readyAt} is not null and
          ${table.retiredAt} is null and
          ${table.deletedAt} is null)
        or
        (${table.state} = 'retired' and
          ${table.readyAt} is not null and
          ${table.retiredAt} is not null and
          ${table.deletedAt} is null)
        or
        (${table.state} = 'deleted' and
          ${table.readyAt} is not null and
          ${table.retiredAt} is not null and
          ${table.deletedAt} is not null)
      )`,
    ),
    check(
      'stored_objects_lifecycle_order_check',
      sql`(${table.readyAt} is null or ${table.readyAt} >= ${table.createdAt})
        and (${table.retiredAt} is null or ${table.retiredAt} >= ${table.readyAt})
        and (${table.deletedAt} is null or ${table.deletedAt} >= ${table.retiredAt})`,
    ),
  ],
)
