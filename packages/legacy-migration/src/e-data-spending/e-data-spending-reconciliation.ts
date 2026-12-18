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
import { normalizeEDataSpendingSourceDecimal } from './e-data-spending-decimal'
import type {
  EDataSpendingLegacyMigrationValue,
  EDataSpendingLegacyPlan,
  EDataSpendingLegacyPlanRecord,
} from './e-data-spending-model'
import { readEDataSpendingTargetValue } from './e-data-spending-target-values'
import {
  assertEDataSpendingTargetOwners,
  assertEDataSpendingTenantIdentity,
} from './postgres-e-data-spending-target'

type ExpectedRow = {
  readonly id: string
  readonly value: EDataSpendingLegacyMigrationValue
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
  plan: EDataSpendingLegacyPlan,
  kind: EDataSpendingLegacyMigrationValue['kind'],
): readonly ExpectedRow[] =>
  plan.records
    .filter(({ value }) => value.kind === kind)
    .map((record) => ({
      id: createDeterministicTargetId(manifest, record.identity),
      value: record.value,
    }))

const actualRows = async (
  client: Client,
  expected: readonly ExpectedRow[],
): Promise<readonly ExpectedRow[]> => {
  const rows: ExpectedRow[] = []
  for (const row of expected) {
    const value = await readEDataSpendingTargetValue(client, row.id, row.value)
    if (value) rows.push({ id: row.id, value })
  }
  return rows
}

const fullTableCount = async (
  client: Client,
  kind: EDataSpendingLegacyMigrationValue['kind'],
): Promise<number> => {
  const queryByKind = {
    settings: 'select count(*)::text as count from e_data_spending_settings',
    'import-run':
      'select count(*)::text as count from e_data_spending_import_runs',
    transaction:
      'select count(*)::text as count from e_data_spending_transactions',
    contract: 'select count(*)::text as count from e_data_spending_contracts',
  } as const satisfies Readonly<
    Record<EDataSpendingLegacyMigrationValue['kind'], string>
  >
  const count = (
    await client.query<{ readonly count: string }>(queryByKind[kind])
  ).rows[0]?.count
  return Number(count ?? '-1')
}

const expectedMappings = (
  manifest: MigrationManifest,
  records: readonly EDataSpendingLegacyPlanRecord[],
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

const expectedOwnerRows = (
  manifest: MigrationManifest,
  plan: EDataSpendingLegacyPlan,
  kind: 'transaction' | 'contract',
): readonly JsonValue[] =>
  plan.records
    .filter(
      (
        record,
      ): record is EDataSpendingLegacyPlanRecord & {
        readonly value: Extract<
          EDataSpendingLegacyMigrationValue,
          { kind: typeof kind }
        >
      } => record.value.kind === kind,
    )
    .flatMap((record) => {
      const recordId = createDeterministicTargetId(manifest, record.identity)
      return record.value.owners.map((owner) => ({
        record_id: recordId,
        kind: owner.kind,
        owner_id: owner.id,
        edrpou: owner.edrpou,
        title: owner.title,
        public_path: owner.publicPath,
        first_observed_at: record.value.firstFetchedAt,
        last_observed_at: record.value.lastSeenAt,
      }))
    }) as unknown as readonly JsonValue[]

const actualOwnerRows = async (
  client: Client,
  kind: 'transaction' | 'contract',
): Promise<readonly JsonValue[]> => {
  const table =
    kind === 'transaction'
      ? 'e_data_spending_transaction_owners'
      : 'e_data_spending_contract_owners'
  const recordColumn = kind === 'transaction' ? 'transaction_id' : 'contract_id'
  return (
    await client.query({
      text: `select ${recordColumn}::text as record_id, kind,
                    owner_id::text, edrpou, title, public_path,
                    to_char(first_observed_at at time zone 'UTC',
                            'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as first_observed_at,
                    to_char(last_observed_at at time zone 'UTC',
                            'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as last_observed_at
             from ${table}
             order by ${recordColumn}, kind, owner_id`,
    })
  ).rows as unknown as readonly JsonValue[]
}

const exactSumComparisons = async (
  client: Client,
  plan: EDataSpendingLegacyPlan,
): Promise<readonly ReconciliationComparison[]> => {
  const transactionRows = (
    await client.query<{ readonly currency: string; readonly amount: string }>(
      `select currency, sum(amount)::text as amount
       from e_data_spending_transactions group by currency order by currency`,
    )
  ).rows.map((row) => ({
    sourceKind: 'transaction' as const,
    currency: row.currency,
    amount: normalizeEDataSpendingSourceDecimal(row.amount),
  }))
  const contractRows = (
    await client.query<{ readonly currency: string; readonly amount: string }>(
      `select currency, sum(amount)::text as amount
       from e_data_spending_contracts group by currency order by currency`,
    )
  ).rows.map((row) => ({
    sourceKind: 'contract' as const,
    currency: row.currency,
    amount: normalizeEDataSpendingSourceDecimal(row.amount),
  }))
  const actual = [...transactionRows, ...contractRows].sort(
    (left, right) =>
      left.sourceKind.localeCompare(right.sourceKind) ||
      left.currency.localeCompare(right.currency),
  )
  return compareRows(
    'target-e-data-spending-exact-sum',
    plan.exactSums as unknown as readonly JsonValue[],
    actual as unknown as readonly JsonValue[],
  )
}

const migrationAuditComparisons = async (
  client: Client,
  manifest: MigrationManifest,
  scopeId: string,
): Promise<readonly ReconciliationComparison[]> => {
  const auditId = createDeterministicTargetId(manifest, {
    entityType: 'e-data-spending-migration-audit',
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
    feature_key: 'e-data-spending',
    action: 'e-data-spending.legacy-import.completed',
    target_id: scopeId,
  }
  return compareRows(
    'target-e-data-spending-completion-audit',
    [expected as unknown as JsonValue],
    rows as unknown as readonly JsonValue[],
  )
}

export const createEDataSpendingPreviewReconciler = (
  plan: EDataSpendingLegacyPlan,
): MigrationReconciler => ({
  reconcile: async () => {
    const transactionCount = plan.records.filter(
      ({ value }) => value.kind === 'transaction',
    ).length
    const contractCount = plan.records.filter(
      ({ value }) => value.kind === 'contract',
    ).length
    const blockerCount = plan.issues.filter(
      ({ severity }) => severity === 'blocker',
    ).length
    return {
      verdict: 'preview',
      comparisons: [
        {
          name: 'planned-settings-count',
          expected: 1,
          actual: plan.records.filter(({ value }) => value.kind === 'settings')
            .length,
          matches:
            plan.records.filter(({ value }) => value.kind === 'settings')
              .length === 1,
        },
        {
          name: 'planned-transaction-count',
          expected: plan.counts.transactions,
          actual: transactionCount,
          matches: plan.counts.transactions === transactionCount,
        },
        {
          name: 'planned-contract-count',
          expected: plan.counts.contracts,
          actual: contractCount,
          matches: plan.counts.contracts === contractCount,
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

export const createEDataSpendingApplyReconciler = (
  client: Client,
  manifest: MigrationManifest,
  plan: EDataSpendingLegacyPlan,
): MigrationReconciler => ({
  reconcile: async ({ scope }) => {
    await assertEDataSpendingTenantIdentity(client, scope.municipalityId)
    await assertEDataSpendingTargetOwners(client, plan)
    const comparisons: ReconciliationComparison[] = []
    for (const kind of [
      'settings',
      'import-run',
      'transaction',
      'contract',
    ] as const) {
      const expected = expectedRows(manifest, plan, kind)
      const actual = await actualRows(client, expected)
      comparisons.push(
        ...compareRows(
          `target-e-data-spending-${kind}`,
          expected as unknown as readonly JsonValue[],
          actual as unknown as readonly JsonValue[],
        ),
      )
      const fullCount = await fullTableCount(client, kind)
      comparisons.push({
        name: `target-e-data-spending-${kind}-full-table-count`,
        expected: expected.length,
        actual: fullCount,
        matches: expected.length === fullCount,
      })
    }
    for (const kind of ['transaction', 'contract'] as const) {
      comparisons.push(
        ...compareRows(
          `target-e-data-spending-${kind}-owner`,
          expectedOwnerRows(manifest, plan, kind),
          await actualOwnerRows(client, kind),
        ),
      )
    }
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
        'target-e-data-spending-mapping',
        expectedMappingRows as unknown as readonly JsonValue[],
        actualMappingRows as unknown as readonly JsonValue[],
      ),
    )
    const operationalResidue = (
      await client.query<{
        readonly checkpoints: string
        readonly rejections: string
      }>(`select
          (select count(*) from e_data_spending_import_checkpoints)::text as checkpoints,
          (select count(*) from e_data_spending_import_rejections)::text as rejections`)
    ).rows[0]
    comparisons.push(
      {
        name: 'target-e-data-spending-upstream-checkpoint-count',
        expected: 0,
        actual: Number(operationalResidue?.checkpoints ?? '-1'),
        matches: operationalResidue?.checkpoints === '0',
      },
      {
        name: 'target-e-data-spending-rejection-count',
        expected: 0,
        actual: Number(operationalResidue?.rejections ?? '-1'),
        matches: operationalResidue?.rejections === '0',
      },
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
