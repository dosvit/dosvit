import { checksumJson } from '../canonical-json'
import {
  createDeterministicTargetId,
  createLegacyMappingKey,
} from '../migration-identity'
import type { MigrationManifest, MigrationScope } from '../migration-manifest'
import type {
  JsonValue,
  MigrationReconciler,
  MigrationRecord,
  ReconciliationComparison,
} from '../migration-model'
import { JobsImportError } from './jobs-error'
import type {
  JobsMigrationValue,
  JobsObjectTransferReport,
  JobsPlan,
  JobsPlanRecord,
  JobsTargetSnapshot,
} from './jobs-model'
import {
  inspectJobsTargetObjects,
  type JobsTargetObjectCopier,
} from './jobs-object-transfer'

export type JobsTargetInspector = {
  readonly readSnapshot: (scope: MigrationScope) => Promise<JobsTargetSnapshot>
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
  records: readonly JobsPlanRecord[],
): readonly MigrationRecord<JobsMigrationValue>[] =>
  records.map((record) => ({
    ...record,
    mappingKey: createLegacyMappingKey(manifest, record.identity),
    targetId: createDeterministicTargetId(manifest, record.identity),
  }))

const normalizedRecords = (
  records: readonly MigrationRecord<JobsMigrationValue>[],
): readonly JsonValue[] =>
  [...records]
    .sort((left, right) => left.mappingKey.localeCompare(right.mappingKey))
    .map(
      ({ identity, mappingKey, targetId, value }) =>
        ({ identity, mappingKey, targetId, value }) as unknown as JsonValue,
    )

const objectComparisons = (
  plan: JobsPlan,
  transfer: JobsObjectTransferReport,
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
    ...compareRows(
      'verified-jobs-object',
      expected as unknown as readonly JsonValue[],
      actual as unknown as readonly JsonValue[],
    ),
    {
      name: 'verified-jobs-object-byte-count',
      expected: expected.reduce((sum, object) => sum + object.byteSize, 0),
      actual: actual.reduce((sum, object) => sum + object.byteSize, 0),
      matches:
        expected.reduce((sum, object) => sum + object.byteSize, 0) ===
        actual.reduce((sum, object) => sum + object.byteSize, 0),
    },
  ]
}

const countComparisons = (
  plan: JobsPlan,
): readonly ReconciliationComparison[] =>
  (Object.keys(plan.counts).sort() as JobsMigrationValue['kind'][]).map(
    (kind) => {
      const actual = plan.records.filter(
        ({ value }) => value.kind === kind,
      ).length
      return {
        name: `planned-jobs-${kind}-count`,
        expected: plan.counts[kind],
        actual,
        matches: plan.counts[kind] === actual,
      }
    },
  )

const dimensionTotal = (
  dimensions: Readonly<Record<string, number>>,
  prefix: string,
): number =>
  Object.entries(dimensions)
    .filter(([key]) => key.startsWith(prefix))
    .reduce((sum, [, count]) => sum + count, 0)

const dimensionComparisons = (
  plan: JobsPlan,
): readonly ReconciliationComparison[] => {
  const expected = [
    [
      'source-vacancy-state',
      plan.sourceCounts.Vacancy ?? 0,
      'source.vacancy.state.',
    ],
    [
      'source-application-source',
      plan.sourceCounts.Resume ?? 0,
      'source.application.source.',
    ],
    [
      'source-application-status',
      plan.sourceCounts.Resume ?? 0,
      'source.application.status.',
    ],
    ['target-vacancy-state', plan.counts.vacancy, 'target.vacancy.state.'],
    [
      'target-application-source',
      plan.counts.application,
      'target.application.source.',
    ],
    [
      'target-application-status',
      plan.counts.application,
      'target.application.status.',
    ],
    [
      'target-application-resume-kind',
      plan.counts.application,
      'target.application.resume-kind.',
    ],
  ] as const
  return expected.map(([name, expectedCount, prefix]) => {
    const actual = dimensionTotal(plan.dimensionCounts, prefix)
    return {
      name,
      expected: expectedCount,
      actual,
      matches: expectedCount === actual,
    }
  })
}

const dispositionComparisons = (
  plan: JobsPlan,
): readonly ReconciliationComparison[] => {
  const total = (...keys: readonly string[]): number =>
    keys.reduce((sum, key) => sum + (plan.dispositionCounts[key] ?? 0), 0)
  const rows = [
    {
      name: 'source-jobs-resume-disposition-count',
      expected: plan.sourceCounts.Resume ?? 0,
      actual: total(
        'source.resume.imported',
        'source.resume.discarded-duplicate',
        'source.resume.unresolved',
      ),
    },
    {
      name: 'source-jobs-attachment-disposition-count',
      expected: plan.sourceCounts.Attachment ?? 0,
      actual: total(
        'source.attachment.imported',
        'source.attachment.discarded',
      ),
    },
    {
      name: 'source-jobs-file-disposition-count',
      expected: plan.sourceCounts.File ?? 0,
      actual: total('source.file.imported', 'source.file.discarded'),
    },
    {
      name: 'source-jobs-settings-disposition-count',
      expected: plan.sourceCounts.Settings ?? 0,
      actual: total('source.settings.selected', 'source.settings.unselected'),
    },
  ]
  return rows.map((row) => ({
    ...row,
    matches: row.expected === row.actual,
  }))
}

const resumeCountComparisons = (
  plan: JobsPlan,
): readonly ReconciliationComparison[] => [
  {
    name: 'planned-jobs-vacancy-derived-count-evidence',
    expected: plan.sourceCounts.Vacancy ?? 0,
    actual: plan.resumeCountEvidence.length,
    matches:
      (plan.sourceCounts.Vacancy ?? 0) === plan.resumeCountEvidence.length,
  },
  {
    name: 'planned-jobs-derived-application-total',
    expected: plan.counts.application,
    actual: plan.resumeCountEvidence.reduce(
      (sum, evidence) => sum + evidence.authoritativeCount,
      0,
    ),
    matches:
      plan.counts.application ===
      plan.resumeCountEvidence.reduce(
        (sum, evidence) => sum + evidence.authoritativeCount,
        0,
      ),
  },
]

const planComparisons = (
  plan: JobsPlan,
): readonly ReconciliationComparison[] => [
  ...countComparisons(plan),
  ...dimensionComparisons(plan),
  ...dispositionComparisons(plan),
  ...resumeCountComparisons(plan),
  {
    name: 'planned-disabled-jobs-public-route-count',
    expected: 0,
    actual: plan.featureEnabled ? 0 : plan.publicRoutes.length,
    matches: plan.featureEnabled || plan.publicRoutes.length === 0,
  },
]

export const createJobsPreviewReconciler = (
  plan: JobsPlan,
  transfer: JobsObjectTransferReport,
): MigrationReconciler => ({
  reconcile: async ({ evidence }) => {
    const blockers = plan.issues.filter(
      ({ severity }) => severity === 'blocker',
    )
    const comparisons: ReconciliationComparison[] = [
      {
        name: 'planned-jobs-record-count',
        expected: plan.records.length,
        actual: evidence.extractedRecordCount,
        matches: plan.records.length === evidence.extractedRecordCount,
      },
      {
        name: 'unresolved-jobs-blocker-count',
        expected: 0,
        actual: blockers.length,
        matches: blockers.length === 0,
      },
      ...planComparisons(plan),
      ...objectComparisons(plan, transfer),
    ]
    return { verdict: 'preview', comparisons }
  },
})

const readSnapshot = async (
  inspector: JobsTargetInspector,
  scope: MigrationScope,
): Promise<JobsTargetSnapshot> => {
  try {
    const snapshot = await inspector.readSnapshot(scope)
    if (
      !snapshot ||
      !Array.isArray(snapshot.records) ||
      !Array.isArray(snapshot.publicRoutes) ||
      !Array.isArray(snapshot.publicSearchObjectIds) ||
      !Number.isSafeInteger(snapshot.identityMappingCount) ||
      snapshot.identityMappingCount < 0 ||
      !Number.isSafeInteger(snapshot.historicalSideEffectCount) ||
      snapshot.historicalSideEffectCount < 0 ||
      !snapshot.completionAudit ||
      snapshot.checkpoint.status !== 'completed'
    ) {
      throw new Error('invalid snapshot')
    }
    return snapshot
  } catch {
    throw new JobsImportError(
      'JOBS_TARGET_SNAPSHOT_FAILED',
      'Jobs target reconciliation snapshot failed',
    )
  }
}

const normalizedRoutes = (routes: readonly string[]): readonly JsonValue[] =>
  [...routes].sort().map((route) => route as JsonValue)

const targetDerivedCountRows = (
  records: readonly MigrationRecord<JobsMigrationValue>[],
): readonly JsonValue[] => {
  const counts = new Map<string, number>()
  for (const { value } of records) {
    if (value.kind === 'application') {
      counts.set(value.vacancyId, (counts.get(value.vacancyId) ?? 0) + 1)
    }
  }
  for (const { targetId, value } of records) {
    if (value.kind === 'vacancy' && !counts.has(targetId))
      counts.set(targetId, 0)
  }
  return [...counts]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([vacancyId, count]) => ({ vacancyId, count }) as JsonValue)
}

export const createJobsApplyReconciler = (
  manifest: MigrationManifest,
  plan: JobsPlan,
  transfer: JobsObjectTransferReport,
  inspector: JobsTargetInspector,
  copier?: JobsTargetObjectCopier | undefined,
): MigrationReconciler => ({
  reconcile: async ({ scope, evidence }) => {
    const snapshot = await readSnapshot(inspector, scope)
    const targetTransfer = await inspectJobsTargetObjects({
      objects: plan.objects,
      transfer,
      ...(copier ? { copier } : {}),
    })
    const expectedRecords = materialize(manifest, plan.records)
    const comparisons: ReconciliationComparison[] = [
      ...compareRows(
        'target-jobs-record',
        normalizedRecords(expectedRecords),
        normalizedRecords(snapshot.records),
      ),
      ...compareRows(
        'target-jobs-public-route',
        normalizedRoutes(plan.publicRoutes),
        normalizedRoutes(snapshot.publicRoutes),
      ),
      ...compareRows(
        'target-jobs-derived-application-count',
        targetDerivedCountRows(expectedRecords),
        targetDerivedCountRows(snapshot.records),
      ),
      ...planComparisons(plan),
      ...objectComparisons(plan, targetTransfer),
      {
        name: 'target-jobs-feature-enabled',
        expected: String(plan.featureEnabled),
        actual: String(snapshot.featureEnabled),
        matches: plan.featureEnabled === snapshot.featureEnabled,
      },
      {
        name: 'target-jobs-identity-mapping-count',
        expected: expectedRecords.length,
        actual: snapshot.identityMappingCount,
        matches: expectedRecords.length === snapshot.identityMappingCount,
      },
      {
        name: 'target-jobs-public-search-private-object-count',
        expected: 0,
        actual: snapshot.publicSearchObjectIds.length,
        matches: snapshot.publicSearchObjectIds.length === 0,
      },
      {
        name: 'target-jobs-historical-side-effect-count',
        expected: 0,
        actual: snapshot.historicalSideEffectCount,
        matches: snapshot.historicalSideEffectCount === 0,
      },
      {
        name: 'target-jobs-checkpoint-scope',
        expected: scope.id,
        actual: snapshot.checkpoint.scopeId,
        matches: scope.id === snapshot.checkpoint.scopeId,
      },
      {
        name: 'target-jobs-checkpoint-manifest',
        expected: scope.manifestChecksum,
        actual: snapshot.checkpoint.manifestChecksum,
        matches:
          scope.manifestChecksum === snapshot.checkpoint.manifestChecksum,
      },
      {
        name: 'jobs-extracted-record-count',
        expected: plan.records.length,
        actual: evidence.extractedRecordCount,
        matches: plan.records.length === evidence.extractedRecordCount,
      },
      {
        name: 'jobs-loaded-record-count',
        expected: plan.records.length,
        actual: evidence.loadedRecordCount,
        matches: plan.records.length === evidence.loadedRecordCount,
      },
      ...compareRows(
        'target-jobs-completion-audit',
        [
          {
            municipalityId: manifest.municipalityId,
            featureKey: 'jobs',
            action: 'jobs.legacy-import.completed',
            targetId: scope.id,
            details: {
              scopeId: scope.id,
              manifestChecksum: scope.manifestChecksum,
              extractedRecordCount: evidence.extractedRecordCount,
              loadedRecordCount: evidence.loadedRecordCount,
              sourceChecksum: evidence.sourceChecksum,
              targetChecksum: evidence.targetChecksum,
              featureEnabled: plan.featureEnabled,
            },
          } as JsonValue,
        ],
        [snapshot.completionAudit as unknown as JsonValue],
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
