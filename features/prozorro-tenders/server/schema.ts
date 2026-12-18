import type {
  ProzorroImportRun,
  ProzorroTenderOwner,
  ProzorroTenderStatusGroup,
} from '@dosvit/contracts/prozorro-tenders'
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

export const prozorroTenderStatusGroup = pgEnum(
  'prozorro_tender_status_group',
  [
    'active',
    'completed',
    'unsuccessful',
    'cancelled',
    'other',
  ] as const satisfies readonly [
    ProzorroTenderStatusGroup,
    ProzorroTenderStatusGroup,
    ProzorroTenderStatusGroup,
    ProzorroTenderStatusGroup,
    ProzorroTenderStatusGroup,
  ],
)

export const prozorroTenderOwnerKind = pgEnum('prozorro_tender_owner_kind', [
  'community-structure',
  'enterprise',
] as const satisfies readonly [
  ProzorroTenderOwner['kind'],
  ProzorroTenderOwner['kind'],
])

export const prozorroImportRunState = pgEnum('prozorro_import_run_state', [
  'running',
  'succeeded',
  'failed',
] as const satisfies readonly [
  ProzorroImportRun['state'],
  ProzorroImportRun['state'],
  ProzorroImportRun['state'],
])

export const prozorroTenderSettings = pgTable(
  'prozorro_tender_settings',
  {
    singleton: boolean().primaryKey().default(true),
    /** Documents owns this projection; the optional feature reference is not a FK. */
    relatedDocumentsTagId: uuid(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check(
      'prozorro_tender_settings_singleton_check',
      sql`${table.singleton} = true`,
    ),
    check(
      'prozorro_tender_settings_revision_check',
      sql`${table.revision} >= 0`,
    ),
    check(
      'prozorro_tender_settings_timestamp_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

export const prozorroTenderImportRuns = pgTable(
  'prozorro_tender_import_runs',
  {
    id: uuid().primaryKey(),
    idempotencyKey: varchar({ length: 300 }).notNull(),
    state: prozorroImportRunState().notNull(),
    startedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    finishedAt: timestamp({ withTimezone: true, mode: 'date' }),
    discovered: integer().notNull(),
    fetched: integer().notNull(),
    created: integer().notNull(),
    updated: integer().notNull(),
    unchanged: integer().notNull(),
    rejected: integer().notNull(),
    retired: integer().notNull(),
    failureCode: varchar({ length: 100 }),
  },
  (table) => [
    uniqueIndex('prozorro_tender_import_runs_idempotency_key_unique').on(
      table.idempotencyKey,
    ),
    uniqueIndex('prozorro_tender_import_runs_single_running_unique')
      .on(sql`((true))`)
      .where(sql`${table.state} = 'running'`),
    index('prozorro_tender_import_runs_started_at_index').on(
      table.startedAt,
      table.id,
    ),
    check(
      'prozorro_tender_import_runs_idempotency_key_check',
      sql`length(btrim(${table.idempotencyKey})) between 1 and 300 and ${table.idempotencyKey} = btrim(${table.idempotencyKey})`,
    ),
    check(
      'prozorro_tender_import_runs_counters_check',
      sql`${table.discovered} >= 0 and ${table.fetched} >= 0 and ${table.created} >= 0 and ${table.updated} >= 0 and ${table.unchanged} >= 0 and ${table.rejected} >= 0 and ${table.retired} >= 0`,
    ),
    check(
      'prozorro_tender_import_runs_state_check',
      sql`(
        ${table.state} = 'running'
        and ${table.finishedAt} is null
        and ${table.failureCode} is null
      ) or (
        ${table.state} = 'succeeded'
        and ${table.finishedAt} is not null
        and ${table.finishedAt} >= ${table.startedAt}
        and ${table.failureCode} is null
      ) or (
        ${table.state} = 'failed'
        and ${table.finishedAt} is not null
        and ${table.finishedAt} >= ${table.startedAt}
        and ${table.failureCode} is not null
        and length(btrim(${table.failureCode})) between 1 and 100
        and ${table.failureCode} = btrim(${table.failureCode})
      )`,
    ),
  ],
)

export const prozorroTenders = pgTable(
  'prozorro_tenders',
  {
    id: uuid().primaryKey(),
    sourceId: varchar({ length: 200 }).notNull(),
    tenderId: varchar({ length: 200 }).notNull(),
    title: varchar({ length: 4_000 }).notNull(),
    description: text(),
    procuringEntityEdrpou: varchar({ length: 32 }).notNull(),
    status: varchar({ length: 200 }).notNull(),
    statusGroup: prozorroTenderStatusGroup().notNull(),
    procurementMethod: varchar({ length: 200 }).notNull(),
    procurementMethodType: varchar({ length: 200 }).notNull(),
    numberOfBids: integer(),
    publishedAt: timestamp({ withTimezone: true, mode: 'date' }),
    sourceModifiedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    enquiryPeriodStartAt: timestamp({ withTimezone: true, mode: 'date' }),
    enquiryPeriodEndAt: timestamp({ withTimezone: true, mode: 'date' }),
    tenderPeriodStartAt: timestamp({ withTimezone: true, mode: 'date' }),
    tenderPeriodEndAt: timestamp({ withTimezone: true, mode: 'date' }),
    /** PostgreSQL numeric is returned as a string and preserves exact money. */
    valueAmount: numeric(),
    valueCurrency: varchar({ length: 16 }),
    valueAddedTaxIncluded: boolean(),
    externalUrl: text().notNull(),
    sourcePayloadSha256: varchar({ length: 64 }).notNull(),
    lastSeenImportRunId: uuid()
      .notNull()
      .references(() => prozorroTenderImportRuns.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    lastSeenAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    isCurrent: boolean().notNull(),
  },
  (table) => [
    uniqueIndex('prozorro_tenders_source_id_unique').on(table.sourceId),
    index('prozorro_tenders_public_modified_index').on(
      table.isCurrent,
      table.sourceModifiedAt,
      table.id,
    ),
    index('prozorro_tenders_public_status_index').on(
      table.isCurrent,
      table.statusGroup,
      table.status,
      table.id,
    ),
    index('prozorro_tenders_public_period_index').on(
      table.isCurrent,
      table.tenderPeriodStartAt,
      table.tenderPeriodEndAt,
      table.id,
    ),
    index('prozorro_tenders_edrpou_index').on(
      table.procuringEntityEdrpou,
      table.isCurrent,
      table.id,
    ),
    check(
      'prozorro_tenders_strings_check',
      sql`length(btrim(${table.sourceId})) between 1 and 200
        and ${table.sourceId} = btrim(${table.sourceId})
        and length(btrim(${table.tenderId})) between 1 and 200
        and ${table.tenderId} = btrim(${table.tenderId})
        and length(btrim(${table.title})) between 1 and 4000
        and ${table.title} = btrim(${table.title})
        and length(btrim(${table.procuringEntityEdrpou})) between 1 and 32
        and ${table.procuringEntityEdrpou} = btrim(${table.procuringEntityEdrpou})
        and length(btrim(${table.status})) between 1 and 200
        and ${table.status} = btrim(${table.status})
        and length(btrim(${table.procurementMethod})) between 1 and 200
        and ${table.procurementMethod} = btrim(${table.procurementMethod})
        and length(btrim(${table.procurementMethodType})) between 1 and 200
        and ${table.procurementMethodType} = btrim(${table.procurementMethodType})`,
    ),
    check(
      'prozorro_tenders_number_of_bids_check',
      sql`${table.numberOfBids} is null or ${table.numberOfBids} >= 0`,
    ),
    check(
      'prozorro_tenders_enquiry_period_check',
      sql`${table.enquiryPeriodStartAt} is null or ${table.enquiryPeriodEndAt} is null or ${table.enquiryPeriodEndAt} >= ${table.enquiryPeriodStartAt}`,
    ),
    check(
      'prozorro_tenders_tender_period_check',
      sql`${table.tenderPeriodStartAt} is null or ${table.tenderPeriodEndAt} is null or ${table.tenderPeriodEndAt} >= ${table.tenderPeriodStartAt}`,
    ),
    check(
      'prozorro_tenders_value_check',
      sql`(
        ${table.valueAmount} is null
        and ${table.valueCurrency} is null
        and ${table.valueAddedTaxIncluded} is null
      ) or (
        ${table.valueAmount} is not null
        and ${table.valueAmount} >= 0
        and ${table.valueCurrency} is not null
        and length(btrim(${table.valueCurrency})) between 1 and 16
        and ${table.valueCurrency} = btrim(${table.valueCurrency})
      )`,
    ),
    check(
      'prozorro_tenders_external_url_check',
      sql`length(${table.externalUrl}) between 1 and 4096
        and ${table.externalUrl} ~ '^https://'
        and ${table.externalUrl} !~ '^https://[^/@]+@'`,
    ),
    check(
      'prozorro_tenders_source_payload_sha256_check',
      sql`${table.sourcePayloadSha256} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)

export const prozorroTenderOwners = pgTable(
  'prozorro_tender_owners',
  {
    tenderId: uuid()
      .notNull()
      .references(() => prozorroTenders.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    kind: prozorroTenderOwnerKind().notNull(),
    /** Typed owner projection; Community Structure / Enterprises retain ownership. */
    ownerId: uuid().notNull(),
    edrpou: varchar({ length: 32 }).notNull(),
    title: varchar({ length: 500 }).notNull(),
    publicPath: varchar({ length: 2_048 }),
  },
  (table) => [
    primaryKey({
      name: 'prozorro_tender_owners_primary_key',
      columns: [table.tenderId, table.kind, table.ownerId],
    }),
    index('prozorro_tender_owners_owner_index').on(
      table.kind,
      table.ownerId,
      table.tenderId,
    ),
    index('prozorro_tender_owners_edrpou_index').on(
      table.edrpou,
      table.tenderId,
    ),
    check(
      'prozorro_tender_owners_strings_check',
      sql`length(btrim(${table.edrpou})) between 1 and 32
        and ${table.edrpou} = btrim(${table.edrpou})
        and length(btrim(${table.title})) between 1 and 500
        and ${table.title} = btrim(${table.title})`,
    ),
    check(
      'prozorro_tender_owners_public_path_check',
      sql`${table.publicPath} is null or (
        length(${table.publicPath}) between 1 and 2048
        and ${table.publicPath} ~ '^/[^/]'
      )`,
    ),
  ],
)
