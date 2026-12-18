import {
  checksumJson,
  emptyMigrationChecksum,
  extendChecksum,
} from '../canonical-json'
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
import { AppealsImportError } from './appeals-error'
import type {
  AppealsContentEvidence,
  AppealsMigrationValue,
  AppealsObjectTransferReport,
  AppealsPlan,
  AppealsPlanRecord,
  AppealsTargetSnapshot,
} from './appeals-model'
import {
  type AppealsTargetObjectCopier,
  inspectAppealsTargetObjects,
} from './appeals-object-transfer'

export type AppealsTargetInspector = {
  readonly readSnapshot: (
    scope: MigrationScope,
  ) => Promise<AppealsTargetSnapshot>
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
  records: readonly AppealsPlanRecord[],
): readonly MigrationRecord<AppealsMigrationValue>[] =>
  records.map((record) => ({
    ...record,
    mappingKey: createLegacyMappingKey(manifest, record.identity),
    targetId: createDeterministicTargetId(manifest, record.identity),
  }))

const normalizedRecords = (
  records: readonly MigrationRecord<AppealsMigrationValue>[],
): readonly JsonValue[] =>
  [...records]
    .sort((left, right) => left.mappingKey.localeCompare(right.mappingKey))
    .map(
      ({ identity, mappingKey, targetId, value }) =>
        ({ identity, mappingKey, targetId, value }) as unknown as JsonValue,
    )

const objectComparisons = (
  plan: AppealsPlan,
  transfer: AppealsObjectTransferReport,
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
      'verified-appeals-object',
      expected as unknown as readonly JsonValue[],
      actual as unknown as readonly JsonValue[],
    ),
    {
      name: 'verified-appeals-object-byte-count',
      expected: expectedBytes,
      actual: actualBytes,
      matches: expectedBytes === actualBytes,
    },
  ]
}

const plannedCountComparisons = (
  plan: AppealsPlan,
): readonly ReconciliationComparison[] =>
  (Object.keys(plan.counts).sort() as AppealsMigrationValue['kind'][]).map(
    (kind) => {
      const actual = plan.records.filter(
        ({ value }) => value.kind === kind,
      ).length
      return {
        name: `planned-appeals-${kind}-count`,
        expected: plan.counts[kind],
        actual,
        matches: plan.counts[kind] === actual,
      }
    },
  )

const disabledRouteComparison = (
  plan: AppealsPlan,
): ReconciliationComparison => ({
  name: 'planned-disabled-appeals-public-route-count',
  expected: 0,
  actual: plan.featureEnabled ? 0 : plan.publicRoutes.length,
  matches: plan.featureEnabled || plan.publicRoutes.length === 0,
})

const sourceDimensionComparisons = (
  plan: AppealsPlan,
): readonly ReconciliationComparison[] => {
  const appealCount = plan.counts.appeal
  const comparisons = ['source', 'type', 'status', 'topic', 'privacy'].map(
    (axis) => {
      const prefix = `source.appeal.${axis}.`
      const actual = Object.entries(plan.dimensionCounts)
        .filter(([key]) => key.startsWith(prefix))
        .reduce((sum, [, count]) => sum + count, 0)
      return {
        name: `source-appeals-${axis}-dimension-count`,
        expected: appealCount,
        actual,
        matches: appealCount === actual,
      }
    },
  )
  const rows = Object.entries(plan.dimensionCounts)
    .filter(([key]) => key.startsWith('source.appeal.'))
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([dimension, count]) => ({ dimension, count }))
  const validRows = rows.filter((row) => {
    const dimension = row.dimension
    const count = row.count
    if (typeof dimension !== 'string' || !Number.isSafeInteger(count)) {
      return false
    }
    const fixedKey =
      /^(source\.appeal\.(source\.(CLIENT|ADMIN)|type\.(PROPOSAL|COMPLIANT|APPLICATION)|privacy\.(public|private|null)))$/u
    const openKey = /^source\.appeal\.(status|topic)\..+$/u
    return count > 0 && (fixedKey.test(dimension) || openKey.test(dimension))
  })
  return [
    ...comparisons,
    ...compareRows(
      'planned-appeals-source-dimension-evidence',
      rows as unknown as readonly JsonValue[],
      validRows as unknown as readonly JsonValue[],
    ),
  ]
}

const targetDimensionRows = (
  records: readonly MigrationRecord<AppealsMigrationValue>[],
): readonly JsonValue[] => {
  const counts = new Map<string, number>()
  const increment = (key: string): void => {
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  for (const { value } of records) {
    if (value.kind !== 'appeal') {
      continue
    }
    increment(`target.appeal.source.${value.source}`)
    increment(`target.appeal.type.${value.type}`)
    increment(`target.appeal.status.${value.statusId}`)
    increment(`target.appeal.topic.${value.topicId}`)
    increment(`target.appeal.privacy.${value.isPublic ? 'public' : 'private'}`)
  }
  return [...counts]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([dimension, count]) => ({ dimension, count }) as JsonValue)
}

const plannedTargetDimensionRows = (plan: AppealsPlan): readonly JsonValue[] =>
  Object.entries(plan.dimensionCounts)
    .filter(([key]) => key.startsWith('target.appeal.'))
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([dimension, count]) => ({ dimension, count }) as JsonValue)

const sha256Pattern = /^[a-f0-9]{64}$/u

const validContentEvidence = (evidence: AppealsContentEvidence): boolean => {
  const validResponse =
    (evidence.responseSourceSha256 === null &&
      evidence.responseTargetSha256 === null) ||
    (typeof evidence.responseSourceSha256 === 'string' &&
      typeof evidence.responseTargetSha256 === 'string' &&
      sha256Pattern.test(evidence.responseSourceSha256) &&
      sha256Pattern.test(evidence.responseTargetSha256))
  return (
    evidence.appealLegacyId.length > 0 &&
    (evidence.rawType === null ||
      ['PROPOSAL', 'COMPLIANT', 'APPLICATION'].includes(evidence.rawType)) &&
    sha256Pattern.test(evidence.bodySourceSha256) &&
    sha256Pattern.test(evidence.bodyTargetSha256) &&
    validResponse
  )
}

const contentEvidenceIntegrity = (
  plan: AppealsPlan,
): readonly ReconciliationComparison[] => {
  const expectedIdentities = plan.records
    .filter(({ value }) => value.kind === 'appeal')
    .map(({ identity }) => ({ appealLegacyId: identity.legacyId }))
  const evidenceIdentities = plan.contentEvidence.map(({ appealLegacyId }) => ({
    appealLegacyId,
  }))
  const sourceRows = plan.contentEvidence.map(
    ({ appealLegacyId, rawType, bodySourceSha256, responseSourceSha256 }) =>
      ({
        appealLegacyId,
        rawType,
        bodySourceSha256,
        responseSourceSha256,
      }) as JsonValue,
  )
  const validSourceRows = plan.contentEvidence.filter(validContentEvidence).map(
    ({ appealLegacyId, rawType, bodySourceSha256, responseSourceSha256 }) =>
      ({
        appealLegacyId,
        rawType,
        bodySourceSha256,
        responseSourceSha256,
      }) as JsonValue,
  )
  return [
    ...compareRows(
      'planned-appeals-content-evidence-identity',
      expectedIdentities as unknown as readonly JsonValue[],
      evidenceIdentities as unknown as readonly JsonValue[],
    ),
    ...compareRows(
      'planned-appeals-source-content-evidence',
      sourceRows,
      validSourceRows,
    ),
  ]
}

const targetContentEvidence = (
  records: readonly MigrationRecord<AppealsMigrationValue>[],
): readonly JsonValue[] =>
  records
    .filter(
      (
        record,
      ): record is MigrationRecord<
        Extract<AppealsMigrationValue, { kind: 'appeal' }>
      > => record.value.kind === 'appeal',
    )
    .map(({ identity, value }) => {
      const responseComplete =
        value.response !== null &&
        value.responseHtml !== null &&
        value.responseText !== null
      const responseEmpty =
        value.response === null &&
        value.responseHtml === null &&
        value.responseText === null
      return {
        appealLegacyId: identity.legacyId,
        bodyTargetSha256: checksumJson({
          content: value.body,
          html: value.bodyHtml,
          text: value.bodyText,
        }),
        responseTargetSha256: responseComplete
          ? checksumJson({
              content: value.response,
              html: value.responseHtml,
              text: value.responseText,
            })
          : responseEmpty
            ? null
            : 'invalid-response-shape',
      } as JsonValue
    })

const plannedTargetContentEvidence = (
  plan: AppealsPlan,
): readonly JsonValue[] =>
  plan.contentEvidence.map(
    ({ appealLegacyId, bodyTargetSha256, responseTargetSha256 }) =>
      ({
        appealLegacyId,
        bodyTargetSha256,
        responseTargetSha256,
      }) as JsonValue,
  )

const expectedMigrationEvidence = (
  manifest: MigrationManifest,
  plan: AppealsPlan,
): MigrationEvidence => {
  let sourceChecksum = emptyMigrationChecksum
  let targetChecksum = emptyMigrationChecksum
  const pageCount = Math.max(
    1,
    Math.ceil(plan.records.length / manifest.batchSize),
  )
  for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
    const offset = pageIndex * manifest.batchSize
    const page = plan.records.slice(offset, offset + manifest.batchSize)
    sourceChecksum = extendChecksum(
      sourceChecksum,
      checksumJson(page as unknown as JsonValue),
    )
    targetChecksum = extendChecksum(
      targetChecksum,
      checksumJson(
        materialize(manifest, page).map(({ mappingKey, targetId, value }) => ({
          mappingKey,
          targetId,
          value,
        })) as unknown as JsonValue,
      ),
    )
  }
  return {
    extractedRecordCount: plan.records.length,
    loadedRecordCount: plan.records.length,
    sourceChecksum,
    targetChecksum,
  }
}

const evidenceComparisons = (
  expected: MigrationEvidence,
  actual: MigrationEvidence,
): readonly ReconciliationComparison[] =>
  (Object.keys(expected) as Array<keyof MigrationEvidence>).map((field) => ({
    name: `appeals-${field.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`)}`,
    expected: expected[field],
    actual: actual[field],
    matches: expected[field] === actual[field],
  }))

export const createAppealsPreviewReconciler = (
  plan: AppealsPlan,
  transfer: AppealsObjectTransferReport,
): MigrationReconciler => ({
  reconcile: async ({ evidence }) => {
    const blockerCount = plan.issues.filter(
      ({ severity }) => severity === 'blocker',
    ).length
    const comparisons: ReconciliationComparison[] = [
      ...plannedCountComparisons(plan),
      ...sourceDimensionComparisons(plan),
      ...contentEvidenceIntegrity(plan),
      disabledRouteComparison(plan),
      {
        name: 'unresolved-appeals-blocker-count',
        expected: 0,
        actual: blockerCount,
        matches: blockerCount === 0,
      },
      {
        name: 'planned-appeals-extracted-record-count',
        expected: plan.records.length,
        actual: evidence.extractedRecordCount,
        matches: plan.records.length === evidence.extractedRecordCount,
      },
      ...objectComparisons(plan, transfer),
    ]
    return { verdict: 'preview', comparisons }
  },
})

const readSnapshot = async (
  inspector: AppealsTargetInspector,
  scope: MigrationScope,
): Promise<AppealsTargetSnapshot> => {
  try {
    const snapshot = await inspector.readSnapshot(scope)
    const validRoutes =
      Array.isArray(snapshot?.publicRoutes) &&
      snapshot.publicRoutes.every((route) => typeof route === 'string')
    if (
      !snapshot ||
      !Array.isArray(snapshot.records) ||
      typeof snapshot.featureEnabled !== 'boolean' ||
      !validRoutes
    ) {
      throw new Error('invalid snapshot')
    }
    return snapshot
  } catch {
    throw new AppealsImportError(
      'APPEALS_TARGET_SNAPSHOT_FAILED',
      'Appeals target reconciliation snapshot failed',
    )
  }
}

export const createAppealsApplyReconciler = (
  manifest: MigrationManifest,
  plan: AppealsPlan,
  transfer: AppealsObjectTransferReport,
  inspector: AppealsTargetInspector,
  copier?: AppealsTargetObjectCopier | undefined,
): MigrationReconciler => ({
  reconcile: async ({ scope, evidence }) => {
    const snapshot = await readSnapshot(inspector, scope)
    const targetTransfer = await inspectAppealsTargetObjects({
      objects: plan.objects,
      transfer,
      ...(copier ? { copier } : {}),
    })
    const expectedRecords = materialize(manifest, plan.records)
    const comparisons: ReconciliationComparison[] = [
      ...compareRows(
        'target-appeals-record',
        normalizedRecords(expectedRecords),
        normalizedRecords(snapshot.records),
      ),
      ...evidenceComparisons(
        expectedMigrationEvidence(manifest, plan),
        evidence,
      ),
      ...objectComparisons(plan, targetTransfer),
      ...sourceDimensionComparisons(plan),
      disabledRouteComparison(plan),
      ...compareRows(
        'target-appeals-dimension',
        plannedTargetDimensionRows(plan),
        targetDimensionRows(snapshot.records),
      ),
      ...contentEvidenceIntegrity(plan),
      ...compareRows(
        'target-appeals-content-evidence',
        plannedTargetContentEvidence(plan),
        targetContentEvidence(snapshot.records),
      ),
      {
        name: 'target-appeals-feature-enabled',
        expected: String(plan.featureEnabled),
        actual: String(snapshot.featureEnabled),
        matches: plan.featureEnabled === snapshot.featureEnabled,
      },
      ...compareRows(
        'target-appeals-public-route',
        [...plan.publicRoutes].sort() as unknown as readonly JsonValue[],
        [...snapshot.publicRoutes].sort() as unknown as readonly JsonValue[],
      ),
    ]
    for (const kind of Object.keys(plan.counts).sort() as Array<
      AppealsMigrationValue['kind']
    >) {
      const actual = snapshot.records.filter(
        ({ value }) => value.kind === kind,
      ).length
      comparisons.push({
        name: `target-appeals-${kind}-count`,
        expected: plan.counts[kind],
        actual,
        matches: plan.counts[kind] === actual,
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
