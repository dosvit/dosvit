/**
 * Trusted shapes produced from the allowlisted columns in a legacy Core dump.
 *
 * The SQL reader is the only module allowed to see the raw dump. These types
 * deliberately have no signing key, analytics credential, contact, address,
 * or person-name fields, so those values cannot flow into plans or diagnostics.
 */

import type { JsonValue } from '../migration-model'

export type LegacyCoreMunicipality = {
  readonly legacyId: string
  readonly name: string
  readonly key: string
  readonly domains: readonly string[]
  readonly regionLegacyId: string
  readonly administrativeCenterLegacyId: string | null
  readonly logoSourcePath: string | null
  readonly shareImageSourcePath: string | null
  readonly metaTitle: string | null
  readonly metaDescription: string | null
  readonly createdAt: string | null
  readonly updatedAt: string | null
  readonly deletedAt: string | null
}

export type LegacyCoreSetting = {
  readonly legacyId: string
  readonly municipalityLegacyId: string
  readonly name: string
  readonly key: string
  readonly value: JsonValue
}

export type LegacyCoreModule = {
  readonly legacyId: string
  readonly name: string
  readonly version: string
}

export type LegacyCoreModuleLink = {
  readonly legacyId: string
  readonly moduleLegacyId: string
  readonly municipalityLegacyId: string
  readonly status:
    | 'active'
    | 'inactive'
    | 'fallback'
    | 'suspended'
    | 'installing'
  readonly favourite: boolean
  readonly slug: string
  readonly createdAt: string | null
  readonly updatedAt: string | null
  readonly deletedAt: string | null
}

export type LegacyCoreRegion = {
  readonly legacyId: string
  readonly name: string
  readonly createdAt: string | null
  readonly updatedAt: string | null
}

export type LegacyCoreSettlementType = LegacyCoreRegion

export type LegacyCoreDistrict = LegacyCoreRegion & {
  readonly regionLegacyId: string
}

export type LegacyCoreTerritorialUnit = {
  readonly legacyId: string
  readonly municipalityLegacyId: string
  readonly districtLegacyId: string
  readonly settlementTypeLegacyId: string
  readonly name: string
  readonly legacySlug: string
  readonly areaSquareKilometers: number | null
  readonly population: number | null
  readonly createdAt: string | null
  readonly updatedAt: string | null
}

export type LegacyCoreExport = {
  readonly municipalities: readonly LegacyCoreMunicipality[]
  readonly settings: readonly LegacyCoreSetting[]
  readonly modules: readonly LegacyCoreModule[]
  readonly moduleLinks: readonly LegacyCoreModuleLink[]
  readonly regions: readonly LegacyCoreRegion[]
  readonly settlementTypes: readonly LegacyCoreSettlementType[]
  readonly districts: readonly LegacyCoreDistrict[]
  readonly territorialUnits: readonly LegacyCoreTerritorialUnit[]
}

export type CoreShellException = {
  readonly domainHostnames?: readonly string[] | undefined
  readonly navigationSettingLegacyId?: string | undefined
  readonly administrativeCenter?:
    | { readonly decision: 'preserve' }
    | {
        readonly decision: 'replace'
        readonly territorialUnitLegacyId: string
      }
    | undefined
  readonly featureStates?:
    | Readonly<
        Record<
          string,
          | { readonly decision: 'disabled' }
          | {
              readonly decision: 'enabled'
              readonly sourceRecordLegacyId: string
            }
        >
      >
    | undefined
}

export type CoreShellExceptions = {
  readonly version: 1
  readonly municipalities: Readonly<Record<string, CoreShellException>>
}

export type CoreShellIssueCode =
  | 'invalid-domain'
  | 'conflicting-navigation'
  | 'cross-municipality-administrative-center'
  | 'transition-only-feature'

export type CoreShellIssue = {
  readonly code: CoreShellIssueCode
  readonly municipalityLegacyId: string
  readonly sourceRecordLegacyId: string | null
}

export type CoreShellMigrationValue =
  | {
      readonly kind: 'region'
      readonly name: string
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'settlement-type'
      readonly name: string
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'district'
      readonly regionId: string
      readonly name: string
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'municipality'
      readonly key: string
      readonly name: string
      readonly shortName: string
      readonly regionName: string
      readonly timezone: string
      readonly theme: string
      readonly defaultFeatureKey: string
      readonly menuEnabled: boolean
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'domain'
      readonly municipalityId: string
      readonly hostname: string
      readonly isPrimary: boolean
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'branding'
      readonly municipalityId: string
      readonly metaTitle: string | null
      readonly metaDescription: string | null
      readonly legacyLogoSourcePath: string | null
      readonly legacyShareImageSourcePath: string | null
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'feature'
      readonly municipalityId: string
      readonly featureKey: string
      readonly enabled: boolean
      readonly navigationEnabled: boolean
      readonly navigationOrder: number
      readonly adminNavigationEnabled: boolean
      readonly extendedNavigationEnabled: boolean
      readonly extendedNavigationOrder: number | null
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'legacy-route'
      readonly municipalityId: string
      readonly featureKey: string
      readonly fromPath: string
      readonly toPath: string
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'territorial-unit'
      readonly municipalityId: string
      readonly districtId: string
      readonly settlementTypeId: string
      readonly name: string
      readonly legacySlug: string
      readonly areaSquareKilometers: number | null
      readonly population: number | null
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'municipality-geography'
      readonly municipalityId: string
      readonly regionId: string
      readonly administrativeCenterId: string | null
      readonly createdAt: string
      readonly updatedAt: string
    }

export type CoreShellPlanRecord = {
  readonly identity: {
    readonly entityType: string
    readonly legacyId: string
  }
  readonly value: CoreShellMigrationValue
}

export type CoreShellPlan = {
  readonly records: readonly CoreShellPlanRecord[]
  readonly issues: readonly CoreShellIssue[]
  readonly counts: Readonly<Record<CoreShellMigrationValue['kind'], number>>
  readonly excluded: {
    readonly softDeletedMunicipalities: number
    readonly softDeletedModuleLinks: number
    readonly historicalModuleLinks: number
    readonly unsupportedSourceColumns: 'not-read'
  }
}
