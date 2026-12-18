import type { Client, QueryResultRow } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type { OpenBudgetMigrationValue } from './open-budget-model'

const timestamp = (value: Date | string): string => {
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'OPEN_BUDGET_TARGET_TIMESTAMP_INVALID',
      'Open Budget target contains an invalid timestamp',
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

export const readOpenBudgetTargetValue = async (
  client: Client,
  targetId: string,
  expected: OpenBudgetMigrationValue,
): Promise<OpenBudgetMigrationValue | null> => {
  if (expected.kind === 'settings') {
    const row = await readSingle<{
      mode: 'local' | 'official'
      official_budget_id: string | null
      title_text: string | null
      related_documents_tag_id: string | null
      responsible_unit_id: string | null
      show_participation_budget: boolean
      revision: number
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select mode, official_budget_id, title_text,
              related_documents_tag_id::text, responsible_unit_id::text,
              show_participation_budget, revision, created_at, updated_at
       from open_budget_settings where singleton = true`,
      [],
    )
    return row
      ? {
          kind: 'settings',
          mode: row.mode,
          officialBudgetId: row.official_budget_id,
          titleText: row.title_text,
          relatedDocumentsTagId: row.related_documents_tag_id,
          responsibleUnitId: row.responsible_unit_id,
          showParticipationBudget: row.show_participation_budget,
          revision: row.revision,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'classifier') {
    const row = await readSingle<{
      type: 'income' | 'expenditure'
      code: string | null
      name: string
      alias: string | null
      is_default: boolean
      is_total: boolean
      is_profitable: boolean
      sort_order: number
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select type, code, name, alias, is_default, is_total, is_profitable,
              sort_order, created_at, updated_at
       from open_budget_classifiers where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'classifier',
          type: row.type,
          code: row.code,
          name: row.name,
          alias: row.alias,
          isDefault: row.is_default,
          isTotal: row.is_total,
          isProfitable: row.is_profitable,
          sortOrder: row.sort_order,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'entry') {
    const row = await readSingle<{
      classifier_id: string
      code: string | null
      name: string
      group_code: string | null
      group_name: string | null
      is_transfer: boolean
      sort_order: number
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select classifier_id::text, code, name, group_code, group_name,
              is_transfer, sort_order, created_at, updated_at
       from open_budget_entries where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'entry',
          classifierId: row.classifier_id,
          code: row.code,
          name: row.name,
          groupCode: row.group_code,
          groupName: row.group_name,
          isTransfer: row.is_transfer,
          sortOrder: row.sort_order,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'period') {
    const row = await readSingle<{
      year: number
      quarter: number
      revision: number
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select year, quarter, revision, created_at, updated_at
       from open_budget_periods where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'period',
          year: row.year,
          quarter: row.quarter,
          revision: row.revision,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'value') {
    const row = await readSingle<{
      period_id: string
      entry_id: string
      classifier_type: 'income' | 'expenditure'
      year: number
      quarter: number
      plan: string
      fact: string
    }>(
      client,
      `select value.period_id::text, value.entry_id::text,
              classifier.type as classifier_type, period.year, period.quarter,
              value.plan::text, value.fact::text
       from open_budget_values value
       join open_budget_periods period on period.id = value.period_id
       join open_budget_entries entry on entry.id = value.entry_id
       join open_budget_classifiers classifier on classifier.id = entry.classifier_id
       where value.period_id = $1 and value.entry_id = $2`,
      [expected.periodId, expected.entryId],
    )
    return row
      ? {
          kind: 'value',
          periodId: row.period_id,
          entryId: row.entry_id,
          classifierType: row.classifier_type,
          year: row.year,
          quarter: row.quarter,
          plan: row.plan,
          fact: row.fact,
        }
      : null
  }
  const row = await readSingle<{
    municipality_id: string
    owner_feature: string
    object_key: string
    original_name: string
    media_type: string
    size_bytes: string
    sha256: string
    state: string
    created_at: Date | string
    ready_at: Date | string | null
    attachment_sort: number
  }>(
    client,
    `select object.municipality_id::text, object.owner_feature,
            object.object_key, object.original_name, object.media_type,
            object.size_bytes::text, object.sha256, object.state,
            object.created_at, object.ready_at,
            attachment.sort as attachment_sort
     from stored_objects object
     join open_budget_attachments attachment
       on attachment.stored_object_id = object.id
     where object.id = $1`,
    [targetId],
  )
  if (!row) {
    return null
  }
  const sizeBytes = Number(row.size_bytes)
  if (
    row.owner_feature !== 'open-budget' ||
    row.state !== 'ready' ||
    row.ready_at === null ||
    !Number.isSafeInteger(sizeBytes) ||
    sizeBytes < 0
  ) {
    throw new MigrationOperationalError(
      'OPEN_BUDGET_TARGET_OBJECT_METADATA_INVALID',
      'Open Budget target object has invalid owner, lifecycle, or size metadata',
    )
  }
  return {
    kind: 'stored-object',
    municipalityId: row.municipality_id,
    ownerFeature: 'open-budget',
    objectKey: row.object_key,
    originalName: row.original_name,
    mediaType: row.media_type,
    sizeBytes,
    sha256: row.sha256,
    state: 'ready',
    sort: row.attachment_sort,
    createdAt: timestamp(row.created_at),
    readyAt: timestamp(row.ready_at),
  }
}

const sameValue = (
  left: OpenBudgetMigrationValue,
  right: OpenBudgetMigrationValue,
): boolean =>
  checksumJson(left as unknown as JsonValue) ===
  checksumJson(right as unknown as JsonValue)

export const writeOpenBudgetTargetRecord = async (
  client: Client,
  record: MigrationRecord<OpenBudgetMigrationValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const existing = await readOpenBudgetTargetValue(
    client,
    record.targetId,
    record.value,
  )
  if (existing && sameValue(existing, record.value)) {
    return 'unchanged'
  }
  if (record.value.kind === 'settings') {
    await client.query({
      text: `insert into open_budget_settings
               (singleton, mode, official_budget_id, title_text,
                related_documents_tag_id, responsible_unit_id,
                show_participation_budget, revision, created_at, updated_at)
             values (true, $1, $2, $3, $4, $5, $6, $7, $8, $9)
             on conflict (singleton) do update set
               mode = excluded.mode,
               official_budget_id = excluded.official_budget_id,
               title_text = excluded.title_text,
               related_documents_tag_id = excluded.related_documents_tag_id,
               responsible_unit_id = excluded.responsible_unit_id,
               show_participation_budget = excluded.show_participation_budget,
               revision = excluded.revision,
               updated_at = excluded.updated_at`,
      values: [
        record.value.mode,
        record.value.officialBudgetId,
        record.value.titleText,
        record.value.relatedDocumentsTagId,
        record.value.responsibleUnitId,
        record.value.showParticipationBudget,
        record.value.revision,
        record.value.createdAt,
        record.value.updatedAt,
      ],
    })
  } else if (record.value.kind === 'classifier') {
    await client.query({
      text: `insert into open_budget_classifiers
               (id, type, code, name, alias, is_default, is_total,
                is_profitable, sort_order, created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
             on conflict (id) do update set
               type = excluded.type, code = excluded.code,
               name = excluded.name, alias = excluded.alias,
               is_default = excluded.is_default, is_total = excluded.is_total,
               is_profitable = excluded.is_profitable,
               sort_order = excluded.sort_order,
               updated_at = excluded.updated_at`,
      values: [
        record.targetId,
        record.value.type,
        record.value.code,
        record.value.name,
        record.value.alias,
        record.value.isDefault,
        record.value.isTotal,
        record.value.isProfitable,
        record.value.sortOrder,
        record.value.createdAt,
        record.value.updatedAt,
      ],
    })
  } else if (record.value.kind === 'entry') {
    await client.query({
      text: `insert into open_budget_entries
               (id, classifier_id, code, name, group_code, group_name,
                is_transfer, sort_order, created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
             on conflict (id) do update set
               classifier_id = excluded.classifier_id,
               code = excluded.code, name = excluded.name,
               group_code = excluded.group_code,
               group_name = excluded.group_name,
               is_transfer = excluded.is_transfer,
               sort_order = excluded.sort_order,
               updated_at = excluded.updated_at`,
      values: [
        record.targetId,
        record.value.classifierId,
        record.value.code,
        record.value.name,
        record.value.groupCode,
        record.value.groupName,
        record.value.isTransfer,
        record.value.sortOrder,
        record.value.createdAt,
        record.value.updatedAt,
      ],
    })
  } else if (record.value.kind === 'period') {
    await client.query({
      text: `insert into open_budget_periods
               (id, year, quarter, revision, created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6)
             on conflict (id) do update set
               year = excluded.year, quarter = excluded.quarter,
               revision = excluded.revision, updated_at = excluded.updated_at`,
      values: [
        record.targetId,
        record.value.year,
        record.value.quarter,
        record.value.revision,
        record.value.createdAt,
        record.value.updatedAt,
      ],
    })
  } else if (record.value.kind === 'value') {
    await client.query({
      text: `insert into open_budget_values
               (period_id, entry_id, plan, fact)
             values ($1, $2, $3::numeric, $4::numeric)
             on conflict (period_id, entry_id) do update set
               plan = excluded.plan, fact = excluded.fact`,
      values: [
        record.value.periodId,
        record.value.entryId,
        record.value.plan,
        record.value.fact,
      ],
    })
  } else {
    if (existing) {
      throw new MigrationOperationalError(
        'OPEN_BUDGET_TARGET_OBJECT_CONFLICT',
        'Existing Open Budget object metadata disagrees with the immutable plan',
      )
    }
    await client.query({
      text: `insert into stored_objects
               (id, municipality_id, owner_feature, object_key, original_name,
                media_type, size_bytes, sha256, state, created_at, ready_at)
             values ($1, $2, 'open-budget', $3, $4, $5, $6, $7, 'ready',
                     $8, $9)`,
      values: [
        record.targetId,
        record.value.municipalityId,
        record.value.objectKey,
        record.value.originalName,
        record.value.mediaType,
        record.value.sizeBytes,
        record.value.sha256,
        record.value.createdAt,
        record.value.readyAt,
      ],
    })
    await client.query({
      text: `insert into open_budget_attachments
               (stored_object_id, sort, created_at, updated_at)
             values ($1, $2, $3, $4)`,
      values: [
        record.targetId,
        record.value.sort,
        record.value.createdAt,
        record.value.readyAt,
      ],
    })
  }
  return existing ? 'updated' : 'inserted'
}
