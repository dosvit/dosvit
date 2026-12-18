import { linksColorTokens } from '@dosvit/contracts/links'
import {
  boolean,
  index,
  pgEnum,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

export const linksColorToken = pgEnum('links_color_token', linksColorTokens)

/**
 * The selected database already identifies the municipality, so tenant IDs do
 * not belong in feature tables.
 */
export const linksExternalLinks = pgTable(
  'links_external_links',
  {
    id: uuid().defaultRandom().primaryKey(),
    label: varchar({ length: 191 }).notNull(),
    url: varchar({ length: 2_048 }).notNull(),
    colorToken: linksColorToken().notNull(),
    isActive: boolean().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    index('links_external_links_public_order_index').on(
      table.isActive,
      table.createdAt,
      table.id,
    ),
  ],
)
