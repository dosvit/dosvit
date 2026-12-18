import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { createDeterministicTargetId } from '../migration-identity'
import type { MigrationManifest } from '../migration-manifest'
import type {
  JsonValue,
  MigrationReconciler,
  ReconciliationComparison,
} from '../migration-model'
import type { BudgetSimulatorPlan } from './budget-simulator-model'
import {
  budgetSimulatorExpectedTargetValue,
  readBudgetSimulatorTargetValue,
} from './budget-simulator-target-values'
import { assertBudgetSimulatorTenantIdentity } from './postgres-budget-simulator-target'

const compareValue = (
  name: string,
  expected: JsonValue,
  actual: JsonValue,
): readonly ReconciliationComparison[] => {
  const expectedChecksum = checksumJson(expected)
  const actualChecksum = checksumJson(actual)
  return [
    {
      name: `${name}-checksum`,
      expected: expectedChecksum,
      actual: actualChecksum,
      matches: expectedChecksum === actualChecksum,
    },
  ]
}

const migrationAuditComparisons = async (
  client: Client,
  manifest: MigrationManifest,
  scopeId: string,
): Promise<readonly ReconciliationComparison[]> => {
  const auditId = createDeterministicTargetId(manifest, {
    entityType: 'budget-simulator-migration-audit',
    legacyId: 'completed',
  })
  const rows = (
    await client.query<{
      readonly municipality_id: string
      readonly feature_key: string
      readonly action: string
      readonly target_id: string | null
    }>({
      text: `select municipality_id::text, feature_key, action, target_id
             from audit_events where id = $1`,
      values: [auditId],
    })
  ).rows
  const expected = [
    {
      municipality_id: manifest.municipalityId,
      feature_key: 'budget-simulator',
      action: 'budget-simulator.legacy-import.completed',
      target_id: scopeId,
    },
  ]
  return compareValue(
    'target-budget-simulator-completion-audit',
    expected as unknown as JsonValue,
    rows as unknown as JsonValue,
  )
}

export const createBudgetSimulatorPreviewReconciler = (
  plan: BudgetSimulatorPlan,
): MigrationReconciler => ({
  reconcile: async () => {
    const blockerCount = plan.issues.filter(
      ({ severity }) => severity === 'blocker',
    ).length
    const validCardinality = plan.counts.sourceRows <= 1
    return {
      verdict: 'preview',
      comparisons: [
        {
          name: 'source-iframe-cardinality',
          expected: 'zero-or-one',
          actual: plan.counts.sourceRows,
          matches: validCardinality,
        },
        {
          name: 'planned-settings-row-count',
          expected: 1,
          actual: plan.records.length,
          matches: plan.records.length === 1,
        },
        {
          name: 'unresolved-blocker-count',
          expected: 0,
          actual: blockerCount,
          matches: blockerCount === 0,
        },
      ],
    }
  },
})

export const createBudgetSimulatorApplyReconciler = (
  client: Client,
  manifest: MigrationManifest,
  plan: BudgetSimulatorPlan,
): MigrationReconciler => ({
  reconcile: async ({ scope }) => {
    await assertBudgetSimulatorTenantIdentity(client, scope.municipalityId)
    const expected = budgetSimulatorExpectedTargetValue(plan.records[0].value)
    const actual = await readBudgetSimulatorTargetValue(client)
    const fullCount = Number(
      (
        await client.query<{ readonly count: string }>(
          'select count(*)::text as count from budget_simulator_settings',
        )
      ).rows[0]?.count ?? '-1',
    )
    const comparisons: ReconciliationComparison[] = [
      {
        name: 'target-budget-simulator-settings-count',
        expected: 1,
        actual: fullCount,
        matches: fullCount === 1,
      },
      ...compareValue(
        'target-budget-simulator-settings',
        expected as unknown as JsonValue,
        actual as unknown as JsonValue,
      ),
      ...(await migrationAuditComparisons(client, manifest, scope.id)),
    ]
    return {
      verdict: comparisons.every(({ matches }) => matches)
        ? 'matched'
        : 'mismatched',
      comparisons,
    }
  },
})
