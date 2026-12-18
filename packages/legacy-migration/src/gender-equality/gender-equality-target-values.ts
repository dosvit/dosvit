import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type { GenderEqualityMigrationValue } from './gender-equality-model'

type SectionRow = {
  readonly key: string
  readonly body_json: unknown
  readonly body_html: string
  readonly is_published: boolean
  readonly revision: number
  readonly created_at: Date | string
  readonly updated_at: Date | string
}

type SettingsRow = {
  readonly news_tag_id: string | null
  readonly documents_tag_id: string | null
  readonly revision: number
  readonly created_at: Date | string
  readonly updated_at: Date | string
}

export type GenderEqualitySectionTargetValue = Omit<
  Extract<
    GenderEqualityMigrationValue,
    { readonly kind: 'gender-equality-section' }
  >,
  'kind' | 'legacyArticleId'
>

export type GenderEqualitySettingsTargetValue = Omit<
  Extract<
    GenderEqualityMigrationValue,
    { readonly kind: 'gender-equality-settings' }
  >,
  'kind' | 'legacySettingsId'
>

const timestamp = (value: Date | string): string => {
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'GENDER_EQUALITY_TARGET_TIMESTAMP_INVALID',
      'Gender Equality target contains an invalid timestamp',
    )
  }
  return parsed.toISOString()
}

export const expectedGenderEqualitySectionTargetValue = (
  value: Extract<
    GenderEqualityMigrationValue,
    { readonly kind: 'gender-equality-section' }
  >,
): GenderEqualitySectionTargetValue => ({
  key: value.key,
  body: value.body,
  bodyHtml: value.bodyHtml,
  isPublished: value.isPublished,
  revision: value.revision,
  createdAt: value.createdAt,
  updatedAt: value.updatedAt,
})

export const expectedGenderEqualitySettingsTargetValue = (
  value: Extract<
    GenderEqualityMigrationValue,
    { readonly kind: 'gender-equality-settings' }
  >,
): GenderEqualitySettingsTargetValue => ({
  newsTagId: value.newsTagId,
  documentsTagId: value.documentsTagId,
  revision: value.revision,
  createdAt: value.createdAt,
  updatedAt: value.updatedAt,
})

export const readGenderEqualitySectionTargetValue = async (
  client: Client,
  key: string,
): Promise<GenderEqualitySectionTargetValue | null> => {
  const row = (
    await client.query<SectionRow>({
      text: `select key, body_json, body_html, is_published, revision,
                    created_at, updated_at
             from gender_equality_sections where key = $1`,
      values: [key],
    })
  ).rows[0]
  return row
    ? {
        key: row.key as GenderEqualitySectionTargetValue['key'],
        body: row.body_json as JsonValue,
        bodyHtml: row.body_html,
        isPublished: row.is_published,
        revision: row.revision as 1,
        createdAt: timestamp(row.created_at),
        updatedAt: timestamp(row.updated_at),
      }
    : null
}

export const readGenderEqualitySettingsTargetValue = async (
  client: Client,
): Promise<GenderEqualitySettingsTargetValue | null> => {
  const rows = (
    await client.query<SettingsRow>(
      `select news_tag_id::text, documents_tag_id::text, revision,
              created_at, updated_at
       from gender_equality_settings where key = 'default'`,
    )
  ).rows
  if (rows.length > 1) {
    throw new MigrationOperationalError(
      'GENDER_EQUALITY_TARGET_SETTINGS_CARDINALITY_INVALID',
      'Gender Equality target contains multiple default Settings rows',
    )
  }
  const row = rows[0]
  return row
    ? {
        newsTagId: row.news_tag_id,
        documentsTagId: row.documents_tag_id,
        revision: row.revision as 1,
        createdAt: timestamp(row.created_at),
        updatedAt: timestamp(row.updated_at),
      }
    : null
}

export const writeGenderEqualityTargetRecord = async (
  client: Client,
  record: MigrationRecord<GenderEqualityMigrationValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  if (record.value.kind === 'gender-equality-section') {
    const current = await readGenderEqualitySectionTargetValue(
      client,
      record.value.key,
    )
    const expected = expectedGenderEqualitySectionTargetValue(record.value)
    if (
      current &&
      checksumJson(current as unknown as JsonValue) ===
        checksumJson(expected as unknown as JsonValue)
    ) {
      return 'unchanged'
    }
    await client.query({
      text: `insert into gender_equality_sections
               (key, body_json, body_html, is_published, revision,
                created_at, updated_at)
             values ($1, $2::jsonb, $3, $4, $5, $6::timestamptz,
                     $7::timestamptz)
             on conflict (key) do update set
               body_json = excluded.body_json,
               body_html = excluded.body_html,
               is_published = excluded.is_published,
               revision = excluded.revision,
               created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [
        record.value.key,
        JSON.stringify(record.value.body),
        record.value.bodyHtml,
        record.value.isPublished,
        record.value.revision,
        record.value.createdAt,
        record.value.updatedAt,
      ],
    })
    return current ? 'updated' : 'inserted'
  }

  const current = await readGenderEqualitySettingsTargetValue(client)
  const expected = expectedGenderEqualitySettingsTargetValue(record.value)
  if (
    current &&
    checksumJson(current as unknown as JsonValue) ===
      checksumJson(expected as unknown as JsonValue)
  ) {
    return 'unchanged'
  }
  await client.query({
    text: `insert into gender_equality_settings
             (key, news_tag_id, documents_tag_id, revision,
              created_at, updated_at)
           values ('default', $1, $2, $3, $4::timestamptz, $5::timestamptz)
           on conflict (key) do update set
             news_tag_id = excluded.news_tag_id,
             documents_tag_id = excluded.documents_tag_id,
             revision = excluded.revision,
             created_at = excluded.created_at,
             updated_at = excluded.updated_at`,
    values: [
      record.value.newsTagId,
      record.value.documentsTagId,
      record.value.revision,
      record.value.createdAt,
      record.value.updatedAt,
    ],
  })
  return current ? 'updated' : 'inserted'
}
