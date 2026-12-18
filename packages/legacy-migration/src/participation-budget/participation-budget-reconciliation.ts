import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { createDeterministicTargetId } from '../migration-identity'
import type { MigrationManifest } from '../migration-manifest'
import type {
  JsonValue,
  MigrationReconciler,
  ReconciliationComparison,
} from '../migration-model'
import type { ParticipationBudgetPlan } from './participation-budget-model'
import {
  assertParticipationBudgetTenantIdentity,
  expectedParticipationBudgetTargetState,
  readParticipationBudgetTargetState,
} from './postgres-participation-budget-target'

const compareJson = (
  name: string,
  expected: JsonValue,
  actual: JsonValue,
): ReconciliationComparison => {
  const expectedChecksum = checksumJson(expected)
  const actualChecksum = checksumJson(actual)
  return {
    name,
    expected: expectedChecksum,
    actual: actualChecksum,
    matches: expectedChecksum === actualChecksum,
  }
}

export const createParticipationBudgetPreviewReconciler = (
  plan: ParticipationBudgetPlan,
): MigrationReconciler => ({
  reconcile: async () => {
    const blockers = plan.issues.filter(
      ({ severity }) => severity === 'blocker',
    )
    const comparisons: ReconciliationComparison[] = [
      {
        name: 'source-link-cardinality',
        expected: 'zero-or-one',
        actual: plan.counts.sourceLinks,
        matches: plan.counts.sourceLinks <= 1,
      },
      {
        name: 'atomic-import-bundle-count',
        expected: 1,
        actual: plan.records.length,
        matches: plan.records.length === 1,
      },
      {
        name: 'legacy-identity-mapping-count',
        expected: plan.counts.legacyRecords + 1,
        actual: plan.counts.mappings,
        matches: plan.counts.mappings === plan.counts.legacyRecords + 1,
      },
      {
        name: 'unresolved-blocker-count',
        expected: 0,
        actual: blockers.length,
        matches: blockers.length === 0,
      },
    ]
    return { verdict: 'preview' as const, comparisons }
  },
})

const rowCounts = async (
  client: Client,
  scopeId: string,
): Promise<Readonly<Record<string, number>>> => {
  const row = (
    await client.query<Readonly<Record<string, string>>>({
      text: `select
               (select count(*)::text from participation_budget_settings) as settings,
               (select count(*)::text from participation_budget_snapshots) as snapshots,
               (select count(*)::text from participation_budget_stages) as stages,
               (select count(*)::text from participation_budget_projects) as projects,
               (select count(*)::text from participation_budget_legacy_imports) as imports,
               (select count(*)::text from participation_budget_legacy_records) as records,
               (select count(*)::text from legacy_identity_mappings
                where scope_id = $1) as mappings,
               (select count(*)::text from audit_events
                where feature_key = 'participation-budget'
                  and action = 'participation-budget.legacy-import.completed'
                  and target_id = $1) as audits`,
      values: [scopeId],
    })
  ).rows[0]
  return Object.fromEntries(
    Object.entries(row ?? {}).map(([key, value]) => [key, Number(value)]),
  )
}

const providerStatus = (value: JsonValue): string => {
  if (
    typeof value === 'object' &&
    value !== null &&
    'status' in value &&
    typeof value.status === 'string'
  ) {
    return value.status
  }
  return 'invalid'
}

const auditComparison = async (
  client: Client,
  manifest: MigrationManifest,
  plan: ParticipationBudgetPlan,
  scopeId: string,
  manifestChecksum: string,
  extractedRecordCount: number,
  loadedRecordCount: number,
  sourceChecksum: string,
  targetChecksum: string,
): Promise<ReconciliationComparison> => {
  const auditId = createDeterministicTargetId(manifest, {
    entityType: 'participation-budget-migration-audit',
    legacyId: 'completed',
  })
  const actual = (
    await client.query<{
      readonly municipality_id: string
      readonly feature_key: string
      readonly action: string
      readonly target_id: string | null
      readonly details: unknown
    }>({
      text: `select municipality_id::text, feature_key, action, target_id,
                    details from audit_events where id = $1`,
      values: [auditId],
    })
  ).rows
  const value = plan.records[0].value
  const expected = [
    {
      municipality_id: manifest.municipalityId,
      feature_key: 'participation-budget',
      action: 'participation-budget.legacy-import.completed',
      target_id: scopeId,
      details: {
        scopeId,
        manifestChecksum,
        extractedRecordCount,
        loadedRecordCount,
        sourceChecksum,
        targetChecksum,
        featureEnabled: plan.featureEnabled,
        sourceCounts: {
          Link: plan.counts.sourceLinks,
          LinkChange: plan.counts.linkChanges,
          ProviderSnapshot: plan.counts.providerSnapshots,
          ProviderStage: plan.counts.providerStages,
          ProviderProject: plan.counts.providerProjects,
        },
        historyCoverage: {
          linkChanges: value.legacyImport.linkHistoryCoverage,
          providerSnapshots: value.legacyImport.providerSnapshotCoverage,
        },
        providerStatus: providerStatus(value.legacyImport.providerState),
      },
    },
  ]
  return compareJson(
    'target-participation-budget-completion-audit',
    expected as unknown as JsonValue,
    actual as unknown as JsonValue,
  )
}

export const createParticipationBudgetApplyReconciler = (
  client: Client,
  manifest: MigrationManifest,
  plan: ParticipationBudgetPlan,
): MigrationReconciler => ({
  reconcile: async ({ scope, evidence }) => {
    await assertParticipationBudgetTenantIdentity(client, scope.municipalityId)
    const value = plan.records[0].value
    const expected = expectedParticipationBudgetTargetState(value)
    const actual = await readParticipationBudgetTargetState(client, value)
    const actualCounts = await rowCounts(client, scope.id)
    const expectedCounts = {
      settings: 1,
      snapshots: plan.counts.materializedSnapshots,
      stages: plan.counts.materializedStages,
      projects: plan.counts.materializedProjects,
      imports: 1,
      records: plan.counts.legacyRecords,
      mappings: plan.counts.mappings,
      audits: 1,
    }
    const comparisons: ReconciliationComparison[] = [
      compareJson(
        'target-participation-budget-row-counts',
        expectedCounts as unknown as JsonValue,
        actualCounts as unknown as JsonValue,
      ),
      compareJson(
        'target-participation-budget-settings',
        expected.settings as unknown as JsonValue,
        actual.settings as unknown as JsonValue,
      ),
      compareJson(
        'target-participation-budget-current-snapshot',
        expected.currentSnapshot as unknown as JsonValue,
        actual.currentSnapshot as unknown as JsonValue,
      ),
      compareJson(
        'target-participation-budget-legacy-import',
        expected.legacyImport as unknown as JsonValue,
        actual.legacyImport as unknown as JsonValue,
      ),
      compareJson(
        'target-participation-budget-legacy-records',
        expected.legacyRecords as unknown as JsonValue,
        actual.legacyRecords as unknown as JsonValue,
      ),
      compareJson(
        'target-participation-budget-identity-mappings',
        expected.mappings as unknown as JsonValue,
        actual.mappings as unknown as JsonValue,
      ),
      await auditComparison(
        client,
        manifest,
        plan,
        scope.id,
        scope.manifestChecksum,
        evidence.extractedRecordCount,
        evidence.loadedRecordCount,
        evidence.sourceChecksum,
        evidence.targetChecksum,
      ),
    ]
    return {
      verdict: comparisons.every(({ matches }) => matches)
        ? 'matched'
        : 'mismatched',
      comparisons,
    }
  },
})
