import type {
  ProzorroTenderOwner,
  ProzorroTenderStatusGroup,
} from '@dosvit/contracts/prozorro-tenders'
import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type { ProzorroTendersMigrationValue } from './prozorro-tenders-model'

type SettingsValue = Extract<
  ProzorroTendersMigrationValue,
  { readonly kind: 'prozorro-tenders-settings' }
>
type ImportRunValue = Extract<
  ProzorroTendersMigrationValue,
  { readonly kind: 'prozorro-tenders-import-run' }
>
type TenderValue = Extract<
  ProzorroTendersMigrationValue,
  { readonly kind: 'prozorro-tender' }
>

export type ProzorroTendersSettingsTargetValue = Omit<
  SettingsValue,
  'kind' | 'legacySettingsId'
>
export type ProzorroTendersImportRunTargetValue = {
  readonly id: string
  readonly idempotencyKey: string
  readonly state: 'succeeded'
  readonly startedAt: string
  readonly finishedAt: string
  readonly discovered: number
  readonly fetched: number
  readonly created: number
  readonly updated: number
  readonly unchanged: number
  readonly rejected: number
  readonly retired: number
  readonly failureCode: string | null
}
export type ProzorroTenderTargetValue = Omit<
  TenderValue,
  'kind' | 'legacyTenderEntryId' | 'isCurrent'
> & { readonly isCurrent: boolean }

type SettingsRow = {
  readonly related_documents_tag_id: string | null
  readonly revision: number
  readonly created_at: Date | string
  readonly updated_at: Date | string
}
type ImportRunRow = {
  readonly id: string
  readonly idempotency_key: string
  readonly state: 'running' | 'succeeded' | 'failed'
  readonly started_at: Date | string
  readonly finished_at: Date | string | null
  readonly discovered: number
  readonly fetched: number
  readonly created: number
  readonly updated: number
  readonly unchanged: number
  readonly rejected: number
  readonly retired: number
  readonly failure_code: string | null
}
type TenderRow = {
  readonly source_id: string
  readonly tender_id: string
  readonly title: string
  readonly description: string | null
  readonly procuring_entity_edrpou: string
  readonly status: string
  readonly status_group: ProzorroTenderStatusGroup
  readonly procurement_method: string
  readonly procurement_method_type: string
  readonly number_of_bids: number | null
  readonly published_at: Date | string | null
  readonly source_modified_at: Date | string
  readonly enquiry_period_start_at: Date | string | null
  readonly enquiry_period_end_at: Date | string | null
  readonly tender_period_start_at: Date | string | null
  readonly tender_period_end_at: Date | string | null
  readonly value_amount: string | null
  readonly value_currency: string | null
  readonly value_added_tax_included: boolean | null
  readonly external_url: string
  readonly source_payload_sha256: string
  readonly last_seen_import_run_id: string
  readonly last_seen_at: Date | string
  readonly is_current: boolean
}
type OwnerRow = {
  readonly kind: ProzorroTenderOwner['kind']
  readonly owner_id: string
  readonly edrpou: string
  readonly title: string
  readonly public_path: string | null
}

const timestamp = (value: Date | string): string => {
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'PROZORRO_TENDERS_TARGET_TIMESTAMP_INVALID',
      'Prozorro Tenders target contains an invalid timestamp',
    )
  }
  return parsed.toISOString()
}

const nullableTimestamp = (value: Date | string | null): string | null =>
  value === null ? null : timestamp(value)

export const expectedProzorroTendersSettingsTargetValue = (
  value: SettingsValue,
): ProzorroTendersSettingsTargetValue => ({
  relatedDocumentsTagId: value.relatedDocumentsTagId,
  revision: value.revision,
  createdAt: value.createdAt,
  updatedAt: value.updatedAt,
})

export const expectedProzorroTendersImportRunTargetValue = (
  value: ImportRunValue,
): ProzorroTendersImportRunTargetValue => ({
  id: value.id,
  idempotencyKey: value.idempotencyKey,
  state: value.state,
  startedAt: value.startedAt,
  finishedAt: value.finishedAt,
  discovered: value.discovered,
  fetched: value.fetched,
  created: value.created,
  updated: value.updated,
  unchanged: value.unchanged,
  rejected: value.rejected,
  retired: value.retired,
  failureCode: value.failureCode,
})

export const expectedProzorroTenderTargetValue = (
  value: TenderValue,
): ProzorroTenderTargetValue => ({
  sourceId: value.sourceId,
  tenderId: value.tenderId,
  title: value.title,
  description: value.description,
  procuringEntityEdrpou: value.procuringEntityEdrpou,
  owners: value.owners,
  status: value.status,
  statusGroup: value.statusGroup,
  procurementMethod: value.procurementMethod,
  procurementMethodType: value.procurementMethodType,
  numberOfBids: value.numberOfBids,
  publishedAt: value.publishedAt,
  sourceModifiedAt: value.sourceModifiedAt,
  enquiryPeriod: value.enquiryPeriod,
  tenderPeriod: value.tenderPeriod,
  value: value.value,
  externalUrl: value.externalUrl,
  sourcePayloadSha256: value.sourcePayloadSha256,
  lastSeenImportRunId: value.lastSeenImportRunId,
  lastSeenAt: value.lastSeenAt,
  isCurrent: value.isCurrent,
})

export const readProzorroTendersSettingsTargetValue = async (
  client: Client,
): Promise<ProzorroTendersSettingsTargetValue | null> => {
  const rows = (
    await client.query<SettingsRow>(
      `select related_documents_tag_id::text, revision, created_at, updated_at
       from prozorro_tender_settings where singleton = true`,
    )
  ).rows
  if (rows.length > 1) {
    throw new MigrationOperationalError(
      'PROZORRO_TENDERS_TARGET_SETTINGS_CARDINALITY_INVALID',
      'Prozorro Tenders target contains multiple singleton Settings rows',
    )
  }
  const row = rows[0]
  return row
    ? {
        relatedDocumentsTagId: row.related_documents_tag_id,
        revision: row.revision,
        createdAt: timestamp(row.created_at),
        updatedAt: timestamp(row.updated_at),
      }
    : null
}

export const readProzorroTendersImportRunTargetValue = async (
  client: Client,
  id: string,
): Promise<ProzorroTendersImportRunTargetValue | null> => {
  const row = (
    await client.query<ImportRunRow>({
      text: `select id::text, idempotency_key, state, started_at, finished_at,
                    discovered, fetched, created, updated, unchanged,
                    rejected, retired, failure_code
             from prozorro_tender_import_runs where id = $1`,
      values: [id],
    })
  ).rows[0]
  if (!row) return null
  if (row.state !== 'succeeded' || row.finished_at === null) {
    throw new MigrationOperationalError(
      'PROZORRO_TENDERS_TARGET_IMPORT_RUN_INVALID',
      'Legacy Prozorro Tenders snapshot run is not durably succeeded',
    )
  }
  return {
    id: row.id,
    idempotencyKey: row.idempotency_key,
    state: row.state,
    startedAt: timestamp(row.started_at),
    finishedAt: timestamp(row.finished_at),
    discovered: row.discovered,
    fetched: row.fetched,
    created: row.created,
    updated: row.updated,
    unchanged: row.unchanged,
    rejected: row.rejected,
    retired: row.retired,
    failureCode: row.failure_code,
  }
}

export const readProzorroTenderTargetValue = async (
  client: Client,
  id: string,
): Promise<ProzorroTenderTargetValue | null> => {
  const row = (
    await client.query<TenderRow>({
      text: `select source_id, tender_id, title, description,
                    procuring_entity_edrpou, status, status_group,
                    procurement_method, procurement_method_type,
                    number_of_bids, published_at, source_modified_at,
                    enquiry_period_start_at, enquiry_period_end_at,
                    tender_period_start_at, tender_period_end_at,
                    value_amount::text, value_currency,
                    value_added_tax_included, external_url,
                    source_payload_sha256, last_seen_import_run_id::text,
                    last_seen_at, is_current
             from prozorro_tenders where id = $1`,
      values: [id],
    })
  ).rows[0]
  if (!row) return null
  const owners = (
    await client.query<OwnerRow>({
      text: `select kind, owner_id::text, edrpou, title, public_path
             from prozorro_tender_owners where tender_id = $1
             order by kind, owner_id`,
      values: [id],
    })
  ).rows.map(
    (owner): ProzorroTenderOwner => ({
      kind: owner.kind,
      id: owner.owner_id,
      edrpou: owner.edrpou,
      title: owner.title,
      publicPath: owner.public_path,
    }),
  )
  const hasValue = row.value_amount !== null || row.value_currency !== null
  if (hasValue && (row.value_amount === null || row.value_currency === null)) {
    throw new MigrationOperationalError(
      'PROZORRO_TENDERS_TARGET_MONEY_INVALID',
      'Prozorro Tenders target contains a partial amount/currency group',
    )
  }
  return {
    sourceId: row.source_id,
    tenderId: row.tender_id,
    title: row.title,
    description: row.description,
    procuringEntityEdrpou: row.procuring_entity_edrpou,
    owners,
    status: row.status,
    statusGroup: row.status_group,
    procurementMethod: row.procurement_method,
    procurementMethodType: row.procurement_method_type,
    numberOfBids: row.number_of_bids,
    publishedAt: nullableTimestamp(row.published_at),
    sourceModifiedAt: timestamp(row.source_modified_at),
    enquiryPeriod: {
      startAt: nullableTimestamp(row.enquiry_period_start_at),
      endAt: nullableTimestamp(row.enquiry_period_end_at),
    },
    tenderPeriod: {
      startAt: nullableTimestamp(row.tender_period_start_at),
      endAt: nullableTimestamp(row.tender_period_end_at),
    },
    value:
      row.value_amount === null || row.value_currency === null
        ? null
        : {
            amount: row.value_amount,
            currency: row.value_currency,
            valueAddedTaxIncluded: row.value_added_tax_included,
          },
    externalUrl: row.external_url,
    sourcePayloadSha256: row.source_payload_sha256,
    lastSeenImportRunId: row.last_seen_import_run_id,
    lastSeenAt: timestamp(row.last_seen_at),
    isCurrent: row.is_current,
  }
}

const matches = (left: unknown, right: unknown): boolean =>
  checksumJson(left as JsonValue) === checksumJson(right as JsonValue)

const writeSettings = async (
  client: Client,
  value: SettingsValue,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const current = await readProzorroTendersSettingsTargetValue(client)
  const expected = expectedProzorroTendersSettingsTargetValue(value)
  if (current && matches(current, expected)) return 'unchanged'
  await client.query({
    text: `insert into prozorro_tender_settings
             (singleton, related_documents_tag_id, revision,
              created_at, updated_at)
           values (true, $1, $2, $3::timestamptz, $4::timestamptz)
           on conflict (singleton) do update set
             related_documents_tag_id = excluded.related_documents_tag_id,
             revision = excluded.revision,
             created_at = excluded.created_at,
             updated_at = excluded.updated_at`,
    values: [
      value.relatedDocumentsTagId,
      value.revision,
      value.createdAt,
      value.updatedAt,
    ],
  })
  return current ? 'updated' : 'inserted'
}

const writeImportRun = async (
  client: Client,
  value: ImportRunValue,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const current = await readProzorroTendersImportRunTargetValue(
    client,
    value.id,
  )
  const expected = expectedProzorroTendersImportRunTargetValue(value)
  if (current && matches(current, expected)) return 'unchanged'
  await client.query({
    text: `insert into prozorro_tender_import_runs
             (id, idempotency_key, state, started_at, finished_at,
              discovered, fetched, created, updated, unchanged, rejected,
              retired, failure_code)
           values ($1, $2, $3, $4::timestamptz, $5::timestamptz,
                   $6, $7, $8, $9, $10, $11, $12, $13)
           on conflict (id) do update set
             idempotency_key = excluded.idempotency_key,
             state = excluded.state,
             started_at = excluded.started_at,
             finished_at = excluded.finished_at,
             discovered = excluded.discovered,
             fetched = excluded.fetched,
             created = excluded.created,
             updated = excluded.updated,
             unchanged = excluded.unchanged,
             rejected = excluded.rejected,
             retired = excluded.retired,
             failure_code = excluded.failure_code`,
    values: [
      value.id,
      value.idempotencyKey,
      value.state,
      value.startedAt,
      value.finishedAt,
      value.discovered,
      value.fetched,
      value.created,
      value.updated,
      value.unchanged,
      value.rejected,
      value.retired,
      value.failureCode,
    ],
  })
  return current ? 'updated' : 'inserted'
}

const writeTender = async (
  client: Client,
  targetId: string,
  value: TenderValue,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const current = await readProzorroTenderTargetValue(client, targetId)
  const expected = expectedProzorroTenderTargetValue(value)
  if (current && matches(current, expected)) return 'unchanged'
  await client.query({
    text: `insert into prozorro_tenders
             (id, source_id, tender_id, title, description,
              procuring_entity_edrpou, status, status_group,
              procurement_method, procurement_method_type, number_of_bids,
              published_at, source_modified_at, enquiry_period_start_at,
              enquiry_period_end_at, tender_period_start_at,
              tender_period_end_at, value_amount, value_currency,
              value_added_tax_included, external_url,
              source_payload_sha256, last_seen_import_run_id, last_seen_at,
              is_current)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
                   $12::timestamptz, $13::timestamptz, $14::timestamptz,
                   $15::timestamptz, $16::timestamptz, $17::timestamptz,
                   $18::numeric, $19, $20, $21, $22, $23, $24::timestamptz,
                   $25)
           on conflict (id) do update set
             source_id = excluded.source_id,
             tender_id = excluded.tender_id,
             title = excluded.title,
             description = excluded.description,
             procuring_entity_edrpou = excluded.procuring_entity_edrpou,
             status = excluded.status,
             status_group = excluded.status_group,
             procurement_method = excluded.procurement_method,
             procurement_method_type = excluded.procurement_method_type,
             number_of_bids = excluded.number_of_bids,
             published_at = excluded.published_at,
             source_modified_at = excluded.source_modified_at,
             enquiry_period_start_at = excluded.enquiry_period_start_at,
             enquiry_period_end_at = excluded.enquiry_period_end_at,
             tender_period_start_at = excluded.tender_period_start_at,
             tender_period_end_at = excluded.tender_period_end_at,
             value_amount = excluded.value_amount,
             value_currency = excluded.value_currency,
             value_added_tax_included = excluded.value_added_tax_included,
             external_url = excluded.external_url,
             source_payload_sha256 = excluded.source_payload_sha256,
             last_seen_import_run_id = excluded.last_seen_import_run_id,
             last_seen_at = excluded.last_seen_at,
             is_current = excluded.is_current`,
    values: [
      targetId,
      value.sourceId,
      value.tenderId,
      value.title,
      value.description,
      value.procuringEntityEdrpou,
      value.status,
      value.statusGroup,
      value.procurementMethod,
      value.procurementMethodType,
      value.numberOfBids,
      value.publishedAt,
      value.sourceModifiedAt,
      value.enquiryPeriod.startAt,
      value.enquiryPeriod.endAt,
      value.tenderPeriod.startAt,
      value.tenderPeriod.endAt,
      value.value?.amount ?? null,
      value.value?.currency ?? null,
      value.value?.valueAddedTaxIncluded ?? null,
      value.externalUrl,
      value.sourcePayloadSha256,
      value.lastSeenImportRunId,
      value.lastSeenAt,
      value.isCurrent,
    ],
  })
  await client.query({
    text: 'delete from prozorro_tender_owners where tender_id = $1',
    values: [targetId],
  })
  for (const owner of value.owners) {
    await client.query({
      text: `insert into prozorro_tender_owners
               (tender_id, kind, owner_id, edrpou, title, public_path)
             values ($1, $2, $3, $4, $5, $6)`,
      values: [
        targetId,
        owner.kind,
        owner.id,
        owner.edrpou,
        owner.title,
        owner.publicPath,
      ],
    })
  }
  return current ? 'updated' : 'inserted'
}

export const writeProzorroTendersTargetRecord = async (
  client: Client,
  record: MigrationRecord<ProzorroTendersMigrationValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  if (record.value.kind === 'prozorro-tenders-settings') {
    return writeSettings(client, record.value)
  }
  if (record.value.kind === 'prozorro-tenders-import-run') {
    return writeImportRun(client, record.value)
  }
  return writeTender(client, record.targetId, record.value)
}
