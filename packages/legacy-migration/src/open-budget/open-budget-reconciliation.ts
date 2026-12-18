import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import {
  createDeterministicTargetId,
  createLegacyMappingKey,
} from '../migration-identity'
import {
  createMigrationScope,
  type MigrationManifest,
} from '../migration-manifest'
import type {
  JsonValue,
  MigrationReconciler,
  ReconciliationComparison,
} from '../migration-model'
import { normalizeOpenBudgetDecimal } from './open-budget-decimal'
import type {
  OpenBudgetMigrationValue,
  OpenBudgetObjectTransferReport,
  OpenBudgetPlan,
  OpenBudgetPlanRecord,
} from './open-budget-model'
import {
  inspectOpenBudgetTargetObjects,
  type OpenBudgetTargetObjectCopier,
} from './open-budget-object-transfer'
import { readOpenBudgetTargetValue } from './open-budget-target-values'
import {
  assertOpenBudgetTargetReferences,
  assertOpenBudgetTenantIdentity,
} from './postgres-open-budget-target'

type ExpectedRow = {
  readonly id: string
  readonly value: OpenBudgetMigrationValue
}

const checksumRows = (rows: readonly JsonValue[]): string =>
  checksumJson(rows.map(checksumJson).sort())

const compareRows = (
  name: string,
  expected: readonly JsonValue[],
  actual: readonly JsonValue[],
): readonly ReconciliationComparison[] => {
  const expectedChecksum = checksumRows(expected)
  const actualChecksum = checksumRows(actual)
  return [
    {
      name: `${name}-count`,
      expected: expected.length,
      actual: actual.length,
      matches: expected.length === actual.length,
    },
    {
      name: `${name}-checksum`,
      expected: expectedChecksum,
      actual: actualChecksum,
      matches: expectedChecksum === actualChecksum,
    },
  ]
}

const expectedRows = (
  manifest: MigrationManifest,
  plan: OpenBudgetPlan,
  kind: OpenBudgetMigrationValue['kind'],
): readonly ExpectedRow[] =>
  plan.records
    .filter(({ value }) => value.kind === kind)
    .map((record) => ({
      id: createDeterministicTargetId(manifest, record.identity),
      value: record.value,
    }))

const readExpectedRows = async (
  client: Client,
  expected: readonly ExpectedRow[],
): Promise<readonly ExpectedRow[]> => {
  const rows: ExpectedRow[] = []
  for (const row of expected) {
    const value = await readOpenBudgetTargetValue(client, row.id, row.value)
    if (value) {
      rows.push({ id: row.id, value })
    }
  }
  return rows
}

const targetKindCount = async (
  client: Client,
  kind: OpenBudgetMigrationValue['kind'],
): Promise<number> => {
  const queryByKind = {
    settings: 'select count(*)::text as count from open_budget_settings',
    classifier: 'select count(*)::text as count from open_budget_classifiers',
    entry: 'select count(*)::text as count from open_budget_entries',
    period: 'select count(*)::text as count from open_budget_periods',
    value: 'select count(*)::text as count from open_budget_values',
    'stored-object': `select count(*)::text as count
       from open_budget_attachments attachment
       join stored_objects object on object.id = attachment.stored_object_id
       where object.owner_feature = 'open-budget'`,
  } as const satisfies Readonly<
    Record<OpenBudgetMigrationValue['kind'], string>
  >
  const count = (
    await client.query<{ readonly count: string }>(queryByKind[kind])
  ).rows[0]?.count
  return Number(count ?? '-1')
}

const expectedMappings = (
  manifest: MigrationManifest,
  records: readonly OpenBudgetPlanRecord[],
) => {
  const scope = createMigrationScope(manifest)
  return records.map((record) => ({
    mapping_key: createLegacyMappingKey(manifest, record.identity),
    scope_id: scope.id,
    target_id: createDeterministicTargetId(manifest, record.identity),
    entity_type: record.identity.entityType,
    legacy_id: record.identity.legacyId,
  }))
}

const objectComparisons = (
  plan: OpenBudgetPlan,
  transfer: OpenBudgetObjectTransferReport,
): readonly ReconciliationComparison[] => {
  const expected = plan.objects
    .map((object) => ({
      objectId: object.target.objectId,
      byteSize: object.source.byteSize,
      sha256: object.source.sha256,
    }))
    .sort((left, right) => left.objectId.localeCompare(right.objectId))
  const actual = [...transfer.objects].sort((left, right) =>
    left.objectId.localeCompare(right.objectId),
  )
  return [
    {
      name: 'verified-open-budget-object-count',
      expected: expected.length,
      actual: actual.length,
      matches: expected.length === actual.length,
    },
    {
      name: 'verified-open-budget-object-checksum',
      expected: checksumJson(expected as unknown as JsonValue),
      actual: checksumJson(actual as unknown as JsonValue),
      matches:
        checksumJson(expected as unknown as JsonValue) ===
        checksumJson(actual as unknown as JsonValue),
    },
    {
      name: 'verified-open-budget-byte-count',
      expected: expected.reduce((sum, object) => sum + object.byteSize, 0),
      actual: actual.reduce((sum, object) => sum + object.byteSize, 0),
      matches:
        expected.reduce((sum, object) => sum + object.byteSize, 0) ===
        actual.reduce((sum, object) => sum + object.byteSize, 0),
    },
  ]
}

const exactSumComparisons = async (
  client: Client,
  plan: OpenBudgetPlan,
): Promise<readonly ReconciliationComparison[]> => {
  const rows = (
    await client.query<{
      readonly classifier_type: 'income' | 'expenditure'
      readonly year: number
      readonly quarter: number
      readonly plan: string
      readonly fact: string
    }>(`select classifier.type as classifier_type, period.year, period.quarter,
               sum(value.plan)::text as plan, sum(value.fact)::text as fact
        from open_budget_values value
        join open_budget_periods period on period.id = value.period_id
        join open_budget_entries entry on entry.id = value.entry_id
        join open_budget_classifiers classifier on classifier.id = entry.classifier_id
        group by classifier.type, period.year, period.quarter
        order by period.year, period.quarter, classifier.type`)
  ).rows.map((row) => ({
    classifierType: row.classifier_type,
    year: row.year,
    quarter: row.quarter,
    plan: normalizeOpenBudgetDecimal(row.plan),
    fact: normalizeOpenBudgetDecimal(row.fact),
  }))
  return compareRows(
    'target-open-budget-exact-sum',
    plan.exactSums as unknown as readonly JsonValue[],
    rows as unknown as readonly JsonValue[],
  )
}

const migrationAuditComparisons = async (
  client: Client,
  manifest: MigrationManifest,
  scopeId: string,
): Promise<readonly ReconciliationComparison[]> => {
  const auditId = createDeterministicTargetId(manifest, {
    entityType: 'open-budget-migration-audit',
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
  const expected = {
    municipality_id: manifest.municipalityId,
    feature_key: 'open-budget',
    action: 'open-budget.legacy-import.completed',
    target_id: scopeId,
  }
  return compareRows(
    'target-open-budget-completion-audit',
    [expected as unknown as JsonValue],
    rows as unknown as readonly JsonValue[],
  )
}

export const createOpenBudgetPreviewReconciler = (
  plan: OpenBudgetPlan,
  transfer: OpenBudgetObjectTransferReport,
): MigrationReconciler => ({
  reconcile: async () => {
    const blockerCount = plan.issues.filter(
      ({ severity }) => severity === 'blocker',
    ).length
    const comparisons: ReconciliationComparison[] = [
      {
        name: 'planned-settings-count',
        expected: 1,
        actual: plan.counts.settings,
        matches: plan.counts.settings === 1,
      },
      {
        name: 'planned-classifier-count',
        expected: plan.counts.classifiers,
        actual: plan.records.filter(({ value }) => value.kind === 'classifier')
          .length,
        matches:
          plan.counts.classifiers ===
          plan.records.filter(({ value }) => value.kind === 'classifier')
            .length,
      },
      {
        name: 'planned-value-count',
        expected: plan.counts.values,
        actual: plan.records.filter(({ value }) => value.kind === 'value')
          .length,
        matches:
          plan.counts.values ===
          plan.records.filter(({ value }) => value.kind === 'value').length,
      },
      {
        name: 'unresolved-blocker-count',
        expected: 0,
        actual: blockerCount,
        matches: blockerCount === 0,
      },
      ...objectComparisons(plan, transfer),
    ]
    return { verdict: 'preview', comparisons }
  },
})

export const createOpenBudgetApplyReconciler = (
  client: Client,
  manifest: MigrationManifest,
  plan: OpenBudgetPlan,
  transfer: OpenBudgetObjectTransferReport,
  copier?: OpenBudgetTargetObjectCopier | undefined,
): MigrationReconciler => ({
  reconcile: async ({ scope }) => {
    await assertOpenBudgetTenantIdentity(client, scope.municipalityId)
    await assertOpenBudgetTargetReferences(client, plan)
    const targetTransfer = await inspectOpenBudgetTargetObjects({
      objects: plan.objects,
      transfer,
      ...(copier ? { copier } : {}),
    })
    const comparisons: ReconciliationComparison[] = []
    for (const kind of [
      'settings',
      'classifier',
      'entry',
      'period',
      'value',
      'stored-object',
    ] as const) {
      const expected = expectedRows(manifest, plan, kind)
      const actual = await readExpectedRows(client, expected)
      comparisons.push(
        ...compareRows(
          `target-open-budget-${kind}`,
          expected as unknown as readonly JsonValue[],
          actual as unknown as readonly JsonValue[],
        ),
      )
      const fullCount = await targetKindCount(client, kind)
      comparisons.push({
        name: `target-open-budget-${kind}-full-table-count`,
        expected: expected.length,
        actual: fullCount,
        matches: expected.length === fullCount,
      })
    }

    const projectionCount = Number(
      (
        await client.query<{ readonly count: string }>(
          'select count(*)::text as count from open_budget_official_projections',
        )
      ).rows[0]?.count ?? '-1',
    )
    comparisons.push({
      name: 'target-open-budget-official-projection-full-table-count',
      expected: 0,
      actual: projectionCount,
      matches: projectionCount === 0,
    })

    const expectedMappingRows = expectedMappings(manifest, plan.records)
    const actualMappingRows = (
      await client.query({
        text: `select mapping_key, scope_id, target_id::text, entity_type,
                      legacy_id
               from legacy_identity_mappings where scope_id = $1`,
        values: [scope.id],
      })
    ).rows
    comparisons.push(
      ...compareRows(
        'target-open-budget-mapping',
        expectedMappingRows as unknown as readonly JsonValue[],
        actualMappingRows as unknown as readonly JsonValue[],
      ),
      ...objectComparisons(plan, targetTransfer),
      ...(await exactSumComparisons(client, plan)),
      ...(await migrationAuditComparisons(client, manifest, scope.id)),
    )
    return {
      verdict: comparisons.every(({ matches }) => matches)
        ? 'matched'
        : 'mismatched',
      comparisons,
    }
  },
})
