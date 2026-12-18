export type MunicipalityFeatureAssignment = {
  readonly featureKey: string
  readonly enabled: boolean
  readonly navigationOrder: number
  readonly revision: number
}

export type MunicipalityFeatureTogglePlan =
  | { readonly kind: 'feature-unavailable' }
  | { readonly kind: 'last-enabled-feature' }
  | { readonly kind: 'revision-conflict' }
  | { readonly kind: 'unchanged' }
  | {
      readonly kind: 'change'
      readonly defaultFeatureKey: string
      readonly navigationOrder: number
      readonly previousEnabled: boolean
      readonly previousRevision: number | null
      readonly revision: number
    }

/**
 * Plans one toggle without touching persistence. Disabled rows retain their
 * navigation settings; only a disabled default is moved to the next enabled
 * compiled feature.
 */
export const planMunicipalityFeatureToggle = (input: {
  readonly assignments: readonly MunicipalityFeatureAssignment[]
  readonly availableFeatureKeys: readonly string[]
  readonly defaultFeatureKey: string
  readonly featureKey: string
  readonly enabled: boolean
  readonly expectedRevision: number | null
}): MunicipalityFeatureTogglePlan => {
  if (!input.availableFeatureKeys.includes(input.featureKey)) {
    return { kind: 'feature-unavailable' }
  }

  const current = input.assignments.find(
    (assignment) => assignment.featureKey === input.featureKey,
  )
  if ((current?.revision ?? null) !== input.expectedRevision) {
    return { kind: 'revision-conflict' }
  }
  if ((current?.enabled ?? false) === input.enabled) {
    return { kind: 'unchanged' }
  }

  const availableKeys = new Set(input.availableFeatureKeys)
  const remainingEnabled = input.assignments
    .filter(
      (assignment) =>
        availableKeys.has(assignment.featureKey) &&
        assignment.enabled &&
        assignment.featureKey !== input.featureKey,
    )
    .sort(
      (left, right) =>
        left.navigationOrder - right.navigationOrder ||
        left.featureKey.localeCompare(right.featureKey),
    )
  if (!input.enabled && remainingEnabled.length === 0) {
    return { kind: 'last-enabled-feature' }
  }

  const currentDefaultRemainsEnabled = remainingEnabled.some(
    (assignment) => assignment.featureKey === input.defaultFeatureKey,
  )
  let defaultFeatureKey = input.defaultFeatureKey
  if (!currentDefaultRemainsEnabled) {
    defaultFeatureKey = input.enabled
      ? input.featureKey
      : (remainingEnabled[0]?.featureKey ?? input.featureKey)
  }

  const greatestNavigationOrder = input.assignments.reduce(
    (greatest, assignment) => Math.max(greatest, assignment.navigationOrder),
    -1,
  )
  return {
    kind: 'change',
    defaultFeatureKey,
    navigationOrder: current?.navigationOrder ?? greatestNavigationOrder + 1,
    previousEnabled: current?.enabled ?? false,
    previousRevision: current?.revision ?? null,
    revision: (current?.revision ?? 0) + 1,
  }
}
