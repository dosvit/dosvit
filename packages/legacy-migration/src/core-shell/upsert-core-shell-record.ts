/**
 * PostgreSQL writes for one canonical Core shell record.
 *
 * Callers own the transaction. Every statement is an idempotent upsert and
 * updates only fields owned by the Core importer; Logto organization mappings,
 * tenant database routes, and test-fixture flags are deliberately untouched.
 */

import type { Client } from 'pg'

import type { MigrationRecord } from '../migration-model'
import type { CoreShellMigrationValue } from './core-shell-model'

const unreachable = (value: never): never => {
  throw new Error(`Unsupported Core shell record kind: ${String(value)}`)
}

export const upsertCoreShellRecord = async (
  client: Client,
  record: MigrationRecord<CoreShellMigrationValue>,
): Promise<void> => {
  const value = record.value
  switch (value.kind) {
    case 'region':
      await client.query({
        text: `
          insert into regions (id, name, created_at, updated_at)
          values ($1, $2, $3, $4)
          on conflict (id) do update set
            name = excluded.name,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at
        `,
        values: [record.targetId, value.name, value.createdAt, value.updatedAt],
      })
      return
    case 'settlement-type':
      await client.query({
        text: `
          insert into settlement_types (id, name, created_at, updated_at)
          values ($1, $2, $3, $4)
          on conflict (id) do update set
            name = excluded.name,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at
        `,
        values: [record.targetId, value.name, value.createdAt, value.updatedAt],
      })
      return
    case 'district':
      await client.query({
        text: `
          insert into territorial_districts (
            id, region_id, name, created_at, updated_at
          )
          values ($1, $2, $3, $4, $5)
          on conflict (id) do update set
            region_id = excluded.region_id,
            name = excluded.name,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at
        `,
        values: [
          record.targetId,
          value.regionId,
          value.name,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return
    case 'municipality':
      await client.query({
        text: `
          insert into municipalities (
            id,
            key,
            name,
            short_name,
            region_name,
            timezone,
            theme,
            default_feature_key,
            logto_organization_id,
            menu_enabled,
            is_test,
            created_at,
            updated_at
          )
          values ($1, $2, $3, $4, $5, $6, $7, $8, null, $9, false, $10, $11)
          on conflict (id) do update set
            key = excluded.key,
            name = excluded.name,
            short_name = excluded.short_name,
            region_name = excluded.region_name,
            timezone = excluded.timezone,
            theme = excluded.theme,
            default_feature_key = excluded.default_feature_key,
            menu_enabled = excluded.menu_enabled,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at
        `,
        values: [
          record.targetId,
          value.key,
          value.name,
          value.shortName,
          value.regionName,
          value.timezone,
          value.theme,
          value.defaultFeatureKey,
          value.menuEnabled,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return
    case 'domain':
      if (value.isPrimary) {
        await client.query({
          text: `
            update municipality_domains
            set is_primary = false, updated_at = $2
            where municipality_id = $1 and is_primary = true and id <> $3
          `,
          values: [value.municipalityId, value.updatedAt, record.targetId],
        })
      }
      await client.query({
        text: `
          insert into municipality_domains (
            id, municipality_id, hostname, is_primary, created_at, updated_at
          )
          values ($1, $2, $3, $4, $5, $6)
          on conflict (id) do update set
            municipality_id = excluded.municipality_id,
            hostname = excluded.hostname,
            is_primary = excluded.is_primary,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at
        `,
        values: [
          record.targetId,
          value.municipalityId,
          value.hostname,
          value.isPrimary,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return
    case 'branding':
      await client.query({
        text: `
          insert into municipality_branding (
            municipality_id,
            meta_title,
            meta_description,
            legacy_logo_source_path,
            legacy_share_image_source_path,
            created_at,
            updated_at
          )
          values ($1, $2, $3, $4, $5, $6, $7)
          on conflict (municipality_id) do update set
            meta_title = excluded.meta_title,
            meta_description = excluded.meta_description,
            legacy_logo_source_path = excluded.legacy_logo_source_path,
            legacy_share_image_source_path =
              excluded.legacy_share_image_source_path,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at
        `,
        values: [
          value.municipalityId,
          value.metaTitle,
          value.metaDescription,
          value.legacyLogoSourcePath,
          value.legacyShareImageSourcePath,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return
    case 'feature':
      await client.query({
        text: `
          insert into municipality_features (
            municipality_id,
            feature_key,
            enabled,
            navigation_enabled,
            navigation_order,
            admin_navigation_enabled,
            extended_navigation_enabled,
            extended_navigation_order,
            created_at,
            updated_at
          )
          values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          on conflict (municipality_id, feature_key) do update set
            enabled = excluded.enabled,
            navigation_enabled = excluded.navigation_enabled,
            navigation_order = excluded.navigation_order,
            admin_navigation_enabled = excluded.admin_navigation_enabled,
            extended_navigation_enabled = excluded.extended_navigation_enabled,
            extended_navigation_order = excluded.extended_navigation_order,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at
        `,
        values: [
          value.municipalityId,
          value.featureKey,
          value.enabled,
          value.navigationEnabled,
          value.navigationOrder,
          value.adminNavigationEnabled,
          value.extendedNavigationEnabled,
          value.extendedNavigationOrder,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return
    case 'legacy-route':
      await client.query({
        text: `
          insert into municipality_legacy_routes (
            id,
            municipality_id,
            feature_key,
            from_path,
            to_path,
            created_at,
            updated_at
          )
          values ($1, $2, $3, $4, $5, $6, $7)
          on conflict (id) do update set
            municipality_id = excluded.municipality_id,
            feature_key = excluded.feature_key,
            from_path = excluded.from_path,
            to_path = excluded.to_path,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at
        `,
        values: [
          record.targetId,
          value.municipalityId,
          value.featureKey,
          value.fromPath,
          value.toPath,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return
    case 'territorial-unit':
      await client.query({
        text: `
          insert into territorial_units (
            id,
            municipality_id,
            district_id,
            settlement_type_id,
            name,
            legacy_slug,
            area_square_kilometers,
            population,
            created_at,
            updated_at
          )
          values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
          on conflict (id) do update set
            municipality_id = excluded.municipality_id,
            district_id = excluded.district_id,
            settlement_type_id = excluded.settlement_type_id,
            name = excluded.name,
            legacy_slug = excluded.legacy_slug,
            area_square_kilometers = excluded.area_square_kilometers,
            population = excluded.population,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at
        `,
        values: [
          record.targetId,
          value.municipalityId,
          value.districtId,
          value.settlementTypeId,
          value.name,
          value.legacySlug,
          value.areaSquareKilometers,
          value.population,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return
    case 'municipality-geography':
      await client.query({
        text: `
          insert into municipality_geography (
            municipality_id,
            region_id,
            administrative_center_id,
            created_at,
            updated_at
          )
          values ($1, $2, $3, $4, $5)
          on conflict (municipality_id) do update set
            region_id = excluded.region_id,
            administrative_center_id = excluded.administrative_center_id,
            created_at = excluded.created_at,
            updated_at = excluded.updated_at
        `,
        values: [
          value.municipalityId,
          value.regionId,
          value.administrativeCenterId,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return
    default:
      return unreachable(value)
  }
}
