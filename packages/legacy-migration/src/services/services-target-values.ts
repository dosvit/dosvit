import type { Client, QueryResultRow } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type { ServicesMigrationValue } from './services-model'

const timestamp = (value: Date | string): string => {
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'SERVICES_TARGET_TIMESTAMP_INVALID',
      'Services target contains an invalid timestamp',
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

export const readServicesTargetValue = async (
  client: Client,
  targetId: string,
  expected: ServicesMigrationValue,
): Promise<ServicesMigrationValue | null> => {
  if (expected.kind === 'settings') {
    const row = await readSingle<{
      about: unknown
      about_html: string
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select about_json as about, about_html, created_at, updated_at
       from service_catalog_settings where key = 'default'`,
      [],
    )
    return row
      ? {
          kind: 'settings',
          about: row.about as JsonValue,
          aboutHtml: row.about_html,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'section') {
    const row = await readSingle<{
      state: 'draft' | 'published'
      slug: string
      title: string
      welcome: unknown
      welcome_html: string
      icon_key: number | null
      sort_order: number
      parent_id: string | null
      responsible_community_unit_id: string | null
      responsible_enterprise_id: string | null
      news_tag_id: string | null
      document_tag_id: string | null
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select state, slug, title, welcome_json as welcome, welcome_html,
              icon_key, sort_order, parent_id::text,
              responsible_community_unit_id::text,
              responsible_enterprise_id::text, news_tag_id::text,
              document_tag_id::text, created_at, updated_at
       from service_catalog_sections where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'section',
          state: row.state,
          slug: row.slug,
          title: row.title,
          welcome: row.welcome as JsonValue,
          welcomeHtml: row.welcome_html,
          iconKey: row.icon_key,
          sortOrder: row.sort_order,
          parentId: row.parent_id,
          responsibleCommunityUnitId: row.responsible_community_unit_id,
          responsibleEnterpriseId: row.responsible_enterprise_id,
          newsTagId: row.news_tag_id,
          documentTagId: row.document_tag_id,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'service') {
    const row = await readSingle<{
      state: 'draft' | 'published'
      service_kind: 'internal' | 'external'
      section_id: string
      slug: string | null
      external_url: string | null
      title: string
      sort_order: number
      body: unknown
      body_html: string
      instructions: unknown
      instructions_html: string
      service_term: string | null
      refusal: unknown
      refusal_html: string
      result_text: string | null
      map_url: string | null
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select state, kind as service_kind, section_id::text, slug,
              external_url, title, sort_order, body_json as body, body_html,
              instructions_json as instructions, instructions_html,
              service_term, refusal_json as refusal, refusal_html,
              result_text, map_url, created_at, updated_at
       from citizen_services where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'service',
          state: row.state,
          serviceKind: row.service_kind,
          sectionId: row.section_id,
          slug: row.slug,
          externalUrl: row.external_url,
          title: row.title,
          sortOrder: row.sort_order,
          body: row.body as JsonValue,
          bodyHtml: row.body_html,
          instructions: row.instructions as JsonValue,
          instructionsHtml: row.instructions_html,
          serviceTerm: row.service_term,
          refusal: row.refusal as JsonValue,
          refusalHtml: row.refusal_html,
          resultText: row.result_text,
          mapUrl: row.map_url,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'online-link' || expected.kind === 'regulatory-link') {
    const table =
      expected.kind === 'online-link'
        ? 'citizen_service_online_links'
        : 'citizen_service_regulatory_links'
    const row = await readSingle<{
      service_id: string
      title: string
      url: string
      sort_order: number
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select service_id::text, title, url, sort_order, created_at, updated_at
       from ${table} where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: expected.kind,
          serviceId: row.service_id,
          title: row.title,
          url: row.url,
          sortOrder: row.sort_order,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'rate') {
    const row = await readSingle<{
      service_id: string
      title: string
      unit: string
      rate_text: string
      note: string | null
      sort_order: number
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select service_id::text, title, unit, rate_text, note, sort_order,
              created_at, updated_at
       from citizen_service_rates where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'rate',
          serviceId: row.service_id,
          title: row.title,
          unit: row.unit,
          rateText: row.rate_text,
          note: row.note,
          sortOrder: row.sort_order,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'stored-object') {
    const row = await readSingle<{
      municipality_id: string
      owner_feature: string
      object_key: string
      original_name: string
      media_type: string
      size_bytes: string
      sha256: string
      state: 'ready'
      created_at: Date | string
      ready_at: Date | string
    }>(
      client,
      `select municipality_id::text, owner_feature, object_key, original_name,
              media_type, size_bytes::text, sha256, state, created_at, ready_at
       from stored_objects where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'stored-object',
          municipalityId: row.municipality_id,
          ownerFeature: 'services',
          objectKey: row.object_key,
          originalName: row.original_name,
          mediaType: row.media_type,
          sizeBytes: Number(row.size_bytes),
          sha256: row.sha256,
          state: row.state,
          createdAt: timestamp(row.created_at),
          readyAt: timestamp(row.ready_at),
        }
      : null
  }
  if (expected.kind === 'template') {
    const row = await readSingle<{
      service_id: string
      object_id: string
      title: string | null
      sort_order: number
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select service_id::text, object_id::text, title, sort_order,
              created_at, updated_at
       from citizen_service_templates where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'template',
          serviceId: row.service_id,
          objectId: row.object_id,
          title: row.title,
          sortOrder: row.sort_order,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'provider-link') {
    const row = await readSingle<{
      service_id: string
      enterprise_id: string
      sort_order: number
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select service_id::text, enterprise_id::text, sort_order,
              created_at, updated_at
       from citizen_service_provider_links
       where service_id = $1 and enterprise_id = $2`,
      [expected.serviceId, expected.enterpriseId],
    )
    return row
      ? {
          kind: 'provider-link',
          serviceId: row.service_id,
          enterpriseId: row.enterprise_id,
          sortOrder: row.sort_order,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  const row = await readSingle<{
    service_id: string
    document_id: string
    purpose: 'related' | 'rate-regulation'
    sort_order: number
    created_at: Date | string
    updated_at: Date | string
  }>(
    client,
    `select service_id::text, document_id::text, purpose, sort_order,
            created_at, updated_at
     from citizen_service_document_links
     where service_id = $1 and document_id = $2 and purpose = $3`,
    [expected.serviceId, expected.documentId, expected.purpose],
  )
  return row
    ? {
        kind: 'document-link',
        serviceId: row.service_id,
        documentId: row.document_id,
        purpose: row.purpose,
        sortOrder: row.sort_order,
        createdAt: timestamp(row.created_at),
        updatedAt: timestamp(row.updated_at),
      }
    : null
}

const sameValue = (
  left: ServicesMigrationValue,
  right: ServicesMigrationValue,
): boolean =>
  checksumJson(left as unknown as JsonValue) ===
  checksumJson(right as unknown as JsonValue)

export const writeServicesTargetRecord = async (
  client: Client,
  record: MigrationRecord<ServicesMigrationValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const existing = await readServicesTargetValue(
    client,
    record.targetId,
    record.value,
  )
  if (existing && sameValue(existing, record.value)) {
    return 'unchanged'
  }
  const value = record.value
  if (value.kind === 'settings') {
    await client.query({
      text: `insert into service_catalog_settings
               (key, about_json, about_html, created_at, updated_at)
             values ('default', $1::jsonb, $2, $3::timestamptz, $4::timestamptz)
             on conflict (key) do update set
               about_json = excluded.about_json,
               about_html = excluded.about_html,
               created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [
        JSON.stringify(value.about),
        value.aboutHtml,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'section') {
    await client.query({
      text: `insert into service_catalog_sections
               (id, state, slug, title, welcome_json, welcome_html, icon_key,
                sort_order, parent_id, responsible_community_unit_id,
                responsible_enterprise_id, news_tag_id, document_tag_id,
                created_at, updated_at, archived_at)
             values ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11,
                     $12, $13, $14::timestamptz, $15::timestamptz, null)
             on conflict (id) do update set
               state = excluded.state, slug = excluded.slug,
               title = excluded.title, welcome_json = excluded.welcome_json,
               welcome_html = excluded.welcome_html, icon_key = excluded.icon_key,
               sort_order = excluded.sort_order, parent_id = excluded.parent_id,
               responsible_community_unit_id = excluded.responsible_community_unit_id,
               responsible_enterprise_id = excluded.responsible_enterprise_id,
               news_tag_id = excluded.news_tag_id,
               document_tag_id = excluded.document_tag_id,
               created_at = excluded.created_at, updated_at = excluded.updated_at,
               archived_at = null`,
      values: [
        record.targetId,
        value.state,
        value.slug,
        value.title,
        JSON.stringify(value.welcome),
        value.welcomeHtml,
        value.iconKey,
        value.sortOrder,
        value.parentId,
        value.responsibleCommunityUnitId,
        value.responsibleEnterpriseId,
        value.newsTagId,
        value.documentTagId,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'service') {
    await client.query({
      text: `insert into citizen_services
               (id, state, kind, section_id, slug, external_url, title,
                sort_order, body_json, body_html, instructions_json,
                instructions_html, service_term, refusal_json, refusal_html,
                result_text, map_url, created_at, updated_at, archived_at)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10,
                     $11::jsonb, $12, $13, $14::jsonb, $15, $16, $17,
                     $18::timestamptz, $19::timestamptz, null)
             on conflict (id) do update set
               state = excluded.state, kind = excluded.kind,
               section_id = excluded.section_id, slug = excluded.slug,
               external_url = excluded.external_url, title = excluded.title,
               sort_order = excluded.sort_order, body_json = excluded.body_json,
               body_html = excluded.body_html,
               instructions_json = excluded.instructions_json,
               instructions_html = excluded.instructions_html,
               service_term = excluded.service_term,
               refusal_json = excluded.refusal_json,
               refusal_html = excluded.refusal_html,
               result_text = excluded.result_text, map_url = excluded.map_url,
               created_at = excluded.created_at, updated_at = excluded.updated_at,
               archived_at = null`,
      values: [
        record.targetId,
        value.state,
        value.serviceKind,
        value.sectionId,
        value.slug,
        value.externalUrl,
        value.title,
        value.sortOrder,
        JSON.stringify(value.body),
        value.bodyHtml,
        JSON.stringify(value.instructions),
        value.instructionsHtml,
        value.serviceTerm,
        JSON.stringify(value.refusal),
        value.refusalHtml,
        value.resultText,
        value.mapUrl,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'online-link' || value.kind === 'regulatory-link') {
    const table =
      value.kind === 'online-link'
        ? 'citizen_service_online_links'
        : 'citizen_service_regulatory_links'
    await client.query({
      text: `insert into ${table}
               (id, service_id, title, url, sort_order, created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz)
             on conflict (id) do update set
               service_id = excluded.service_id, title = excluded.title,
               url = excluded.url, sort_order = excluded.sort_order,
               created_at = excluded.created_at, updated_at = excluded.updated_at`,
      values: [
        record.targetId,
        value.serviceId,
        value.title,
        value.url,
        value.sortOrder,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'rate') {
    await client.query({
      text: `insert into citizen_service_rates
               (id, service_id, title, unit, rate_text, note, sort_order,
                created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz,
                     $9::timestamptz)
             on conflict (id) do update set
               service_id = excluded.service_id, title = excluded.title,
               unit = excluded.unit, rate_text = excluded.rate_text,
               note = excluded.note, sort_order = excluded.sort_order,
               created_at = excluded.created_at, updated_at = excluded.updated_at`,
      values: [
        record.targetId,
        value.serviceId,
        value.title,
        value.unit,
        value.rateText,
        value.note,
        value.sortOrder,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'stored-object') {
    await client.query({
      text: `insert into stored_objects
               (id, municipality_id, owner_feature, object_key, original_name,
                media_type, size_bytes, sha256, state, created_at, ready_at,
                retired_at, deleted_at)
             values ($1, $2, $3, $4, $5, $6, $7, $8, 'ready',
                     $9::timestamptz, $10::timestamptz, null, null)
             on conflict (id) do update set
               municipality_id = excluded.municipality_id,
               owner_feature = excluded.owner_feature,
               object_key = excluded.object_key,
               original_name = excluded.original_name,
               media_type = excluded.media_type,
               size_bytes = excluded.size_bytes, sha256 = excluded.sha256,
               state = excluded.state, created_at = excluded.created_at,
               ready_at = excluded.ready_at, retired_at = null, deleted_at = null`,
      values: [
        record.targetId,
        value.municipalityId,
        value.ownerFeature,
        value.objectKey,
        value.originalName,
        value.mediaType,
        value.sizeBytes,
        value.sha256,
        value.createdAt,
        value.readyAt,
      ],
    })
  } else if (value.kind === 'template') {
    await client.query({
      text: `insert into citizen_service_templates
               (id, service_id, object_id, title, sort_order, created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz)
             on conflict (id) do update set
               service_id = excluded.service_id, object_id = excluded.object_id,
               title = excluded.title, sort_order = excluded.sort_order,
               created_at = excluded.created_at, updated_at = excluded.updated_at`,
      values: [
        record.targetId,
        value.serviceId,
        value.objectId,
        value.title,
        value.sortOrder,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'provider-link') {
    await client.query({
      text: `insert into citizen_service_provider_links
               (service_id, enterprise_id, sort_order, created_at, updated_at)
             values ($1, $2, $3, $4::timestamptz, $5::timestamptz)
             on conflict (service_id, enterprise_id) do update set
               sort_order = excluded.sort_order,
               created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [
        value.serviceId,
        value.enterpriseId,
        value.sortOrder,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else {
    await client.query({
      text: `insert into citizen_service_document_links
               (service_id, document_id, purpose, sort_order, created_at, updated_at)
             values ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz)
             on conflict (service_id, document_id, purpose) do update set
               sort_order = excluded.sort_order,
               created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [
        value.serviceId,
        value.documentId,
        value.purpose,
        value.sortOrder,
        value.createdAt,
        value.updatedAt,
      ],
    })
  }
  return existing ? 'updated' : 'inserted'
}
