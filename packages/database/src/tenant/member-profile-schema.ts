import type { MemberProfileAddress } from '@dosvit/contracts/member-profile'
import { sql } from 'drizzle-orm'
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

import { tenantActors } from './actor-schema'

/**
 * Municipality-local application data for a Logto organization member.
 * Credentials, organization membership, roles, and account linking never
 * enter this table. The actor foreign key cannot cross municipality databases.
 */
export const memberProfiles = pgTable(
  'member_profiles',
  {
    id: uuid().primaryKey(),
    actorId: uuid()
      .notNull()
      .references(() => tenantActors.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    birthDate: date({ mode: 'string' }),
    registrationAddress: jsonb().$type<MemberProfileAddress>(),
    livingAddress: jsonb().$type<MemberProfileAddress>(),
    socialStatus: text(),
    preferentialCategory: text(),
    revision: integer().notNull().default(0),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('member_profiles_actor_unique').on(table.actorId),
    index('member_profiles_updated_index').on(table.updatedAt, table.id),
    check(
      'member_profiles_birth_date_check',
      sql`${table.birthDate} is null or ${table.birthDate} >= date '1900-01-01'`,
    ),
    check(
      'member_profiles_registration_address_object_check',
      sql`${table.registrationAddress} is null or jsonb_typeof(${table.registrationAddress}) = 'object'`,
    ),
    check(
      'member_profiles_living_address_object_check',
      sql`${table.livingAddress} is null or jsonb_typeof(${table.livingAddress}) = 'object'`,
    ),
    check(
      'member_profiles_social_status_check',
      sql`${table.socialStatus} is null or (length(btrim(${table.socialStatus})) between 1 and 300 and ${table.socialStatus} = btrim(${table.socialStatus}))`,
    ),
    check(
      'member_profiles_preferential_category_check',
      sql`${table.preferentialCategory} is null or (length(btrim(${table.preferentialCategory})) between 1 and 300 and ${table.preferentialCategory} = btrim(${table.preferentialCategory}))`,
    ),
    check(
      'member_profiles_revision_check',
      sql`${table.revision} between 0 and 2147483647`,
    ),
    check(
      'member_profiles_timestamps_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)
