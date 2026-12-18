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
import type {
  EconomicProfileMigrationValue,
  EconomicProfileObjectTransferReport,
  EconomicProfilePlan,
} from './economic-profile-model'
import {
  type EconomicProfileTargetObjectCopier,
  inspectEconomicProfileTargetObjects,
} from './economic-profile-object-transfer'
import {
  assertEconomicProfileTenantIdentity,
  readEconomicProfileTargetValue,
} from './postgres-economic-profile-target'

type TargetRow = {
  readonly id: string
  readonly value: EconomicProfileMigrationValue
}

type MappingRow = {
  readonly mapping_key: string
  readonly scope_id: string
  readonly target_id: string
  readonly entity_type: string
  readonly legacy_id: string
}

type CompletionAuditRow = {
  readonly municipality_id: string
  readonly actor_type: string
  readonly system_actor: string | null
  readonly request_id: string | null
  readonly feature_key: string
  readonly action: string
  readonly target_type: string | null
  readonly target_id: string | null
  readonly details: JsonValue
}

const checksumRows = (rows: readonly JsonValue[]): string =>
  checksumJson(rows.map(checksumJson).sort())

const compareRows = (
  name: string,
  expected: readonly JsonValue[],
  actual: readonly JsonValue[],
): readonly ReconciliationComparison[] => [
  {
    name: `${name}-count`,
    expected: expected.length,
    actual: actual.length,
    matches: expected.length === actual.length,
  },
  {
    name: `${name}-checksum`,
    expected: checksumRows(expected),
    actual: checksumRows(actual),
    matches: checksumRows(expected) === checksumRows(actual),
  },
]

const expectedRows = (
  manifest: MigrationManifest,
  plan: EconomicProfilePlan,
  kind: EconomicProfileMigrationValue['kind'],
): readonly TargetRow[] =>
  plan.records
    .filter(({ value }) => value.kind === kind)
    .map((planned) => ({
      id: createDeterministicTargetId(manifest, planned.identity),
      value: planned.value,
    }))

const readTargetRows = async (
  client: Client,
  expected: readonly TargetRow[],
): Promise<readonly TargetRow[]> => {
  const rows: TargetRow[] = []
  for (const row of expected) {
    const value = await readEconomicProfileTargetValue(
      client,
      row.id,
      row.value,
    )
    if (value) {
      rows.push({ id: row.id, value })
    }
  }
  return rows
}

const expectedMappings = (
  manifest: MigrationManifest,
  plan: EconomicProfilePlan,
): readonly MappingRow[] => {
  const scope = createMigrationScope(manifest)
  return plan.records.map((planned) => ({
    mapping_key: createLegacyMappingKey(manifest, planned.identity),
    scope_id: scope.id,
    target_id: createDeterministicTargetId(manifest, planned.identity),
    entity_type: planned.identity.entityType,
    legacy_id: planned.identity.legacyId,
  }))
}

const objectComparisons = (
  plan: EconomicProfilePlan,
  transfer: EconomicProfileObjectTransferReport,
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
      name: 'asset-source-object-count',
      expected: expected.length,
      actual: transfer.verified,
      matches: expected.length === transfer.verified,
    },
    {
      name: 'asset-target-object-count',
      expected: expected.length,
      actual: actual.length,
      matches: expected.length === actual.length,
    },
    {
      name: 'asset-target-object-checksum',
      expected: checksumJson(expected),
      actual: checksumJson(actual),
      matches: checksumJson(expected) === checksumJson(actual),
    },
  ]
}

const previewComparisons = (
  plan: EconomicProfilePlan,
  transfer: EconomicProfileObjectTransferReport,
): readonly ReconciliationComparison[] => [
  {
    name: 'planned-section-count',
    expected: 12,
    actual: plan.records.filter(({ value }) => value.kind === 'section').length,
    matches:
      plan.records.filter(({ value }) => value.kind === 'section').length ===
      12,
  },
  {
    name: 'planned-asset-count',
    expected: plan.counts.assets,
    actual: plan.records.filter(({ value }) => value.kind === 'asset').length,
    matches:
      plan.counts.assets ===
      plan.records.filter(({ value }) => value.kind === 'asset').length,
  },
  {
    name: 'unresolved-blocker-count',
    expected: 0,
    actual: plan.issues.filter(({ severity }) => severity === 'blocker').length,
    matches: !plan.issues.some(({ severity }) => severity === 'blocker'),
  },
  ...objectComparisons(plan, transfer),
]

export const createEconomicProfilePreviewReconciler = (
  plan: EconomicProfilePlan,
  transfer: EconomicProfileObjectTransferReport,
): MigrationReconciler => ({
  reconcile: async () => ({
    verdict: 'preview',
    comparisons: previewComparisons(plan, transfer),
  }),
})

const targetTotalCount = async (
  client: Client,
  kind: EconomicProfileMigrationValue['kind'],
): Promise<number> => {
  const table =
    kind === 'section'
      ? 'economic_profile_sections'
      : kind === 'asset'
        ? 'economic_profile_assets'
        : 'stored_objects'
  const predicate =
    kind === 'stored-object' ? " where owner_feature = 'economic-profile'" : ''
  const row = (
    await client.query<{ readonly count: string }>(
      `select count(*)::text as count from ${table}${predicate}`,
    )
  ).rows[0]
  return Number(row?.count ?? 0)
}

export const createEconomicProfileApplyReconciler = (
  client: Client,
  manifest: MigrationManifest,
  plan: EconomicProfilePlan,
  transfer: EconomicProfileObjectTransferReport,
  copier?: EconomicProfileTargetObjectCopier | undefined,
): MigrationReconciler => ({
  reconcile: async ({ scope, evidence }) => {
    await assertEconomicProfileTenantIdentity(client, scope.municipalityId)
    const targetTransfer = await inspectEconomicProfileTargetObjects({
      objects: plan.objects,
      copier,
      transfer,
    })
    const comparisons: ReconciliationComparison[] = [
      {
        name: 'loaded-plan-record-count',
        expected: plan.records.length,
        actual: evidence.loadedRecordCount,
        matches: plan.records.length === evidence.loadedRecordCount,
      },
      {
        name: 'source-exception-count',
        expected: plan.counts.exceptions,
        actual: plan.issues.filter(({ code }) => code === 'source-exception')
          .length,
        matches:
          plan.counts.exceptions ===
          plan.issues.filter(({ code }) => code === 'source-exception').length,
      },
      ...objectComparisons(plan, targetTransfer),
    ]
    for (const kind of ['section', 'stored-object', 'asset'] as const) {
      const expected = expectedRows(manifest, plan, kind)
      const actual = await readTargetRows(client, expected)
      comparisons.push(
        ...compareRows(
          `target-economic-profile-${kind}`,
          expected as unknown as readonly JsonValue[],
          actual as unknown as readonly JsonValue[],
        ),
      )
      const total = await targetTotalCount(client, kind)
      comparisons.push({
        name: `target-economic-profile-${kind}-exact-total`,
        expected: expected.length,
        actual: total,
        matches: expected.length === total,
      })
    }

    const expectedMappingRows = expectedMappings(manifest, plan)
    const actualMappingRows = (
      await client.query<MappingRow>({
        text: `select mapping_key, scope_id, target_id::text, entity_type,
                      legacy_id
               from legacy_identity_mappings where scope_id = $1
               order by mapping_key`,
        values: [scope.id],
      })
    ).rows
    comparisons.push(
      ...compareRows(
        'target-economic-profile-mapping',
        expectedMappingRows as unknown as readonly JsonValue[],
        actualMappingRows as unknown as readonly JsonValue[],
      ),
    )

    const auditEventId = createDeterministicTargetId(manifest, {
      entityType: 'economic-profile-migration-audit',
      legacyId: 'completed',
    })
    const expectedAudit = [
      {
        municipality_id: scope.municipalityId,
        actor_type: 'system',
        system_actor: 'legacy-migration',
        request_id: `legacy-economic-profile:${scope.manifestChecksum.slice(0, 20)}`,
        feature_key: 'economic-profile',
        action: 'economic-profile.legacy-import.completed',
        target_type: 'migration-scope',
        target_id: scope.id,
        details: {
          scopeId: scope.id,
          manifestChecksum: scope.manifestChecksum,
          extractedRecordCount: evidence.extractedRecordCount,
          loadedRecordCount: evidence.loadedRecordCount,
          sourceChecksum: evidence.sourceChecksum,
          targetChecksum: evidence.targetChecksum,
          featureEnabled: plan.featureEnabled,
          sourceManifests: plan.sourceManifests,
        },
      },
    ]
    const actualAudit = (
      await client.query<CompletionAuditRow>({
        text: `select municipality_id::text, actor_type, system_actor,
                      request_id, feature_key, action, target_type, target_id,
                      details
               from audit_events where id = $1`,
        values: [auditEventId],
      })
    ).rows
    comparisons.push(
      ...compareRows(
        'target-economic-profile-completion-audit',
        expectedAudit as unknown as readonly JsonValue[],
        actualAudit as unknown as readonly JsonValue[],
      ),
    )

    return {
      verdict: comparisons.every(({ matches }) => matches)
        ? 'matched'
        : 'mismatched',
      comparisons,
    }
  },
})
