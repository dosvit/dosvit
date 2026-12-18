import { checksumJson } from '../canonical-json'
import {
  createDeterministicTargetId,
  createLegacyMappingKey,
} from '../migration-identity'
import type { MigrationManifest, MigrationScope } from '../migration-manifest'
import type {
  JsonValue,
  MigrationEvidence,
  MigrationReconciler,
  MigrationRecord,
  ReconciliationComparison,
} from '../migration-model'
import { PetitionsImportError } from './petitions-error'
import type {
  PetitionsMigrationValue,
  PetitionsObjectTransferReport,
  PetitionsPlan,
  PetitionsPlanRecord,
  PetitionsTargetSnapshot,
} from './petitions-model'
import {
  inspectPetitionsTargetObjects,
  type PetitionsTargetObjectCopier,
} from './petitions-object-transfer'

export type PetitionsTargetInspector = {
  readonly readSnapshot: (
    scope: MigrationScope,
  ) => Promise<PetitionsTargetSnapshot>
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

const materialize = (
  manifest: MigrationManifest,
  records: readonly PetitionsPlanRecord[],
): readonly MigrationRecord<PetitionsMigrationValue>[] =>
  records.map((record) => ({
    ...record,
    mappingKey: createLegacyMappingKey(manifest, record.identity),
    targetId: createDeterministicTargetId(manifest, record.identity),
  }))

const normalizedRecords = (
  records: readonly MigrationRecord<PetitionsMigrationValue>[],
): readonly JsonValue[] =>
  [...records]
    .sort((left, right) => left.mappingKey.localeCompare(right.mappingKey))
    .map(
      ({ identity, mappingKey, targetId, value }) =>
        ({ identity, mappingKey, targetId, value }) as unknown as JsonValue,
    )

const objectComparisons = (
  plan: PetitionsPlan,
  transfer: PetitionsObjectTransferReport,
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
  const expectedBytes = expected.reduce(
    (sum, object) => sum + object.byteSize,
    0,
  )
  const actualBytes = actual.reduce((sum, object) => sum + object.byteSize, 0)
  return [
    ...compareRows(
      'verified-petitions-object',
      expected as unknown as readonly JsonValue[],
      actual as unknown as readonly JsonValue[],
    ),
    {
      name: 'verified-petitions-object-byte-count',
      expected: expectedBytes,
      actual: actualBytes,
      matches: expectedBytes === actualBytes,
    },
  ]
}

const evidenceComparisons = (
  expectedCount: number,
  evidence: MigrationEvidence,
): readonly ReconciliationComparison[] => [
  {
    name: 'petitions-extracted-record-count',
    expected: expectedCount,
    actual: evidence.extractedRecordCount,
    matches: expectedCount === evidence.extractedRecordCount,
  },
  {
    name: 'petitions-loaded-record-count',
    expected: expectedCount,
    actual: evidence.loadedRecordCount,
    matches: expectedCount === evidence.loadedRecordCount,
  },
]

export const createPetitionsPreviewReconciler = (
  plan: PetitionsPlan,
  transfer: PetitionsObjectTransferReport,
): MigrationReconciler => ({
  reconcile: async ({ evidence }) => {
    const blockers = plan.issues.filter(
      ({ severity }) => severity === 'blocker',
    )
    const comparisons: ReconciliationComparison[] = [
      {
        name: 'planned-petitions-record-count',
        expected: plan.records.length,
        actual: evidence.extractedRecordCount,
        matches: plan.records.length === evidence.extractedRecordCount,
      },
      {
        name: 'unresolved-petitions-blocker-count',
        expected: 0,
        actual: blockers.length,
        matches: blockers.length === 0,
      },
      ...objectComparisons(plan, transfer),
    ]
    return { verdict: 'preview', comparisons }
  },
})

const readSnapshot = async (
  inspector: PetitionsTargetInspector,
  scope: MigrationScope,
): Promise<PetitionsTargetSnapshot> => {
  try {
    const snapshot = await inspector.readSnapshot(scope)
    if (!snapshot || !Array.isArray(snapshot.records)) {
      throw new Error('invalid snapshot')
    }
    return snapshot
  } catch {
    throw new PetitionsImportError(
      'PETITIONS_TARGET_SNAPSHOT_FAILED',
      'Petitions target reconciliation snapshot failed',
    )
  }
}

export const createPetitionsApplyReconciler = (
  manifest: MigrationManifest,
  plan: PetitionsPlan,
  transfer: PetitionsObjectTransferReport,
  inspector: PetitionsTargetInspector,
  copier?: PetitionsTargetObjectCopier | undefined,
): MigrationReconciler => ({
  reconcile: async ({ scope, evidence }) => {
    const snapshot = await readSnapshot(inspector, scope)
    const targetTransfer = await inspectPetitionsTargetObjects({
      objects: plan.objects,
      transfer,
      ...(copier ? { copier } : {}),
    })
    const expectedRecords = materialize(manifest, plan.records)
    const comparisons: ReconciliationComparison[] = [
      ...compareRows(
        'target-petitions-record',
        normalizedRecords(expectedRecords),
        normalizedRecords(snapshot.records),
      ),
      ...evidenceComparisons(plan.records.length, evidence),
      ...objectComparisons(plan, targetTransfer),
    ]
    for (const kind of Object.keys(plan.counts).sort() as Array<
      PetitionsMigrationValue['kind']
    >) {
      const expected = plan.counts[kind]
      const actual = snapshot.records.filter(
        ({ value }) => value.kind === kind,
      ).length
      comparisons.push({
        name: `target-petitions-${kind}-count`,
        expected,
        actual,
        matches: expected === actual,
      })
    }
    return {
      verdict: comparisons.every(({ matches }) => matches)
        ? 'matched'
        : 'mismatched',
      comparisons,
    }
  },
})
