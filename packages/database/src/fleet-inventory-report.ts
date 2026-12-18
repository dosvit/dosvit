import type { Client } from 'pg'
import { z } from 'zod'

const databaseStatusSchema = z.enum([
  'provisioning',
  'ready',
  'failed',
  'disabled',
])

const sourceRowSchema = z.object({
  municipalityKey: z.string().min(1),
  isTest: z.boolean(),
  defaultFeatureKey: z.string().min(1),
  databaseStatus: databaseStatusSchema.nullable(),
  featureKey: z.string().min(1).nullable(),
  enabled: z.boolean().nullable(),
  navigationEnabled: z.boolean().nullable(),
  navigationOrder: z.number().int().nullable(),
  adminNavigationEnabled: z.boolean().nullable(),
  extendedNavigationEnabled: z.boolean().nullable(),
  extendedNavigationOrder: z.number().int().nullable(),
})

export type FleetInventorySourceRow = z.infer<typeof sourceRowSchema>

export type FleetInventoryReport = {
  readonly summary: {
    readonly municipalityCount: number
    readonly featureAssignmentCount: number
    readonly enabledFeatureAssignmentCount: number
    readonly disabledFeatureAssignmentCount: number
    readonly databaseStatusCounts: Readonly<
      Record<
        'provisioning' | 'ready' | 'failed' | 'disabled' | 'missing',
        number
      >
    >
  }
  readonly municipalities: readonly {
    readonly municipalityKey: string
    readonly isTest: boolean
    readonly defaultFeatureKey: string
    readonly databaseStatus:
      | 'provisioning'
      | 'ready'
      | 'failed'
      | 'disabled'
      | 'missing'
    readonly features: readonly {
      readonly featureKey: string
      readonly enabled: boolean
      readonly navigationEnabled: boolean
      readonly navigationOrder: number
      readonly adminNavigationEnabled: boolean
      readonly extendedNavigationEnabled: boolean
      readonly extendedNavigationOrder: number | null
    }[]
  }[]
}

type MutableMunicipality = {
  municipalityKey: string
  isTest: boolean
  defaultFeatureKey: string
  databaseStatus: FleetInventoryReport['municipalities'][number]['databaseStatus']
  features: Array<
    FleetInventoryReport['municipalities'][number]['features'][number]
  >
}

const featureFromRow = (
  row: FleetInventorySourceRow,
): MutableMunicipality['features'][number] | null => {
  if (row.featureKey === null) {
    return null
  }
  if (
    row.enabled === null ||
    row.navigationEnabled === null ||
    row.navigationOrder === null ||
    row.adminNavigationEnabled === null ||
    row.extendedNavigationEnabled === null
  ) {
    throw new Error('Platform feature inventory row is incomplete')
  }
  return {
    featureKey: row.featureKey,
    enabled: row.enabled,
    navigationEnabled: row.navigationEnabled,
    navigationOrder: row.navigationOrder,
    adminNavigationEnabled: row.adminNavigationEnabled,
    extendedNavigationEnabled: row.extendedNavigationEnabled,
    extendedNavigationOrder: row.extendedNavigationOrder,
  }
}

export const buildFleetInventoryReport = (
  input: readonly FleetInventorySourceRow[],
): FleetInventoryReport => {
  const byMunicipality = new Map<string, MutableMunicipality>()

  for (const rawRow of input) {
    const row = sourceRowSchema.parse(rawRow)
    const existing = byMunicipality.get(row.municipalityKey)
    const municipality = existing ?? {
      municipalityKey: row.municipalityKey,
      isTest: row.isTest,
      defaultFeatureKey: row.defaultFeatureKey,
      databaseStatus: row.databaseStatus ?? 'missing',
      features: [],
    }
    if (
      existing &&
      (existing.isTest !== row.isTest ||
        existing.defaultFeatureKey !== row.defaultFeatureKey ||
        existing.databaseStatus !== (row.databaseStatus ?? 'missing'))
    ) {
      throw new Error('Platform municipality inventory rows disagree')
    }
    const feature = featureFromRow(row)
    if (feature) {
      municipality.features.push(feature)
    }
    byMunicipality.set(row.municipalityKey, municipality)
  }

  const municipalities = [...byMunicipality.values()]
    .sort((left, right) =>
      left.municipalityKey.localeCompare(right.municipalityKey),
    )
    .map((municipality) => ({
      ...municipality,
      features: municipality.features.sort(
        (left, right) =>
          left.navigationOrder - right.navigationOrder ||
          left.featureKey.localeCompare(right.featureKey),
      ),
    }))
  const databaseStatusCounts = {
    provisioning: 0,
    ready: 0,
    failed: 0,
    disabled: 0,
    missing: 0,
  }
  let enabledFeatureAssignmentCount = 0
  let disabledFeatureAssignmentCount = 0
  for (const municipality of municipalities) {
    databaseStatusCounts[municipality.databaseStatus] += 1
    for (const feature of municipality.features) {
      if (feature.enabled) {
        enabledFeatureAssignmentCount += 1
      } else {
        disabledFeatureAssignmentCount += 1
      }
    }
  }

  return {
    summary: {
      municipalityCount: municipalities.length,
      featureAssignmentCount:
        enabledFeatureAssignmentCount + disabledFeatureAssignmentCount,
      enabledFeatureAssignmentCount,
      disabledFeatureAssignmentCount,
      databaseStatusCounts,
    },
    municipalities,
  }
}

export const readFleetInventoryReport = async (
  platform: Client,
): Promise<FleetInventoryReport> => {
  const result = await platform.query<FleetInventorySourceRow>(`
    select
      municipality.key as "municipalityKey",
      municipality.is_test as "isTest",
      municipality.default_feature_key as "defaultFeatureKey",
      database.status as "databaseStatus",
      feature.feature_key as "featureKey",
      feature.enabled,
      feature.navigation_enabled as "navigationEnabled",
      feature.navigation_order as "navigationOrder",
      feature.admin_navigation_enabled as "adminNavigationEnabled",
      feature.extended_navigation_enabled as "extendedNavigationEnabled",
      feature.extended_navigation_order as "extendedNavigationOrder"
    from municipalities municipality
    left join tenant_databases database
      on database.municipality_id = municipality.id
    left join municipality_features feature
      on feature.municipality_id = municipality.id
    order by municipality.key, feature.navigation_order, feature.feature_key
  `)
  return buildFleetInventoryReport(result.rows)
}
