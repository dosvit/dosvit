import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type { LinksMigrationValue } from './links-model'

type LinksTargetRow = {
  readonly label: string
  readonly url: string
  readonly color_token: LinksMigrationValue['colorToken']
  readonly is_active: boolean
  readonly created_at: Date | string
  readonly updated_at: Date | string
}

const timestamp = (value: Date | string): string => {
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'LINKS_TARGET_TIMESTAMP_INVALID',
      'Links target contains an invalid timestamp',
    )
  }
  return parsed.toISOString()
}

export const readLinksTargetValue = async (
  client: Client,
  targetId: string,
): Promise<LinksMigrationValue | null> => {
  const row = (
    await client.query<LinksTargetRow>({
      text: `select label, url, color_token, is_active, created_at, updated_at
             from links_external_links where id = $1`,
      values: [targetId],
    })
  ).rows[0]
  return row
    ? {
        kind: 'external-link',
        label: row.label,
        url: row.url,
        colorToken: row.color_token,
        isActive: row.is_active,
        createdAt: timestamp(row.created_at),
        updatedAt: timestamp(row.updated_at),
      }
    : null
}

export const writeLinksTargetRecord = async (
  client: Client,
  record: MigrationRecord<LinksMigrationValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const current = await readLinksTargetValue(client, record.targetId)
  if (
    current &&
    checksumJson(current as unknown as JsonValue) ===
      checksumJson(record.value as unknown as JsonValue)
  ) {
    return 'unchanged'
  }

  await client.query({
    text: `insert into links_external_links
             (id, label, url, color_token, is_active, created_at, updated_at)
           values ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz)
           on conflict (id) do update set
             label = excluded.label,
             url = excluded.url,
             color_token = excluded.color_token,
             is_active = excluded.is_active,
             created_at = excluded.created_at,
             updated_at = excluded.updated_at`,
    values: [
      record.targetId,
      record.value.label,
      record.value.url,
      record.value.colorToken,
      record.value.isActive,
      record.value.createdAt,
      record.value.updatedAt,
    ],
  })
  return current ? 'updated' : 'inserted'
}
