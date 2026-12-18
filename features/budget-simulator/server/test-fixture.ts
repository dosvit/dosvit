import type { BudgetSimulatorRepositorySeed } from './repository'

export type BudgetSimulatorTestFixture = BudgetSimulatorRepositorySeed & {
  readonly featureEnabled: boolean
  readonly scenario: 'rich' | 'sparse' | 'disabled-retained'
}

const configurations = {
  '00000000-0000-4000-8000-000000000001': {
    featureEnabled: true,
    scenario: 'rich',
    providerPath: 'fictional-test-hromada',
    revision: 2,
  },
  '00000000-0000-4000-8000-000000000101': {
    featureEnabled: true,
    scenario: 'sparse',
    providerPath: null,
    revision: 1,
  },
  '00000000-0000-4000-8000-000000000201': {
    featureEnabled: false,
    scenario: 'disabled-retained',
    providerPath: 'fictional-obrii-archive',
    revision: 1,
  },
} as const satisfies Readonly<
  Record<
    string,
    {
      readonly featureEnabled: boolean
      readonly scenario: BudgetSimulatorTestFixture['scenario']
      readonly providerPath: string | null
      readonly revision: number
    }
  >
>

export const createBudgetSimulatorTestFixture = (
  municipalityId: string,
  seededAt: Date,
): BudgetSimulatorTestFixture => {
  const configuration =
    configurations[municipalityId as keyof typeof configurations]
  if (!configuration) {
    throw new Error(
      `No Budget Simulator test fixture is defined for ${municipalityId}.`,
    )
  }
  return {
    municipalityId,
    featureEnabled: configuration.featureEnabled,
    scenario: configuration.scenario,
    settings: {
      providerPath: configuration.providerPath,
      revision: configuration.revision,
      updatedAt: seededAt.toISOString(),
    },
  }
}
