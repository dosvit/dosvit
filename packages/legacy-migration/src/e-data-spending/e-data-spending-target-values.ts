import type { Client, QueryResultRow } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import { normalizeEDataSpendingSourceDecimal } from './e-data-spending-decimal'
import type {
  EDataSpendingLegacyContractor,
  EDataSpendingLegacyMigrationValue,
  EDataSpendingLegacyOwner,
} from './e-data-spending-model'

const timestamp = (value: Date | string): string => {
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'E_DATA_SPENDING_TARGET_TIMESTAMP_INVALID',
      'E-data Spending target contains an invalid timestamp',
    )
  }
  return parsed.toISOString()
}

const readSingle = async <Row extends QueryResultRow>(
  client: Client,
  text: string,
  values: readonly unknown[],
): Promise<Row | null> =>
  (await client.query<Row>({ text, values: [...values] })).rows[0] ?? null

type OwnerRow = {
  readonly kind: 'community-structure' | 'enterprise'
  readonly owner_id: string
  readonly edrpou: string
  readonly title: string
  readonly public_path: string | null
  readonly first_observed_at: Date | string
  readonly last_observed_at: Date | string
}

const ownerKey = (owner: EDataSpendingLegacyOwner): string =>
  `${owner.kind}:${owner.id}`

const ownersFromRows = (
  rows: readonly OwnerRow[],
): readonly EDataSpendingLegacyOwner[] =>
  rows
    .map((row) => ({
      kind: row.kind,
      id: row.owner_id,
      edrpou: row.edrpou,
      title: row.title,
      publicPath: row.public_path,
    }))
    .sort((left, right) => ownerKey(left).localeCompare(ownerKey(right)))

const readOwners = async (
  client: Client,
  kind: 'transaction' | 'contract',
  targetId: string,
): Promise<readonly OwnerRow[]> => {
  const table =
    kind === 'transaction'
      ? 'e_data_spending_transaction_owners'
      : 'e_data_spending_contract_owners'
  const column = kind === 'transaction' ? 'transaction_id' : 'contract_id'
  return (
    await client.query<OwnerRow>({
      text: `select kind, owner_id::text, edrpou, title, public_path,
                    first_observed_at, last_observed_at
             from ${table} where ${column} = $1
             order by kind, owner_id`,
      values: [targetId],
    })
  ).rows
}

const ownerRowsMatch = (
  rows: readonly OwnerRow[],
  owners: readonly EDataSpendingLegacyOwner[],
  firstObservedAt: string,
  lastObservedAt: string,
): boolean => {
  const actual = rows.map((row) => ({
    owner: {
      kind: row.kind,
      id: row.owner_id,
      edrpou: row.edrpou,
      title: row.title,
      publicPath: row.public_path,
    },
    firstObservedAt: timestamp(row.first_observed_at),
    lastObservedAt: timestamp(row.last_observed_at),
  }))
  const expected = owners.map((owner) => ({
    owner,
    firstObservedAt,
    lastObservedAt,
  }))
  return (
    checksumJson(actual as unknown as JsonValue) ===
    checksumJson(expected as unknown as JsonValue)
  )
}

export const readEDataSpendingTargetValue = async (
  client: Client,
  targetId: string,
  expected: EDataSpendingLegacyMigrationValue,
): Promise<EDataSpendingLegacyMigrationValue | null> => {
  if (expected.kind === 'settings') {
    const row = await readSingle<{
      about_json: JsonValue
      about_html: string
      revision: number
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select about_json, about_html, revision, created_at, updated_at
       from e_data_spending_settings where singleton = true`,
      [],
    )
    return row
      ? {
          kind: 'settings',
          aboutDocument: row.about_json,
          aboutHtml: row.about_html,
          revision: row.revision,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'import-run') {
    const row = await readSingle<{
      source_kind: 'transaction' | 'contract'
      idempotency_key: string
      scope_fingerprint: string
      started_at: Date | string
      finished_at: Date | string | null
      fetched: number
      accepted: number
      updated: number
      unchanged: number
      rejected: number
      adapter_contract_version: string
      trigger: string
      state: string
      failure_code: string | null
    }>(
      client,
      `select source_kind, idempotency_key, scope_fingerprint, started_at,
              finished_at, fetched, accepted, updated, unchanged, rejected,
              adapter_contract_version, trigger, state, failure_code
       from e_data_spending_import_runs where id = $1`,
      [targetId],
    )
    if (!row) return null
    if (
      row.trigger !== 'migration' ||
      row.state !== 'succeeded' ||
      row.finished_at === null ||
      row.updated !== 0 ||
      row.unchanged !== 0 ||
      row.rejected !== 0 ||
      row.failure_code !== null
    ) {
      throw new MigrationOperationalError(
        'E_DATA_SPENDING_TARGET_IMPORT_RUN_INVALID',
        'E-data Spending target migration run has an invalid lifecycle',
      )
    }
    return {
      kind: 'import-run',
      sourceKind: row.source_kind,
      idempotencyKey: row.idempotency_key,
      scopeFingerprint: row.scope_fingerprint,
      startedAt: timestamp(row.started_at),
      finishedAt: timestamp(row.finished_at),
      fetched: row.fetched,
      accepted: row.accepted,
      adapterContractVersion: row.adapter_contract_version,
    }
  }
  if (expected.kind === 'transaction') {
    const row = await readSingle<{
      source_id: string
      document_number: string | null
      document_date: string | null
      transaction_date: Date | string
      payment_type: string | null
      source_name: string | null
      amount: string
      currency: string
      payer_edrpou: string
      payer_name: string
      recipient_edrpou: string
      recipient_name: string
      payment_details: string
      additional_details: string | null
      external_url: string | null
      source_hash: string
      adapter_contract_version: string
      first_fetched_at: Date | string
      last_seen_at: Date | string
      last_import_run_id: string
      is_current: boolean
    }>(
      client,
      `select source_id, document_number, document_date::text,
              transaction_date, payment_type, source_name, amount::text,
              currency, payer_edrpou, payer_name, recipient_edrpou,
              recipient_name, payment_details, additional_details,
              external_url, source_hash, adapter_contract_version,
              first_fetched_at, last_seen_at, last_import_run_id::text,
              is_current
       from e_data_spending_transactions where id = $1`,
      [targetId],
    )
    if (!row) return null
    const ownerRows = await readOwners(client, 'transaction', targetId)
    return {
      kind: 'transaction',
      sourceId: row.source_id,
      documentNumber: row.document_number,
      documentDate: row.document_date,
      transactionDate: timestamp(row.transaction_date),
      paymentType: row.payment_type,
      sourceName: row.source_name,
      amount: normalizeEDataSpendingSourceDecimal(row.amount),
      currency: row.currency,
      payerEdrpou: row.payer_edrpou,
      payerName: row.payer_name,
      recipientEdrpou: row.recipient_edrpou,
      recipientName: row.recipient_name,
      paymentDetails: row.payment_details,
      additionalDetails: row.additional_details,
      owners: ownersFromRows(ownerRows),
      externalUrl: row.external_url,
      sourceHash: row.source_hash,
      adapterContractVersion: row.adapter_contract_version,
      firstFetchedAt: timestamp(row.first_fetched_at),
      lastSeenAt: timestamp(row.last_seen_at),
      lastImportRunId: row.last_import_run_id,
      isCurrent: row.is_current === true,
    }
  }
  const row = await readSingle<{
    source_id: string
    disposer_edrpou: string
    document_number: string
    document_date: string | null
    signed_date: string | null
    subject: string
    reason: string | null
    amount: string
    currency: string
    contractors: readonly EDataSpendingLegacyContractor[]
    external_url: string | null
    source_hash: string
    adapter_contract_version: string
    first_fetched_at: Date | string
    last_seen_at: Date | string
    last_import_run_id: string
    is_current: boolean
  }>(
    client,
    `select source_id, disposer_edrpou, document_number,
            document_date::text, signed_date::text, subject, reason,
            amount::text, currency, contractors, external_url, source_hash,
            adapter_contract_version, first_fetched_at, last_seen_at,
            last_import_run_id::text, is_current
     from e_data_spending_contracts where id = $1`,
    [targetId],
  )
  if (!row) return null
  const ownerRows = await readOwners(client, 'contract', targetId)
  return {
    kind: 'contract',
    sourceId: row.source_id,
    disposerEdrpou: row.disposer_edrpou,
    documentNumber: row.document_number,
    documentDate: row.document_date,
    signedDate: row.signed_date,
    subject: row.subject,
    reason: row.reason,
    amount: normalizeEDataSpendingSourceDecimal(row.amount),
    currency: row.currency,
    contractors: row.contractors as Extract<
      EDataSpendingLegacyMigrationValue,
      { kind: 'contract' }
    >['contractors'],
    owners: ownersFromRows(ownerRows),
    externalUrl: row.external_url,
    sourceHash: row.source_hash,
    adapterContractVersion: row.adapter_contract_version,
    firstFetchedAt: timestamp(row.first_fetched_at),
    lastSeenAt: timestamp(row.last_seen_at),
    lastImportRunId: row.last_import_run_id,
    isCurrent: row.is_current === true,
  }
}

const sameValue = (
  left: EDataSpendingLegacyMigrationValue,
  right: EDataSpendingLegacyMigrationValue,
): boolean =>
  checksumJson(left as unknown as JsonValue) ===
  checksumJson(right as unknown as JsonValue)

const replaceOwners = async (
  client: Client,
  kind: 'transaction' | 'contract',
  targetId: string,
  owners: readonly EDataSpendingLegacyOwner[],
  firstObservedAt: string,
  lastObservedAt: string,
): Promise<void> => {
  const table =
    kind === 'transaction'
      ? 'e_data_spending_transaction_owners'
      : 'e_data_spending_contract_owners'
  const column = kind === 'transaction' ? 'transaction_id' : 'contract_id'
  await client.query({
    text: `delete from ${table} where ${column} = $1`,
    values: [targetId],
  })
  for (const owner of owners) {
    await client.query({
      text: `insert into ${table}
               (${column}, kind, owner_id, edrpou, title, public_path,
                first_observed_at, last_observed_at)
             values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      values: [
        targetId,
        owner.kind,
        owner.id,
        owner.edrpou,
        owner.title,
        owner.publicPath,
        firstObservedAt,
        lastObservedAt,
      ],
    })
  }
}

export const writeEDataSpendingTargetRecord = async (
  client: Client,
  record: MigrationRecord<EDataSpendingLegacyMigrationValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const existing = await readEDataSpendingTargetValue(
    client,
    record.targetId,
    record.value,
  )
  let exactOwnerRows = true
  if (
    existing &&
    (record.value.kind === 'transaction' || record.value.kind === 'contract')
  ) {
    exactOwnerRows = ownerRowsMatch(
      await readOwners(client, record.value.kind, record.targetId),
      record.value.owners,
      record.value.firstFetchedAt,
      record.value.lastSeenAt,
    )
  }
  if (existing && sameValue(existing, record.value) && exactOwnerRows) {
    return 'unchanged'
  }
  if (record.value.kind === 'settings') {
    await client.query({
      text: `insert into e_data_spending_settings
               (singleton, about_json, about_html, revision,
                created_at, updated_at)
             values (true, $1::jsonb, $2, $3, $4, $5)
             on conflict (singleton) do update set
               about_json = excluded.about_json,
               about_html = excluded.about_html,
               revision = excluded.revision,
               created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [
        JSON.stringify(record.value.aboutDocument),
        record.value.aboutHtml,
        record.value.revision,
        record.value.createdAt,
        record.value.updatedAt,
      ],
    })
  } else if (record.value.kind === 'import-run') {
    await client.query({
      text: `insert into e_data_spending_import_runs
               (id, idempotency_key, source_kind, trigger, scope_fingerprint,
                state, started_at, finished_at, fetched, accepted, updated,
                unchanged, rejected, adapter_contract_version, failure_code)
             values ($1, $2, $3, 'migration', $4, 'succeeded', $5, $6,
                     $7, $8, 0, 0, 0, $9, null)
             on conflict (id) do update set
               idempotency_key = excluded.idempotency_key,
               source_kind = excluded.source_kind,
               trigger = excluded.trigger,
               scope_fingerprint = excluded.scope_fingerprint,
               state = excluded.state,
               started_at = excluded.started_at,
               finished_at = excluded.finished_at,
               fetched = excluded.fetched,
               accepted = excluded.accepted,
               updated = excluded.updated,
               unchanged = excluded.unchanged,
               rejected = excluded.rejected,
               adapter_contract_version = excluded.adapter_contract_version,
               failure_code = excluded.failure_code`,
      values: [
        record.targetId,
        record.value.idempotencyKey,
        record.value.sourceKind,
        record.value.scopeFingerprint,
        record.value.startedAt,
        record.value.finishedAt,
        record.value.fetched,
        record.value.accepted,
        record.value.adapterContractVersion,
      ],
    })
  } else if (record.value.kind === 'transaction') {
    await client.query({
      text: `insert into e_data_spending_transactions
               (id, source_id, document_number, document_date,
                transaction_date, payment_type, source_name, amount, currency,
                payer_edrpou, payer_name, recipient_edrpou, recipient_name,
                payment_details, additional_details, external_url, source_hash,
                adapter_contract_version, first_fetched_at, last_seen_at,
                last_import_run_id, is_current)
             values ($1, $2, $3, $4::date, $5, $6, $7, $8::numeric, $9,
                     $10, $11, $12, $13, $14, $15, null, $16, $17, $18,
                     $19, $20, true)
             on conflict (id) do update set
               source_id = excluded.source_id,
               document_number = excluded.document_number,
               document_date = excluded.document_date,
               transaction_date = excluded.transaction_date,
               payment_type = excluded.payment_type,
               source_name = excluded.source_name,
               amount = excluded.amount,
               currency = excluded.currency,
               payer_edrpou = excluded.payer_edrpou,
               payer_name = excluded.payer_name,
               recipient_edrpou = excluded.recipient_edrpou,
               recipient_name = excluded.recipient_name,
               payment_details = excluded.payment_details,
               additional_details = excluded.additional_details,
               external_url = excluded.external_url,
               source_hash = excluded.source_hash,
               adapter_contract_version = excluded.adapter_contract_version,
               first_fetched_at = excluded.first_fetched_at,
               last_seen_at = excluded.last_seen_at,
               last_import_run_id = excluded.last_import_run_id,
               is_current = excluded.is_current`,
      values: [
        record.targetId,
        record.value.sourceId,
        record.value.documentNumber,
        record.value.documentDate,
        record.value.transactionDate,
        record.value.paymentType,
        record.value.sourceName,
        record.value.amount,
        record.value.currency,
        record.value.payerEdrpou,
        record.value.payerName,
        record.value.recipientEdrpou,
        record.value.recipientName,
        record.value.paymentDetails,
        record.value.additionalDetails,
        record.value.sourceHash,
        record.value.adapterContractVersion,
        record.value.firstFetchedAt,
        record.value.lastSeenAt,
        record.value.lastImportRunId,
      ],
    })
    await replaceOwners(
      client,
      'transaction',
      record.targetId,
      record.value.owners,
      record.value.firstFetchedAt,
      record.value.lastSeenAt,
    )
  } else {
    await client.query({
      text: `insert into e_data_spending_contracts
               (id, source_id, disposer_edrpou, document_number,
                document_date, signed_date, subject, reason, amount, currency,
                contractors, external_url, source_hash,
                adapter_contract_version, first_fetched_at, last_seen_at,
                last_import_run_id, is_current)
             values ($1, $2, $3, $4, $5::date, $6::date, $7, $8,
                     $9::numeric, $10, $11::jsonb, null, $12, $13, $14, $15,
                     $16, true)
             on conflict (id) do update set
               source_id = excluded.source_id,
               disposer_edrpou = excluded.disposer_edrpou,
               document_number = excluded.document_number,
               document_date = excluded.document_date,
               signed_date = excluded.signed_date,
               subject = excluded.subject,
               reason = excluded.reason,
               amount = excluded.amount,
               currency = excluded.currency,
               contractors = excluded.contractors,
               external_url = excluded.external_url,
               source_hash = excluded.source_hash,
               adapter_contract_version = excluded.adapter_contract_version,
               first_fetched_at = excluded.first_fetched_at,
               last_seen_at = excluded.last_seen_at,
               last_import_run_id = excluded.last_import_run_id,
               is_current = excluded.is_current`,
      values: [
        record.targetId,
        record.value.sourceId,
        record.value.disposerEdrpou,
        record.value.documentNumber,
        record.value.documentDate,
        record.value.signedDate,
        record.value.subject,
        record.value.reason,
        record.value.amount,
        record.value.currency,
        JSON.stringify(record.value.contractors),
        record.value.sourceHash,
        record.value.adapterContractVersion,
        record.value.firstFetchedAt,
        record.value.lastSeenAt,
        record.value.lastImportRunId,
      ],
    })
    await replaceOwners(
      client,
      'contract',
      record.targetId,
      record.value.owners,
      record.value.firstFetchedAt,
      record.value.lastSeenAt,
    )
  }
  return existing ? 'updated' : 'inserted'
}
