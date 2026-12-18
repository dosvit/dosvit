import type { BudgetSimulatorTestFixture } from '@dosvit/budget-simulator/server/test-fixture'

import { assertCanonicalRows } from './seed-verification'
import type { budgetSimulatorSettings } from './tenant/schema'

type SelectRow<Table extends { readonly $inferSelect: unknown }> =
  Table['$inferSelect']

export type BudgetSimulatorSeedRows = {
  readonly settings: readonly SelectRow<typeof budgetSimulatorSettings>[]
}

export const assertBudgetSimulatorSeed = (input: {
  readonly fixture: BudgetSimulatorTestFixture
  readonly rows: BudgetSimulatorSeedRows
  readonly seededAt: Date
}): void => {
  const { fixture, rows, seededAt } = input
  assertCanonicalRows('Budget Simulator', 'settings', rows.settings, [
    {
      key: 'default',
      providerPath: fixture.settings.providerPath,
      revision: fixture.settings.revision,
      createdAt: seededAt.toISOString(),
      updatedAt: fixture.settings.updatedAt,
    },
  ])
}
