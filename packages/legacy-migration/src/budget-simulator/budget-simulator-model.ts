import type { PreparedMigrationRecord } from '../migration-model'
import type { SupportedBudgetSimulatorSourceVersion } from './budget-simulator-version'

export type BudgetSimulatorMigrationValue = {
  readonly kind: 'budget-simulator-settings'
  readonly legacyRowId: string | null
  readonly providerPath: string | null
  readonly revision: 1
  readonly importedAt: string
}

export type BudgetSimulatorPlanRecord =
  PreparedMigrationRecord<BudgetSimulatorMigrationValue>

export type BudgetSimulatorIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'duplicate-source-identity'
    | 'invalid-provider-path'
    | 'multiple-source-rows'
    | 'provider-path-normalization-required'
    | 'source-has-no-settings-row'
    | 'unexpected-business-table'
    | 'abandoned-migration-residue'
  readonly entityType: 'Iframe' | 'SourceSchema'
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type BudgetSimulatorPlan = {
  readonly sourceVersion: SupportedBudgetSimulatorSourceVersion
  readonly featureEnabled: boolean
  readonly records: readonly [BudgetSimulatorPlanRecord]
  readonly issues: readonly BudgetSimulatorIssue[]
  readonly counts: {
    readonly sourceRows: number
    readonly selectedRows: number
    readonly configuredRows: number
  }
  readonly routes: readonly string[]
  readonly sourceInventoryChecksum: string
}

export type BudgetSimulatorExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}
