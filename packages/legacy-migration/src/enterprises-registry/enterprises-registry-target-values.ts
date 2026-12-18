import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type { EnterprisesRegistryMigrationValue } from './enterprises-registry-model'

type RecordValue = MigrationRecord<EnterprisesRegistryMigrationValue>

const timestamp = (value: Date | string): string => {
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'ENTERPRISES_REGISTRY_TARGET_TIMESTAMP_INVALID',
      'Enterprises Registry target contains an invalid timestamp',
    )
  }
  return parsed.toISOString()
}

const nullableTimestamp = (value: Date | string | null): string | null =>
  value === null ? null : timestamp(value)

const stringArray = (value: unknown, path: string): readonly string[] => {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new MigrationOperationalError(
      'ENTERPRISES_REGISTRY_TARGET_JSON_INVALID',
      `Enterprises Registry target ${path} is not a string array`,
    )
  }
  return value
}

const readTargetValue = async (
  client: Client,
  record: RecordValue,
): Promise<EnterprisesRegistryMigrationValue | null> => {
  switch (record.value.kind) {
    case 'sector': {
      const row = (
        await client.query<{
          title: string
          color: string | null
          is_active: boolean
          sort_order: number
          created_at: Date | string
          updated_at: Date | string
        }>({
          text: `select title, color, is_active, sort_order, created_at, updated_at
                 from enterprise_sectors where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'sector',
            title: row.title,
            color: row.color,
            isActive: row.is_active,
            sortOrder: row.sort_order,
            createdAt: timestamp(row.created_at),
            updatedAt: timestamp(row.updated_at),
          }
        : null
    }
    case 'ownership-type': {
      const row = (
        await client.query<{
          title: string
          is_active: boolean
          sort_order: number
          created_at: Date | string
          updated_at: Date | string
        }>({
          text: `select title, is_active, sort_order, created_at, updated_at
                 from enterprise_ownership_types where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'ownership-type',
            title: row.title,
            isActive: row.is_active,
            sortOrder: row.sort_order,
            createdAt: timestamp(row.created_at),
            updatedAt: timestamp(row.updated_at),
          }
        : null
    }
    case 'stored-object': {
      const row = (
        await client.query<{
          municipality_id: string
          owner_feature: string
          object_key: string
          original_name: string
          media_type: string
          size_bytes: string | number
          sha256: string
          state: string
          created_at: Date | string
          ready_at: Date | string | null
        }>({
          text: `select municipality_id::text, owner_feature, object_key,
                        original_name, media_type, size_bytes, sha256, state,
                        created_at, ready_at
                 from stored_objects where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      if (!row) return null
      if (
        row.owner_feature !== 'enterprises-registry' ||
        row.state !== 'ready' ||
        row.ready_at === null
      ) {
        throw new MigrationOperationalError(
          'ENTERPRISES_REGISTRY_TARGET_OBJECT_INVALID',
          'Enterprises Registry target object has an incompatible owner or lifecycle',
        )
      }
      return {
        kind: 'stored-object',
        municipalityId: row.municipality_id,
        ownerFeature: 'enterprises-registry',
        objectKey: row.object_key,
        originalName: row.original_name,
        mediaType: row.media_type,
        sizeBytes: Number(row.size_bytes),
        sha256: row.sha256,
        state: 'ready',
        createdAt: timestamp(row.created_at),
        readyAt: timestamp(row.ready_at),
      }
    }
    case 'enterprise': {
      const row = (
        await client.query<{
          slug: string
          status: 'active' | 'inactive'
          sector_id: string
          ownership_type_id: string
          property_type: 'communal' | 'municipal' | 'private' | 'cooperative'
          edrpou: string | null
          employee_count: number | null
          title: string
          manager_name: string | null
          description: string | null
          phones: unknown
          emails: unknown
          website: string | null
          territorial_unit_id: string
          address_locality: string
          address_street: string
          address_building: string
          address_postcode: string | null
          latitude: number
          longitude: number
          created_at: Date | string
          updated_at: Date | string
          published_at: Date | string | null
          archived_at: null
        }>({
          text: `select slug, status, sector_id::text, ownership_type_id::text,
                        property_type, edrpou, employee_count, title,
                        manager_name, description, phones, emails, website,
                        territorial_unit_id::text, address_locality,
                        address_street, address_building, address_postcode,
                        latitude, longitude, created_at, updated_at,
                        published_at, archived_at
                 from enterprises where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'enterprise',
            slug: row.slug,
            status: row.status,
            sectorId: row.sector_id,
            ownershipTypeId: row.ownership_type_id,
            propertyType: row.property_type,
            edrpou: row.edrpou,
            employeeCount: row.employee_count,
            title: row.title,
            managerName: row.manager_name,
            description: row.description,
            phones: stringArray(row.phones, 'phones'),
            emails: stringArray(row.emails, 'emails'),
            website: row.website,
            territorialUnitId: row.territorial_unit_id,
            addressLocality: row.address_locality,
            addressStreet: row.address_street,
            addressBuilding: row.address_building,
            addressPostcode: row.address_postcode,
            latitude: row.latitude,
            longitude: row.longitude,
            createdAt: timestamp(row.created_at),
            updatedAt: timestamp(row.updated_at),
            publishedAt: nullableTimestamp(row.published_at),
            archivedAt: null,
          }
        : null
    }
    case 'schedule-entry': {
      const row = (
        await client.query<{
          enterprise_id: string
          label: string
          working_hours: string
          break_hours: string | null
          sort_order: number
        }>({
          text: `select enterprise_id::text, label, working_hours, break_hours,
                        sort_order
                 from enterprise_schedule_entries where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'schedule-entry',
            enterpriseId: row.enterprise_id,
            label: row.label,
            workingHours: row.working_hours,
            breakHours: row.break_hours,
            sortOrder: row.sort_order,
          }
        : null
    }
    case 'offering': {
      const row = (
        await client.query<{
          enterprise_id: string
          kind: 'product' | 'service'
          status: 'active' | 'inactive'
          title: string
          description: string | null
          sort_order: number
          created_at: Date | string
          updated_at: Date | string
        }>({
          text: `select enterprise_id::text, kind, status, title, description,
                        sort_order, created_at, updated_at
                 from enterprise_offerings where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'offering',
            enterpriseId: row.enterprise_id,
            offeringKind: row.kind,
            status: row.status,
            title: row.title,
            description: row.description,
            sortOrder: row.sort_order,
            createdAt: timestamp(row.created_at),
            updatedAt: timestamp(row.updated_at),
          }
        : null
    }
    case 'asset-link': {
      const row = (
        await client.query<{
          enterprise_id: string
          object_id: string
          role: 'main-image' | 'gallery' | 'attachment'
          caption: string | null
          sort_order: number
          created_at: Date | string
          updated_at: Date | string
        }>({
          text: `select enterprise_id::text, object_id::text, role, caption,
                        sort_order, created_at, updated_at
                 from enterprise_assets where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'asset-link',
            enterpriseId: row.enterprise_id,
            objectId: row.object_id,
            role: row.role,
            caption: row.caption,
            sortOrder: row.sort_order,
            createdAt: timestamp(row.created_at),
            updatedAt: timestamp(row.updated_at),
          }
        : null
    }
    case 'document-link': {
      const row = (
        await client.query<{
          enterprise_id: string
          document_id: string
          sort_order: number
          created_at: Date | string
        }>({
          text: `select enterprise_id::text, document_id::text, sort_order,
                        created_at
                 from enterprise_document_links where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'document-link',
            enterpriseId: row.enterprise_id,
            documentId: row.document_id,
            sortOrder: row.sort_order,
            createdAt: timestamp(row.created_at),
          }
        : null
    }
  }
}

const same = (
  left: EnterprisesRegistryMigrationValue,
  right: EnterprisesRegistryMigrationValue,
): boolean =>
  checksumJson(left as unknown as JsonValue) ===
  checksumJson(right as unknown as JsonValue)

export const writeEnterprisesRegistryTargetRecord = async (
  client: Client,
  record: RecordValue,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const existing = await readTargetValue(client, record)
  if (existing && same(existing, record.value)) return 'unchanged'
  if (existing?.kind === 'stored-object') {
    throw new MigrationOperationalError(
      'ENTERPRISES_REGISTRY_TARGET_OBJECT_CONFLICT',
      'Existing immutable Enterprises Registry object metadata disagrees with the plan',
    )
  }
  const outcome = existing ? 'updated' : 'inserted'
  const value = record.value
  switch (value.kind) {
    case 'sector':
      await client.query({
        text: `insert into enterprise_sectors
                 (id, title, color, is_active, sort_order, created_at, updated_at)
               values ($1,$2,$3,$4,$5,$6::timestamptz,$7::timestamptz)
               on conflict (id) do update set title=excluded.title,
                 color=excluded.color, is_active=excluded.is_active,
                 sort_order=excluded.sort_order, created_at=excluded.created_at,
                 updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.title,
          value.color,
          value.isActive,
          value.sortOrder,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return outcome
    case 'ownership-type':
      await client.query({
        text: `insert into enterprise_ownership_types
                 (id, title, is_active, sort_order, created_at, updated_at)
               values ($1,$2,$3,$4,$5::timestamptz,$6::timestamptz)
               on conflict (id) do update set title=excluded.title,
                 is_active=excluded.is_active, sort_order=excluded.sort_order,
                 created_at=excluded.created_at, updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.title,
          value.isActive,
          value.sortOrder,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return outcome
    case 'stored-object':
      await client.query({
        text: `insert into stored_objects
                 (id, municipality_id, owner_feature, object_key, original_name,
                  media_type, size_bytes, sha256, state, created_at, ready_at,
                  retired_at, deleted_at)
               values ($1,$2,$3,$4,$5,$6,$7,$8,'ready',$9::timestamptz,
                       $10::timestamptz,null,null)`,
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
      return outcome
    case 'enterprise':
      await client.query({
        text: `insert into enterprises
                 (id, slug, status, sector_id, ownership_type_id, property_type,
                  edrpou, employee_count, title, manager_name, description,
                  phones, emails, website, territorial_unit_id,
                  address_locality, address_street, address_building,
                  address_postcode, latitude, longitude, created_at, updated_at,
                  published_at, archived_at)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,
                       $14,$15,$16,$17,$18,$19,$20,$21,$22::timestamptz,
                       $23::timestamptz,$24::timestamptz,null)
               on conflict (id) do update set slug=excluded.slug,
                 status=excluded.status, sector_id=excluded.sector_id,
                 ownership_type_id=excluded.ownership_type_id,
                 property_type=excluded.property_type, edrpou=excluded.edrpou,
                 employee_count=excluded.employee_count, title=excluded.title,
                 manager_name=excluded.manager_name,
                 description=excluded.description, phones=excluded.phones,
                 emails=excluded.emails, website=excluded.website,
                 territorial_unit_id=excluded.territorial_unit_id,
                 address_locality=excluded.address_locality,
                 address_street=excluded.address_street,
                 address_building=excluded.address_building,
                 address_postcode=excluded.address_postcode,
                 latitude=excluded.latitude, longitude=excluded.longitude,
                 created_at=excluded.created_at, updated_at=excluded.updated_at,
                 published_at=excluded.published_at, archived_at=null`,
        values: [
          record.targetId,
          value.slug,
          value.status,
          value.sectorId,
          value.ownershipTypeId,
          value.propertyType,
          value.edrpou,
          value.employeeCount,
          value.title,
          value.managerName,
          value.description,
          JSON.stringify(value.phones),
          JSON.stringify(value.emails),
          value.website,
          value.territorialUnitId,
          value.addressLocality,
          value.addressStreet,
          value.addressBuilding,
          value.addressPostcode,
          value.latitude,
          value.longitude,
          value.createdAt,
          value.updatedAt,
          value.publishedAt,
        ],
      })
      return outcome
    case 'schedule-entry':
      await client.query({
        text: `insert into enterprise_schedule_entries
                 (id, enterprise_id, label, working_hours, break_hours, sort_order)
               values ($1,$2,$3,$4,$5,$6)
               on conflict (id) do update set enterprise_id=excluded.enterprise_id,
                 label=excluded.label, working_hours=excluded.working_hours,
                 break_hours=excluded.break_hours, sort_order=excluded.sort_order`,
        values: [
          record.targetId,
          value.enterpriseId,
          value.label,
          value.workingHours,
          value.breakHours,
          value.sortOrder,
        ],
      })
      return outcome
    case 'offering':
      await client.query({
        text: `insert into enterprise_offerings
                 (id, enterprise_id, kind, status, title, description,
                  sort_order, created_at, updated_at)
               values ($1,$2,$3,$4,$5,$6,$7,$8::timestamptz,$9::timestamptz)
               on conflict (id) do update set enterprise_id=excluded.enterprise_id,
                 kind=excluded.kind, status=excluded.status, title=excluded.title,
                 description=excluded.description, sort_order=excluded.sort_order,
                 created_at=excluded.created_at, updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.enterpriseId,
          value.offeringKind,
          value.status,
          value.title,
          value.description,
          value.sortOrder,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return outcome
    case 'asset-link':
      await client.query({
        text: `insert into enterprise_assets
                 (id, enterprise_id, object_id, role, caption, sort_order,
                  created_at, updated_at)
               values ($1,$2,$3,$4,$5,$6,$7::timestamptz,$8::timestamptz)
               on conflict (id) do update set enterprise_id=excluded.enterprise_id,
                 object_id=excluded.object_id, role=excluded.role,
                 caption=excluded.caption, sort_order=excluded.sort_order,
                 created_at=excluded.created_at, updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.enterpriseId,
          value.objectId,
          value.role,
          value.caption,
          value.sortOrder,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return outcome
    case 'document-link':
      await client.query({
        text: `insert into enterprise_document_links
                 (id, enterprise_id, document_id, sort_order, created_at)
               values ($1,$2,$3,$4,$5::timestamptz)
               on conflict (id) do update set enterprise_id=excluded.enterprise_id,
                 document_id=excluded.document_id, sort_order=excluded.sort_order,
                 created_at=excluded.created_at`,
        values: [
          record.targetId,
          value.enterpriseId,
          value.documentId,
          value.sortOrder,
          value.createdAt,
        ],
      })
      return outcome
  }
}

export const readEnterprisesRegistryTargetRecord = readTargetValue
