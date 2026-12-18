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
  EnterprisesRegistryObjectTransferReport,
  EnterprisesRegistryPlan,
} from './enterprises-registry-model'
import {
  type EnterprisesRegistryTargetObjectCopier,
  inspectEnterprisesRegistryTargetObjects,
} from './enterprises-registry-object-transfer'
import type { EnterprisesRegistryTargetInspector } from './postgres-enterprises-registry-target'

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

const expectedTargetRecords = (
  manifest: MigrationManifest,
  plan: EnterprisesRegistryPlan,
) =>
  plan.records
    .map((record) => ({
      identity: record.identity,
      mappingKey: createLegacyMappingKey(manifest, record.identity),
      targetId: createDeterministicTargetId(manifest, record.identity),
      value: record.value,
    }))
    .sort((left, right) => left.mappingKey.localeCompare(right.mappingKey))

const expectedMappings = (
  manifest: MigrationManifest,
  plan: EnterprisesRegistryPlan,
) => {
  const scope = createMigrationScope(manifest)
  return plan.records
    .map(({ identity }) => ({
      mapping_key: createLegacyMappingKey(manifest, identity),
      scope_id: scope.id,
      target_id: createDeterministicTargetId(manifest, identity),
      entity_type: identity.entityType,
      legacy_id: identity.legacyId,
    }))
    .sort((left, right) => left.mapping_key.localeCompare(right.mapping_key))
}

export const createEnterprisesRegistryPreviewReconciler = (
  plan: EnterprisesRegistryPlan,
  objectTransfer: EnterprisesRegistryObjectTransferReport,
): MigrationReconciler => ({
  reconcile: async () => ({
    verdict: 'preview',
    comparisons: [
      {
        name: 'planned-record-count',
        expected: plan.records.length,
        actual: plan.records.length,
        matches: true,
      },
      {
        name: 'verified-object-count',
        expected: plan.objects.length,
        actual: objectTransfer.verified,
        matches: plan.objects.length === objectTransfer.verified,
      },
      {
        name: 'blocking-issue-count',
        expected: 0,
        actual: plan.issues.filter(({ severity }) => severity === 'blocker')
          .length,
        matches: !plan.issues.some(({ severity }) => severity === 'blocker'),
      },
    ],
  }),
})

export const createEnterprisesRegistryApplyReconciler = (
  inspector: EnterprisesRegistryTargetInspector,
  manifest: MigrationManifest,
  plan: EnterprisesRegistryPlan,
  objectTransfer: EnterprisesRegistryObjectTransferReport,
  copier?: EnterprisesRegistryTargetObjectCopier,
): MigrationReconciler => ({
  reconcile: async ({ scope, evidence }) => {
    const expectedRecords = expectedTargetRecords(manifest, plan)
    const target = await inspector.inspect(
      scope,
      plan,
      expectedRecords.map((record) => ({
        ...record,
        value: record.value,
      })),
    )
    const expectedMappingRows = expectedMappings(manifest, plan)
    const inspectedObjects = await inspectEnterprisesRegistryTargetObjects({
      objects: plan.objects,
      copier,
      transfer: objectTransfer,
    })
    const expectedObjects = plan.objects.map((object) => ({
      objectId: object.target.objectId,
      byteSize: object.source.byteSize,
      sha256: object.source.sha256,
    }))
    const comparisons: ReconciliationComparison[] = [
      ...compareRows(
        'target-records',
        expectedRecords as unknown as readonly JsonValue[],
        [...target.records].sort((left, right) =>
          left.mappingKey.localeCompare(right.mappingKey),
        ) as unknown as readonly JsonValue[],
      ),
      {
        name: 'identity-mapping-count',
        expected: expectedMappingRows.length,
        actual: target.mappingCount,
        matches: expectedMappingRows.length === target.mappingCount,
      },
      {
        name: 'identity-mapping-checksum',
        expected: checksumJson(expectedMappingRows as unknown as JsonValue),
        actual: target.mappingChecksum,
        matches:
          checksumJson(expectedMappingRows as unknown as JsonValue) ===
          target.mappingChecksum,
      },
      ...compareRows(
        'object-bytes',
        expectedObjects as unknown as readonly JsonValue[],
        inspectedObjects.objects as unknown as readonly JsonValue[],
      ),
      {
        name: 'completion-audit-count',
        expected: 1,
        actual: target.auditCount,
        matches: target.auditCount === 1,
      },
      {
        name: 'checkpoint-scope',
        expected: scope.id,
        actual: target.checkpoint.scopeId,
        matches: scope.id === target.checkpoint.scopeId,
      },
      {
        name: 'checkpoint-manifest',
        expected: scope.manifestChecksum,
        actual: target.checkpoint.manifestChecksum,
        matches: scope.manifestChecksum === target.checkpoint.manifestChecksum,
      },
      {
        name: 'evidence-record-count',
        expected: plan.records.length,
        actual: evidence.loadedRecordCount,
        matches: plan.records.length === evidence.loadedRecordCount,
      },
    ]
    return {
      verdict: comparisons.every(({ matches }) => matches)
        ? 'matched'
        : 'mismatched',
      comparisons,
    }
  },
})
