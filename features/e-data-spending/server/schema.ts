import type {
  EDataSpendingContractor,
  EDataSpendingImportRun,
  EDataSpendingOwner,
  EDataSpendingSourceKind,
} from '@dosvit/contracts/e-data-spending'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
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

import type { EDataSpendingImportRejectionCode } from './model'

export const eDataSpendingSourceKind = pgEnum('e_data_spending_source_kind', [
  'transaction',
  'contract',
] as const satisfies readonly [
  EDataSpendingSourceKind,
  EDataSpendingSourceKind,
])

export const eDataSpendingOwnerKind = pgEnum('e_data_spending_owner_kind', [
  'community-structure',
  'enterprise',
] as const satisfies readonly [
  EDataSpendingOwner['kind'],
  EDataSpendingOwner['kind'],
])

export const eDataSpendingImportRunState = pgEnum(
  'e_data_spending_import_run_state',
  ['running', 'succeeded', 'failed'] as const satisfies readonly [
    EDataSpendingImportRun['state'],
    EDataSpendingImportRun['state'],
    EDataSpendingImportRun['state'],
  ],
)

export const eDataSpendingImportTrigger = pgEnum(
  'e_data_spending_import_trigger',
  ['fixture', 'scheduled', 'manual', 'migration'] as const,
)

export const eDataSpendingRejectionReason = pgEnum(
  'e_data_spending_rejection_reason',
  [
    'invalid-source-record',
    'amount-minor-units-mismatch',
    'unsupported-currency-scale',
    'owner-mismatch',
  ] as const satisfies readonly [
    EDataSpendingImportRejectionCode,
    EDataSpendingImportRejectionCode,
    EDataSpendingImportRejectionCode,
    EDataSpendingImportRejectionCode,
  ],
)

export const eDataSpendingSettings = pgTable(
  'e_data_spending_settings',
  {
    singleton: boolean().primaryKey().default(true),
    about: jsonb('about_json').$type<TiptapDocument>().notNull(),
    aboutHtml: text('about_html').notNull(),
    revision: integer().notNull(),
    createdAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    check(
      'e_data_spending_settings_singleton_check',
      sql`${table.singleton} = true`,
    ),
    check(
      'e_data_spending_settings_revision_check',
      sql`${table.revision} >= 0`,
    ),
    check(
      'e_data_spending_settings_timestamp_check',
      sql`${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
)

export const eDataSpendingImportRuns = pgTable(
  'e_data_spending_import_runs',
  {
    id: uuid().primaryKey(),
    idempotencyKey: varchar({ length: 300 }).notNull(),
    sourceKind: eDataSpendingSourceKind().notNull(),
    trigger: eDataSpendingImportTrigger().notNull(),
    scopeFingerprint: varchar({ length: 64 }).notNull(),
    state: eDataSpendingImportRunState().notNull(),
    startedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    finishedAt: timestamp({ withTimezone: true, mode: 'date' }),
    fetched: integer().notNull(),
    accepted: integer().notNull(),
    updated: integer().notNull(),
    unchanged: integer().notNull(),
    rejected: integer().notNull(),
    adapterContractVersion: varchar({ length: 100 }).notNull(),
    failureCode: varchar({ length: 100 }),
  },
  (table) => [
    uniqueIndex('e_data_spending_import_runs_idempotency_key_unique').on(
      table.idempotencyKey,
    ),
    uniqueIndex('e_data_spending_import_runs_single_running_source_unique')
      .on(table.sourceKind)
      .where(sql`${table.state} = 'running'`),
    index('e_data_spending_import_runs_source_started_index').on(
      table.sourceKind,
      table.startedAt,
      table.id,
    ),
    check(
      'e_data_spending_import_runs_strings_check',
      sql`length(btrim(${table.idempotencyKey})) between 1 and 300
        and ${table.idempotencyKey} = btrim(${table.idempotencyKey})
        and ${table.scopeFingerprint} ~ '^[a-f0-9]{64}$'
        and length(btrim(${table.adapterContractVersion})) between 1 and 100
        and ${table.adapterContractVersion} = btrim(${table.adapterContractVersion})`,
    ),
    check(
      'e_data_spending_import_runs_counters_check',
      sql`${table.fetched} >= 0 and ${table.accepted} >= 0 and ${table.updated} >= 0
        and ${table.unchanged} >= 0 and ${table.rejected} >= 0`,
    ),
    check(
      'e_data_spending_import_runs_state_check',
      sql`(
        ${table.state} = 'running' and ${table.finishedAt} is null and ${table.failureCode} is null
      ) or (
        ${table.state} = 'succeeded' and ${table.finishedAt} is not null
        and ${table.finishedAt} >= ${table.startedAt} and ${table.failureCode} is null
      ) or (
        ${table.state} = 'failed' and ${table.finishedAt} is not null
        and ${table.finishedAt} >= ${table.startedAt}
        and length(btrim(${table.failureCode})) between 1 and 100
      )`,
    ),
  ],
)

export const eDataSpendingImportCheckpoints = pgTable(
  'e_data_spending_import_checkpoints',
  {
    sourceKind: eDataSpendingSourceKind().notNull(),
    ownerEdrpou: varchar({ length: 32 }).notNull(),
    adapterContractVersion: varchar({ length: 100 }).notNull(),
    scopeFingerprint: varchar({ length: 64 }).notNull(),
    continuationToken: varchar({ length: 1_000 }),
    lastImportRunId: uuid()
      .notNull()
      .references(() => eDataSpendingImportRuns.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    updatedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    primaryKey({
      name: 'e_data_spending_import_checkpoints_primary_key',
      columns: [
        table.sourceKind,
        table.ownerEdrpou,
        table.adapterContractVersion,
      ],
    }),
    check(
      'e_data_spending_import_checkpoints_strings_check',
      sql`length(btrim(${table.ownerEdrpou})) between 1 and 32
        and ${table.ownerEdrpou} = btrim(${table.ownerEdrpou})
        and length(btrim(${table.adapterContractVersion})) between 1 and 100
        and ${table.adapterContractVersion} = btrim(${table.adapterContractVersion})
        and ${table.scopeFingerprint} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)

export const eDataSpendingTransactions = pgTable(
  'e_data_spending_transactions',
  {
    id: uuid().primaryKey(),
    sourceId: varchar({ length: 300 }).notNull(),
    documentNumber: varchar({ length: 500 }),
    documentDate: date({ mode: 'string' }),
    transactionDate: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    paymentType: varchar({ length: 200 }),
    sourceName: varchar({ length: 500 }),
    amount: numeric().notNull(),
    currency: varchar({ length: 16 }).notNull(),
    payerEdrpou: varchar({ length: 32 }).notNull(),
    payerName: varchar({ length: 1_000 }).notNull(),
    recipientEdrpou: varchar({ length: 32 }).notNull(),
    recipientName: varchar({ length: 1_000 }).notNull(),
    paymentDetails: text().notNull(),
    additionalDetails: text(),
    externalUrl: text(),
    sourceHash: varchar({ length: 64 }).notNull(),
    adapterContractVersion: varchar({ length: 100 }).notNull(),
    firstFetchedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    lastSeenAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    lastImportRunId: uuid()
      .notNull()
      .references(() => eDataSpendingImportRuns.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    isCurrent: boolean().notNull(),
  },
  (table) => [
    uniqueIndex('e_data_spending_transactions_source_id_unique').on(
      table.sourceId,
    ),
    index('e_data_spending_transactions_public_date_index').on(
      table.isCurrent,
      table.transactionDate,
      table.id,
    ),
    index('e_data_spending_transactions_currency_amount_index').on(
      table.isCurrent,
      table.currency,
      table.amount,
    ),
    index('e_data_spending_transactions_recipient_index').on(
      table.recipientEdrpou,
      table.isCurrent,
    ),
    check(
      'e_data_spending_transactions_money_check',
      sql`${table.amount} >= 0 and length(btrim(${table.currency})) between 1 and 16`,
    ),
    check(
      'e_data_spending_transactions_source_check',
      sql`length(btrim(${table.sourceId})) between 1 and 300
        and ${table.sourceId} = btrim(${table.sourceId})
        and ${table.sourceHash} ~ '^[a-f0-9]{64}$'
        and length(btrim(${table.adapterContractVersion})) between 1 and 100
        and ${table.lastSeenAt} >= ${table.firstFetchedAt}`,
    ),
    check(
      'e_data_spending_transactions_external_url_check',
      sql`${table.externalUrl} is null or (
        length(${table.externalUrl}) between 1 and 4096
        and ${table.externalUrl} ~ '^https://'
        and ${table.externalUrl} !~ '^https://[^/@]+@'
      )`,
    ),
  ],
)

export const eDataSpendingContracts = pgTable(
  'e_data_spending_contracts',
  {
    id: uuid().primaryKey(),
    sourceId: varchar({ length: 300 }).notNull(),
    disposerEdrpou: varchar({ length: 32 }).notNull(),
    documentNumber: varchar({ length: 500 }).notNull(),
    documentDate: date({ mode: 'string' }),
    signedDate: date({ mode: 'string' }),
    subject: text().notNull(),
    reason: text(),
    amount: numeric().notNull(),
    currency: varchar({ length: 16 }).notNull(),
    contractors: jsonb().$type<readonly EDataSpendingContractor[]>().notNull(),
    externalUrl: text(),
    sourceHash: varchar({ length: 64 }).notNull(),
    adapterContractVersion: varchar({ length: 100 }).notNull(),
    firstFetchedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    lastSeenAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
    lastImportRunId: uuid()
      .notNull()
      .references(() => eDataSpendingImportRuns.id, {
        onDelete: 'restrict',
        onUpdate: 'restrict',
      }),
    isCurrent: boolean().notNull(),
  },
  (table) => [
    uniqueIndex('e_data_spending_contracts_source_id_unique').on(
      table.sourceId,
    ),
    index('e_data_spending_contracts_public_date_index').on(
      table.isCurrent,
      table.signedDate,
      table.id,
    ),
    index('e_data_spending_contracts_currency_amount_index').on(
      table.isCurrent,
      table.currency,
      table.amount,
    ),
    index('e_data_spending_contracts_disposer_index').on(
      table.disposerEdrpou,
      table.isCurrent,
    ),
    check(
      'e_data_spending_contracts_money_check',
      sql`${table.amount} >= 0 and length(btrim(${table.currency})) between 1 and 16`,
    ),
    check(
      'e_data_spending_contracts_source_check',
      sql`length(btrim(${table.sourceId})) between 1 and 300
        and ${table.sourceId} = btrim(${table.sourceId})
        and ${table.sourceHash} ~ '^[a-f0-9]{64}$'
        and length(btrim(${table.adapterContractVersion})) between 1 and 100
        and ${table.lastSeenAt} >= ${table.firstFetchedAt}`,
    ),
    check(
      'e_data_spending_contracts_external_url_check',
      sql`${table.externalUrl} is null or (
        length(${table.externalUrl}) between 1 and 4096
        and ${table.externalUrl} ~ '^https://'
        and ${table.externalUrl} !~ '^https://[^/@]+@'
      )`,
    ),
  ],
)

const ownerColumns = () => ({
  kind: eDataSpendingOwnerKind().notNull(),
  ownerId: uuid().notNull(),
  edrpou: varchar({ length: 32 }).notNull(),
  title: varchar({ length: 500 }).notNull(),
  publicPath: varchar({ length: 2_048 }),
  firstObservedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  lastObservedAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
})

export const eDataSpendingTransactionOwners = pgTable(
  'e_data_spending_transaction_owners',
  {
    transactionId: uuid()
      .notNull()
      .references(() => eDataSpendingTransactions.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    ...ownerColumns(),
  },
  (table) => [
    primaryKey({
      name: 'e_data_spending_transaction_owners_primary_key',
      columns: [table.transactionId, table.kind, table.ownerId],
    }),
    index('e_data_spending_transaction_owners_owner_index').on(
      table.kind,
      table.ownerId,
      table.transactionId,
    ),
    check(
      'e_data_spending_transaction_owners_timestamp_check',
      sql`${table.lastObservedAt} >= ${table.firstObservedAt}`,
    ),
  ],
)

export const eDataSpendingContractOwners = pgTable(
  'e_data_spending_contract_owners',
  {
    contractId: uuid()
      .notNull()
      .references(() => eDataSpendingContracts.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    ...ownerColumns(),
  },
  (table) => [
    primaryKey({
      name: 'e_data_spending_contract_owners_primary_key',
      columns: [table.contractId, table.kind, table.ownerId],
    }),
    index('e_data_spending_contract_owners_owner_index').on(
      table.kind,
      table.ownerId,
      table.contractId,
    ),
    check(
      'e_data_spending_contract_owners_timestamp_check',
      sql`${table.lastObservedAt} >= ${table.firstObservedAt}`,
    ),
  ],
)

export const eDataSpendingImportRejections = pgTable(
  'e_data_spending_import_rejections',
  {
    id: uuid().primaryKey(),
    importRunId: uuid()
      .notNull()
      .references(() => eDataSpendingImportRuns.id, {
        onDelete: 'cascade',
        onUpdate: 'restrict',
      }),
    sourceKind: eDataSpendingSourceKind().notNull(),
    sourceIdHash: varchar({ length: 64 }).notNull(),
    reasonCode: eDataSpendingRejectionReason().notNull(),
    occurredAt: timestamp({ withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('e_data_spending_import_rejections_identity_unique').on(
      table.importRunId,
      table.sourceKind,
      table.sourceIdHash,
      table.reasonCode,
    ),
    check(
      'e_data_spending_import_rejections_hash_check',
      sql`${table.sourceIdHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
)
