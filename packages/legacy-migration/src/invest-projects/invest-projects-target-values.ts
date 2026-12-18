import type { Client, QueryResultRow } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type { InvestmentProjectsMigrationValue } from './invest-projects-model'

const timestamp = (value: Date | string): string => {
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'INVEST_PROJECTS_TARGET_TIMESTAMP_INVALID',
      'Investment Projects target contains an invalid timestamp',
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

export const readInvestmentProjectsTargetValue = async (
  client: Client,
  targetId: string,
  expected: InvestmentProjectsMigrationValue,
): Promise<InvestmentProjectsMigrationValue | null> => {
  if (expected.kind === 'category') {
    const row = await readSingle<{
      slug: string
      name: string
      color: string | null
      is_active: boolean
      revision: number
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select slug, name, color, is_active, revision, created_at, updated_at
       from investment_project_categories where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'category',
          slug: row.slug,
          name: row.name,
          color: row.color,
          isActive: row.is_active,
          revision: row.revision,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'funding-source') {
    const row = await readSingle<{
      name: string
      is_active: boolean
      revision: number
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select name, is_active, revision, created_at, updated_at
       from investment_project_funding_sources where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'funding-source',
          name: row.name,
          isActive: row.is_active,
          revision: row.revision,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'tag') {
    const row = await readSingle<{
      name: string
      revision: number
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select name, revision, created_at, updated_at
       from investment_project_tags where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'tag',
          name: row.name,
          revision: row.revision,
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
      state: string
      created_at: Date | string
      ready_at: Date | string | null
    }>(
      client,
      `select municipality_id::text, owner_feature, object_key, original_name,
              media_type, size_bytes::text, sha256, state, created_at, ready_at
       from stored_objects where id = $1`,
      [targetId],
    )
    if (!row) {
      return null
    }
    const sizeBytes = Number(row.size_bytes)
    if (
      row.owner_feature !== 'invest-projects' ||
      row.state !== 'ready' ||
      row.ready_at === null ||
      !Number.isSafeInteger(sizeBytes) ||
      sizeBytes < 0
    ) {
      throw new MigrationOperationalError(
        'INVEST_PROJECTS_TARGET_OBJECT_METADATA_INVALID',
        'Investment Projects target object has invalid owner, lifecycle, or size metadata',
      )
    }
    return {
      kind: 'stored-object',
      municipalityId: row.municipality_id,
      ownerFeature: 'invest-projects',
      objectKey: row.object_key,
      originalName: row.original_name,
      mediaType: row.media_type,
      sizeBytes,
      sha256: row.sha256,
      state: row.state,
      createdAt: timestamp(row.created_at),
      readyAt: timestamp(row.ready_at),
    }
  }
  if (expected.kind === 'project') {
    const row = await readSingle<{
      slug: string
      project_number: string | null
      title: string
      introduction: string | null
      description_json: unknown
      description_html: string
      key_steps_json: unknown | null
      key_steps_html: string | null
      category_id: string
      funding_source_id: string | null
      budget_amount: string
      profitability_percent: number
      payback_months: number
      author: string | null
      creation_on: string | null
      implementation_on: string | null
      completion_on: string | null
      lifecycle: 'draft' | 'published'
      cover_object_id: string | null
      revision: number
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select slug, project_number, title, introduction, description_json,
              description_html, key_steps_json, key_steps_html,
              category_id::text, funding_source_id::text,
              budget_amount::text, profitability_percent, payback_months,
              author, creation_on::text, implementation_on::text,
              completion_on::text, lifecycle, cover_object_id::text, revision,
              created_at, updated_at
       from investment_projects where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'project',
          slug: row.slug,
          projectNumber: row.project_number,
          title: row.title,
          introduction: row.introduction,
          descriptionJson: row.description_json as JsonValue,
          descriptionHtml: row.description_html,
          keyStepsJson: row.key_steps_json as JsonValue | null,
          keyStepsHtml: row.key_steps_html,
          categoryId: row.category_id,
          fundingSourceId: row.funding_source_id,
          budgetAmount: row.budget_amount,
          profitabilityPercent: row.profitability_percent,
          paybackMonths: row.payback_months,
          author: row.author,
          creationOn: row.creation_on,
          implementationOn: row.implementation_on,
          completionOn: row.completion_on,
          lifecycle: row.lifecycle,
          coverObjectId: row.cover_object_id,
          revision: row.revision,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'address') {
    const row = await readSingle<{
      project_id: string
      position: number
      postcode: string | null
      country: string | null
      country_code: string | null
      city: string | null
      territorial_unit_id: string | null
      region: string | null
      district: string | null
      street: string | null
      building: string | null
      apartment: string | null
      latitude: number | null
      longitude: number | null
      revision: number
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select project_id::text, position, postcode, country, country_code,
              city, territorial_unit_id::text, region, district, street,
              building, apartment, latitude, longitude, revision,
              created_at, updated_at
       from investment_project_addresses where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'address',
          projectId: row.project_id,
          position: row.position,
          postcode: row.postcode,
          country: row.country,
          countryCode: row.country_code,
          city: row.city,
          territorialUnitId: row.territorial_unit_id,
          region: row.region,
          district: row.district,
          street: row.street,
          building: row.building,
          apartment: row.apartment,
          latitude: row.latitude,
          longitude: row.longitude,
          revision: row.revision,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'project-tag') {
    const row = await readSingle<{
      project_id: string
      tag_id: string
    }>(
      client,
      `select project_id::text, tag_id::text
       from investment_project_project_tags
       where project_id = $1 and tag_id = $2`,
      [expected.projectId, expected.tagId],
    )
    return row
      ? { kind: 'project-tag', projectId: row.project_id, tagId: row.tag_id }
      : null
  }
  if (expected.kind === 'gallery-item') {
    const row = await readSingle<{
      project_id: string
      object_id: string
      caption: string | null
      position: number
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select project_id::text, object_id::text, caption, position,
              created_at, updated_at
       from investment_project_gallery_items where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'gallery-item',
          projectId: row.project_id,
          objectId: row.object_id,
          caption: row.caption,
          position: row.position,
          createdAt: timestamp(row.created_at),
          updatedAt: timestamp(row.updated_at),
        }
      : null
  }
  const row = await readSingle<{
    project_id: string
    object_id: string
    title: string
    position: number
    created_at: Date | string
    updated_at: Date | string
  }>(
    client,
    `select project_id::text, object_id::text, title, position,
            created_at, updated_at
     from investment_project_documents where id = $1`,
    [targetId],
  )
  return row
    ? {
        kind: 'document',
        projectId: row.project_id,
        objectId: row.object_id,
        title: row.title,
        position: row.position,
        createdAt: timestamp(row.created_at),
        updatedAt: timestamp(row.updated_at),
      }
    : null
}

const sameValue = (
  left: InvestmentProjectsMigrationValue,
  right: InvestmentProjectsMigrationValue,
): boolean =>
  checksumJson(left as unknown as JsonValue) ===
  checksumJson(right as unknown as JsonValue)

export const writeInvestmentProjectsTargetRecord = async (
  client: Client,
  migrationRecord: MigrationRecord<InvestmentProjectsMigrationValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const existing = await readInvestmentProjectsTargetValue(
    client,
    migrationRecord.targetId,
    migrationRecord.value,
  )
  if (existing && sameValue(existing, migrationRecord.value)) {
    return 'unchanged'
  }
  const value = migrationRecord.value
  if (value.kind === 'category') {
    await client.query({
      text: `insert into investment_project_categories
               (id, slug, name, color, is_active, revision, created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8::timestamptz)
             on conflict (id) do update set
               slug = excluded.slug, name = excluded.name, color = excluded.color,
               is_active = excluded.is_active, revision = excluded.revision,
               created_at = excluded.created_at, updated_at = excluded.updated_at`,
      values: [
        migrationRecord.targetId,
        value.slug,
        value.name,
        value.color,
        value.isActive,
        value.revision,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'funding-source') {
    await client.query({
      text: `insert into investment_project_funding_sources
               (id, name, is_active, revision, created_at, updated_at)
             values ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz)
             on conflict (id) do update set
               name = excluded.name, is_active = excluded.is_active,
               revision = excluded.revision, created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [
        migrationRecord.targetId,
        value.name,
        value.isActive,
        value.revision,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'tag') {
    await client.query({
      text: `insert into investment_project_tags
               (id, name, revision, created_at, updated_at)
             values ($1, $2, $3, $4::timestamptz, $5::timestamptz)
             on conflict (id) do update set
               name = excluded.name, revision = excluded.revision,
               created_at = excluded.created_at, updated_at = excluded.updated_at`,
      values: [
        migrationRecord.targetId,
        value.name,
        value.revision,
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
        migrationRecord.targetId,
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
  } else if (value.kind === 'project') {
    await client.query({
      text: `insert into investment_projects
               (id, slug, project_number, title, introduction,
                description_json, description_html, key_steps_json,
                key_steps_html, category_id, funding_source_id, budget_amount,
                profitability_percent, payback_months, author, creation_on,
                implementation_on, completion_on, lifecycle, cover_object_id,
                revision, created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8::jsonb, $9,
                     $10, $11, $12::bigint, $13, $14, $15, $16::date,
                     $17::date, $18::date, $19, $20, $21,
                     $22::timestamptz, $23::timestamptz)
             on conflict (id) do update set
               slug = excluded.slug, project_number = excluded.project_number,
               title = excluded.title, introduction = excluded.introduction,
               description_json = excluded.description_json,
               description_html = excluded.description_html,
               key_steps_json = excluded.key_steps_json,
               key_steps_html = excluded.key_steps_html,
               category_id = excluded.category_id,
               funding_source_id = excluded.funding_source_id,
               budget_amount = excluded.budget_amount,
               profitability_percent = excluded.profitability_percent,
               payback_months = excluded.payback_months, author = excluded.author,
               creation_on = excluded.creation_on,
               implementation_on = excluded.implementation_on,
               completion_on = excluded.completion_on,
               lifecycle = excluded.lifecycle,
               cover_object_id = excluded.cover_object_id,
               revision = excluded.revision, created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [
        migrationRecord.targetId,
        value.slug,
        value.projectNumber,
        value.title,
        value.introduction,
        JSON.stringify(value.descriptionJson),
        value.descriptionHtml,
        value.keyStepsJson === null ? null : JSON.stringify(value.keyStepsJson),
        value.keyStepsHtml,
        value.categoryId,
        value.fundingSourceId,
        value.budgetAmount,
        value.profitabilityPercent,
        value.paybackMonths,
        value.author,
        value.creationOn,
        value.implementationOn,
        value.completionOn,
        value.lifecycle,
        value.coverObjectId,
        value.revision,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'address') {
    await client.query({
      text: `insert into investment_project_addresses
               (id, project_id, position, postcode, country, country_code,
                city, territorial_unit_id, region, district, street, building,
                apartment, latitude, longitude, revision, created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
                     $13, $14, $15, $16, $17::timestamptz, $18::timestamptz)
             on conflict (id) do update set
               project_id = excluded.project_id, position = excluded.position,
               postcode = excluded.postcode, country = excluded.country,
               country_code = excluded.country_code, city = excluded.city,
               territorial_unit_id = excluded.territorial_unit_id,
               region = excluded.region, district = excluded.district,
               street = excluded.street, building = excluded.building,
               apartment = excluded.apartment, latitude = excluded.latitude,
               longitude = excluded.longitude, revision = excluded.revision,
               created_at = excluded.created_at, updated_at = excluded.updated_at`,
      values: [
        migrationRecord.targetId,
        value.projectId,
        value.position,
        value.postcode,
        value.country,
        value.countryCode,
        value.city,
        value.territorialUnitId,
        value.region,
        value.district,
        value.street,
        value.building,
        value.apartment,
        value.latitude,
        value.longitude,
        value.revision,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'project-tag') {
    await client.query({
      text: `insert into investment_project_project_tags (project_id, tag_id)
             values ($1, $2)
             on conflict (project_id, tag_id) do nothing`,
      values: [value.projectId, value.tagId],
    })
  } else if (value.kind === 'gallery-item') {
    await client.query({
      text: `insert into investment_project_gallery_items
               (id, project_id, object_id, caption, position, created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz)
             on conflict (id) do update set
               project_id = excluded.project_id, object_id = excluded.object_id,
               caption = excluded.caption, position = excluded.position,
               created_at = excluded.created_at, updated_at = excluded.updated_at`,
      values: [
        migrationRecord.targetId,
        value.projectId,
        value.objectId,
        value.caption,
        value.position,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else {
    await client.query({
      text: `insert into investment_project_documents
               (id, project_id, object_id, title, position, created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz)
             on conflict (id) do update set
               project_id = excluded.project_id, object_id = excluded.object_id,
               title = excluded.title, position = excluded.position,
               created_at = excluded.created_at, updated_at = excluded.updated_at`,
      values: [
        migrationRecord.targetId,
        value.projectId,
        value.objectId,
        value.title,
        value.position,
        value.createdAt,
        value.updatedAt,
      ],
    })
  }
  return existing ? 'updated' : 'inserted'
}
