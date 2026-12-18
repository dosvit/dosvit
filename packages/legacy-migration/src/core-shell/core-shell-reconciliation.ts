/**
 * Value-level reconciliation for the platform records owned by the Core import.
 *
 * Every comparison hashes the complete set of importer-owned columns after
 * normalizing PostgreSQL timestamps. Platform fields owned by later workflows,
 * such as Logto organization IDs and tenant routes, are deliberately excluded.
 */

import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import {
  createDeterministicTargetId,
  createLegacyMappingKey,
} from '../migration-identity'
import {
  createMigrationScope,
  type MigrationManifest,
} from '../migration-manifest'
import type {
  JsonValue,
  MigrationReconciler,
  ReconciliationComparison,
} from '../migration-model'
import type {
  CoreShellMigrationValue,
  CoreShellPlan,
  CoreShellPlanRecord,
} from './core-shell-model'

const targetKinds = [
  'region',
  'settlement-type',
  'district',
  'municipality',
  'domain',
  'branding',
  'feature',
  'legacy-route',
  'territorial-unit',
  'municipality-geography',
] as const satisfies readonly CoreShellMigrationValue['kind'][]

type TargetKind = (typeof targetKinds)[number]
type StoredRow = { readonly [key: string]: JsonValue }

const unreachable = (value: never): never => {
  throw new Error(`Unsupported Core reconciliation value: ${String(value)}`)
}

const toStoredRow = (
  record: CoreShellPlanRecord,
  targetId: string,
): StoredRow => {
  const value = record.value
  switch (value.kind) {
    case 'region':
    case 'settlement-type':
      return {
        id: targetId,
        name: value.name,
        created_at: value.createdAt,
        updated_at: value.updatedAt,
      }
    case 'district':
      return {
        id: targetId,
        region_id: value.regionId,
        name: value.name,
        created_at: value.createdAt,
        updated_at: value.updatedAt,
      }
    case 'municipality':
      return {
        id: targetId,
        key: value.key,
        name: value.name,
        short_name: value.shortName,
        region_name: value.regionName,
        timezone: value.timezone,
        theme: value.theme,
        default_feature_key: value.defaultFeatureKey,
        menu_enabled: value.menuEnabled,
        created_at: value.createdAt,
        updated_at: value.updatedAt,
      }
    case 'domain':
      return {
        id: targetId,
        municipality_id: value.municipalityId,
        hostname: value.hostname,
        is_primary: value.isPrimary,
        created_at: value.createdAt,
        updated_at: value.updatedAt,
      }
    case 'branding':
      return {
        municipality_id: value.municipalityId,
        meta_title: value.metaTitle,
        meta_description: value.metaDescription,
        legacy_logo_source_path: value.legacyLogoSourcePath,
        legacy_share_image_source_path: value.legacyShareImageSourcePath,
        created_at: value.createdAt,
        updated_at: value.updatedAt,
      }
    case 'feature':
      return {
        municipality_id: value.municipalityId,
        feature_key: value.featureKey,
        enabled: value.enabled,
        navigation_enabled: value.navigationEnabled,
        navigation_order: value.navigationOrder,
        admin_navigation_enabled: value.adminNavigationEnabled,
        extended_navigation_enabled: value.extendedNavigationEnabled,
        extended_navigation_order: value.extendedNavigationOrder,
        created_at: value.createdAt,
        updated_at: value.updatedAt,
      }
    case 'legacy-route':
      return {
        id: targetId,
        municipality_id: value.municipalityId,
        feature_key: value.featureKey,
        from_path: value.fromPath,
        to_path: value.toPath,
        created_at: value.createdAt,
        updated_at: value.updatedAt,
      }
    case 'territorial-unit':
      return {
        id: targetId,
        municipality_id: value.municipalityId,
        district_id: value.districtId,
        settlement_type_id: value.settlementTypeId,
        name: value.name,
        legacy_slug: value.legacySlug,
        area_square_kilometers: value.areaSquareKilometers,
        population: value.population,
        created_at: value.createdAt,
        updated_at: value.updatedAt,
      }
    case 'municipality-geography':
      return {
        municipality_id: value.municipalityId,
        region_id: value.regionId,
        administrative_center_id: value.administrativeCenterId,
        created_at: value.createdAt,
        updated_at: value.updatedAt,
      }
    default:
      return unreachable(value)
  }
}

const normalizeDatabaseJson = (
  value: unknown,
  propertyName?: string,
): JsonValue => {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'number'
  ) {
    return value
  }
  if (typeof value === 'string') {
    if (propertyName !== 'created_at' && propertyName !== 'updated_at') {
      return value
    }
    const timestamp = new Date(value)
    if (Number.isNaN(timestamp.valueOf())) {
      throw new MigrationOperationalError(
        'CORE_RECONCILIATION_VALUE_INVALID',
        'Core reconciliation read an invalid target timestamp',
      )
    }
    return timestamp.toISOString()
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeDatabaseJson(item))
  }
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        normalizeDatabaseJson(item, key),
      ]),
    )
  }
  throw new MigrationOperationalError(
    'CORE_RECONCILIATION_VALUE_INVALID',
    'Core reconciliation read an unsupported target value',
  )
}

const isStoredRow = (value: JsonValue): value is StoredRow =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const readJsonRows = async (
  client: Client,
  text: string,
  values: readonly unknown[],
): Promise<readonly StoredRow[]> => {
  const result = await client.query<{ readonly row: unknown }>({
    text,
    values: [...values],
  })
  return result.rows.map(({ row }) => {
    const normalized = normalizeDatabaseJson(row)
    if (!isStoredRow(normalized)) {
      throw new MigrationOperationalError(
        'CORE_RECONCILIATION_VALUE_INVALID',
        'Core reconciliation did not receive a target row object',
      )
    }
    return normalized
  })
}

const stringColumn = (
  rows: readonly StoredRow[],
  column: string,
): readonly string[] =>
  rows.map((row) => {
    const value = row[column]
    if (typeof value !== 'string') {
      throw new Error(`Core planned row is missing ${column}`)
    }
    return value
  })

const readTargetRows = async (
  client: Client,
  kind: TargetKind,
  rows: readonly StoredRow[],
): Promise<readonly StoredRow[]> => {
  if (rows.length === 0) {
    return []
  }

  switch (kind) {
    case 'region':
      return readJsonRows(
        client,
        'select to_jsonb(target) as row from regions as target where id = any($1::uuid[])',
        [stringColumn(rows, 'id')],
      )
    case 'settlement-type':
      return readJsonRows(
        client,
        'select to_jsonb(target) as row from settlement_types as target where id = any($1::uuid[])',
        [stringColumn(rows, 'id')],
      )
    case 'district':
      return readJsonRows(
        client,
        'select to_jsonb(target) as row from territorial_districts as target where id = any($1::uuid[])',
        [stringColumn(rows, 'id')],
      )
    case 'municipality':
      return readJsonRows(
        client,
        `
          select
            to_jsonb(target) - 'logto_organization_id' - 'is_test' as row
          from municipalities as target
          where id = any($1::uuid[])
        `,
        [stringColumn(rows, 'id')],
      )
    case 'domain':
      return readJsonRows(
        client,
        'select to_jsonb(target) as row from municipality_domains as target where id = any($1::uuid[])',
        [stringColumn(rows, 'id')],
      )
    case 'branding':
      return readJsonRows(
        client,
        `select
          to_jsonb(target) - 'logo_object_id' - 'share_image_object_id' as row
        from municipality_branding as target
        where municipality_id = any($1::uuid[])`,
        [stringColumn(rows, 'municipality_id')],
      )
    case 'feature': {
      const identities = rows.map((row) => ({
        municipality_id: row.municipality_id,
        feature_key: row.feature_key,
      }))
      return readJsonRows(
        client,
        `
          select to_jsonb(target) - 'revision' as row
          from municipality_features as target
          inner join jsonb_to_recordset($1::jsonb)
            as expected(municipality_id uuid, feature_key text)
            on expected.municipality_id = target.municipality_id
            and expected.feature_key = target.feature_key
        `,
        [JSON.stringify(identities)],
      )
    }
    case 'legacy-route':
      return readJsonRows(
        client,
        'select to_jsonb(target) as row from municipality_legacy_routes as target where id = any($1::uuid[])',
        [stringColumn(rows, 'id')],
      )
    case 'territorial-unit':
      return readJsonRows(
        client,
        'select to_jsonb(target) as row from territorial_units as target where id = any($1::uuid[])',
        [stringColumn(rows, 'id')],
      )
    case 'municipality-geography':
      return readJsonRows(
        client,
        'select to_jsonb(target) as row from municipality_geography as target where municipality_id = any($1::uuid[])',
        [stringColumn(rows, 'municipality_id')],
      )
    default:
      return unreachable(kind)
  }
}

const checksumRows = (rows: readonly StoredRow[]): string =>
  checksumJson(rows.map(checksumJson).sort())

const compareRows = (
  name: string,
  expected: readonly StoredRow[],
  actual: readonly StoredRow[],
): readonly ReconciliationComparison[] => {
  const expectedChecksum = checksumRows(expected)
  const actualChecksum = checksumRows(actual)
  return [
    {
      name: `${name}-count`,
      expected: expected.length,
      actual: actual.length,
      matches: expected.length === actual.length,
    },
    {
      name: `${name}-checksum`,
      expected: expectedChecksum,
      actual: actualChecksum,
      matches: expectedChecksum === actualChecksum,
    },
  ]
}

const plannedRows = (
  manifest: MigrationManifest,
  plan: CoreShellPlan,
  kind: TargetKind,
): readonly StoredRow[] =>
  plan.records
    .filter((record) => record.value.kind === kind)
    .map((record) => {
      const targetId = createDeterministicTargetId(manifest, record.identity)
      return toStoredRow(record, targetId)
    })

const expectedMappingRows = (
  manifest: MigrationManifest,
  plan: CoreShellPlan,
): readonly StoredRow[] => {
  const scope = createMigrationScope(manifest)
  return plan.records.map((record) => ({
    mapping_key: createLegacyMappingKey(manifest, record.identity),
    scope_id: scope.id,
    target_id: createDeterministicTargetId(manifest, record.identity),
    entity_type: record.identity.entityType,
    legacy_id: record.identity.legacyId,
  }))
}

export const createCoreShellApplyReconciler = (
  client: Client,
  manifest: MigrationManifest,
  plan: CoreShellPlan,
): MigrationReconciler => ({
  reconcile: async ({ scope }) => {
    const comparisons: ReconciliationComparison[] = []
    for (const kind of targetKinds) {
      const expected = plannedRows(manifest, plan, kind)
      const actual = await readTargetRows(client, kind, expected)
      comparisons.push(...compareRows(`target-${kind}`, expected, actual))
    }

    const expectedMappings = expectedMappingRows(manifest, plan)
    const actualMappings = await readJsonRows(
      client,
      `
        select to_jsonb(mapping) - 'created_at' - 'updated_at' as row
        from legacy_identity_mappings as mapping
        where scope_id = $1
      `,
      [scope.id],
    )
    comparisons.push(
      ...compareRows('target-mapping', expectedMappings, actualMappings),
    )

    return {
      verdict: comparisons.every((comparison) => comparison.matches)
        ? 'matched'
        : 'mismatched',
      comparisons,
    }
  },
})
