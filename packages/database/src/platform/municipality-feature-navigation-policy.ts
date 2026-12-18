export type MunicipalityFeatureNavigationAssignment = {
  readonly featureKey: string
  readonly enabled: boolean
  readonly navigationEnabled: boolean
  readonly navigationOrder: number
  readonly adminNavigationEnabled: boolean
  readonly extendedNavigationEnabled: boolean
  readonly extendedNavigationOrder: number | null
  readonly revision: number
}

export type MunicipalityFeatureNavigationPlan =
  | { readonly kind: 'feature-unavailable' }
  | { readonly kind: 'disabled-feature-default' }
  | { readonly kind: 'revision-conflict' }
  | { readonly kind: 'unchanged' }
  | {
      readonly kind: 'change'
      readonly enabled: boolean
      readonly defaultFeatureKey: string
      readonly previousNavigationEnabled: boolean
      readonly previousNavigationOrder: number | null
      readonly previousAdminNavigationEnabled: boolean
      readonly previousExtendedNavigationEnabled: boolean
      readonly previousExtendedNavigationOrder: number | null
      readonly previousRevision: number | null
      readonly revision: number
    }

/**
 * Plans one municipality navigation edit without persistence. A missing
 * compiled assignment is treated as disabled so its dormant settings can be
 * stored, but it cannot become the municipality default until it is enabled.
 */
export const planMunicipalityFeatureNavigation = (input: {
  readonly assignments: readonly MunicipalityFeatureNavigationAssignment[]
  readonly availableFeatureKeys: readonly string[]
  readonly defaultFeatureKey: string
  readonly featureKey: string
  readonly navigationEnabled: boolean
  readonly navigationOrder: number
  readonly adminNavigationEnabled: boolean
  readonly extendedNavigationEnabled: boolean
  readonly extendedNavigationOrder: number | null
  readonly setAsDefault: boolean
  readonly expectedRevision: number | null
}): MunicipalityFeatureNavigationPlan => {
  if (!input.availableFeatureKeys.includes(input.featureKey)) {
    return { kind: 'feature-unavailable' }
  }

  const current = input.assignments.find(
    (assignment) => assignment.featureKey === input.featureKey,
  )
  if ((current?.revision ?? null) !== input.expectedRevision) {
    return { kind: 'revision-conflict' }
  }

  const enabled = current?.enabled ?? false
  if (input.setAsDefault && !enabled) {
    return { kind: 'disabled-feature-default' }
  }

  const defaultFeatureKey = input.setAsDefault
    ? input.featureKey
    : input.defaultFeatureKey
  const settingsUnchanged =
    current !== undefined &&
    current.navigationEnabled === input.navigationEnabled &&
    current.navigationOrder === input.navigationOrder &&
    current.adminNavigationEnabled === input.adminNavigationEnabled &&
    current.extendedNavigationEnabled === input.extendedNavigationEnabled &&
    current.extendedNavigationOrder === input.extendedNavigationOrder
  if (settingsUnchanged && defaultFeatureKey === input.defaultFeatureKey) {
    return { kind: 'unchanged' }
  }

  return {
    kind: 'change',
    enabled,
    defaultFeatureKey,
    previousNavigationEnabled: current?.navigationEnabled ?? false,
    previousNavigationOrder: current?.navigationOrder ?? null,
    previousAdminNavigationEnabled: current?.adminNavigationEnabled ?? false,
    previousExtendedNavigationEnabled:
      current?.extendedNavigationEnabled ?? false,
    previousExtendedNavigationOrder: current?.extendedNavigationOrder ?? null,
    previousRevision: current?.revision ?? null,
    revision: (current?.revision ?? 0) + 1,
  }
}
