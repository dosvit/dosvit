import { BudgetSimulatorImportError } from './budget-simulator-error'

export const budgetSimulatorLegacyVersions = [
  '0.0.1-beta.1',
  '0.0.1-beta.2',
  '0.0.1-beta.3',
  '0.0.1-beta.4',
  '0.0.1-beta.5',
  '0.0.1-beta.6',
  '0.0.1-beta.7',
  '0.0.1-beta.8',
  '0.0.2-beta.1',
  '0.0.2-beta.2',
  '0.0.2-beta.3',
  '0.0.2-beta.4',
] as const

export type BudgetSimulatorLegacyVersion =
  (typeof budgetSimulatorLegacyVersions)[number]
export type SupportedBudgetSimulatorSourceVersion = '0.0.2-beta.4'

export type BudgetSimulatorVersionDisposition = {
  readonly version: BudgetSimulatorLegacyVersion
  readonly schemaFamily: 'legacy-unique-id' | 'serving-primary-id'
  readonly applySupported: boolean
  readonly reason: string
}

const unsupported = (
  version: Exclude<
    BudgetSimulatorLegacyVersion,
    SupportedBudgetSimulatorSourceVersion
  >,
  schemaFamily: BudgetSimulatorVersionDisposition['schemaFamily'],
  reason: string,
): BudgetSimulatorVersionDisposition => ({
  version,
  schemaFamily,
  applySupported: false,
  reason,
})

/**
 * Every checked-in tag is explicit. Only beta.4 is authoritative for the 36
 * current installations; beta.3 rows in Core are predecessor/fallback
 * history and must never be loaded as a second application database.
 */
export const budgetSimulatorVersionDispositions = [
  unsupported(
    '0.0.1-beta.1',
    'legacy-unique-id',
    'No current municipality serves the initial release.',
  ),
  unsupported(
    '0.0.1-beta.2',
    'legacy-unique-id',
    'No current municipality serves this build-only release.',
  ),
  unsupported(
    '0.0.1-beta.3',
    'legacy-unique-id',
    'No current municipality serves this toolkit release.',
  ),
  unsupported(
    '0.0.1-beta.4',
    'legacy-unique-id',
    'No current municipality serves this permission-metadata release.',
  ),
  unsupported(
    '0.0.1-beta.5',
    'legacy-unique-id',
    'No current municipality serves this generated-schema release.',
  ),
  unsupported(
    '0.0.1-beta.6',
    'legacy-unique-id',
    'No current municipality serves this dependency release.',
  ),
  unsupported(
    '0.0.1-beta.7',
    'legacy-unique-id',
    'No current municipality serves this administration release.',
  ),
  unsupported(
    '0.0.1-beta.8',
    'legacy-unique-id',
    'No current municipality serves this final legacy-ID release.',
  ),
  unsupported(
    '0.0.2-beta.1',
    'serving-primary-id',
    'No current municipality serves this primary-key release.',
  ),
  unsupported(
    '0.0.2-beta.2',
    'serving-primary-id',
    'No current municipality serves this dependency release.',
  ),
  unsupported(
    '0.0.2-beta.3',
    'serving-primary-id',
    'Core uses beta.3 only as fallback history; it is not authoritative.',
  ),
  {
    version: '0.0.2-beta.4',
    schemaFamily: 'serving-primary-id',
    applySupported: true,
    reason:
      'All 36 current logical installations use the reviewed beta.4 schema.',
  },
] as const satisfies readonly BudgetSimulatorVersionDisposition[]

export const selectBudgetSimulatorSourceAdapter = (
  version: string,
): SupportedBudgetSimulatorSourceVersion => {
  if (version === '0.0.2-beta.4') {
    return version
  }

  const disposition = budgetSimulatorVersionDispositions.find(
    (candidate) => candidate.version === version,
  )
  if (disposition) {
    throw new BudgetSimulatorImportError(
      'BUDGET_SIMULATOR_SOURCE_VERSION_REQUIRES_REVIEW',
      `Budget Simulator ${version} is not apply-supported: ${disposition.reason}`,
    )
  }
  throw new BudgetSimulatorImportError(
    'BUDGET_SIMULATOR_SOURCE_VERSION_UNKNOWN',
    `Budget Simulator source version ${version} is not recognized`,
  )
}
