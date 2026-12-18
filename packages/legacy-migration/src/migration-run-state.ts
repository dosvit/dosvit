import {
  checksumJson,
  emptyMigrationChecksum,
  extendChecksum,
} from './canonical-json'
import { MigrationOperationalError } from './migration-error'
import {
  createDeterministicTargetId,
  createLegacyMappingKey,
} from './migration-identity'
import type { MigrationManifest } from './migration-manifest'
import type {
  ExtractPage,
  JsonValue,
  MigrationCheckpoint,
  MigrationEvidence,
  MigrationLoadReport,
  MigrationRecord,
  PreparedMigrationRecord,
} from './migration-model'

const checksumPattern = /^[a-f0-9]{64}$/

export const emptyMigrationEvidence: MigrationEvidence = {
  extractedRecordCount: 0,
  loadedRecordCount: 0,
  sourceChecksum: emptyMigrationChecksum,
  targetChecksum: emptyMigrationChecksum,
}

export const evidenceFromCheckpoint = (
  checkpoint: MigrationCheckpoint | null,
): MigrationEvidence =>
  checkpoint
    ? {
        extractedRecordCount: checkpoint.extractedRecordCount,
        loadedRecordCount: checkpoint.loadedRecordCount,
        sourceChecksum: checkpoint.sourceChecksum,
        targetChecksum: checkpoint.targetChecksum,
      }
    : emptyMigrationEvidence

export const validateCheckpoint = (
  checkpoint: MigrationCheckpoint,
  scopeId: string,
  manifestChecksum: string,
): void => {
  const validCounts =
    Number.isSafeInteger(checkpoint.revision) &&
    checkpoint.revision > 0 &&
    Number.isSafeInteger(checkpoint.extractedRecordCount) &&
    checkpoint.extractedRecordCount >= 0 &&
    Number.isSafeInteger(checkpoint.loadedRecordCount) &&
    checkpoint.loadedRecordCount >= 0
  const validChecksums =
    checksumPattern.test(checkpoint.sourceChecksum) &&
    checksumPattern.test(checkpoint.targetChecksum)
  const validStatus =
    (checkpoint.status === 'running' && checkpoint.cursor !== null) ||
    (checkpoint.status === 'ready' && checkpoint.cursor === null) ||
    (checkpoint.status === 'completed' && checkpoint.cursor === null)

  if (
    checkpoint.scopeId !== scopeId ||
    !validCounts ||
    !validChecksums ||
    !validStatus
  ) {
    throw new MigrationOperationalError(
      'INVALID_CHECKPOINT',
      `Stored checkpoint for ${scopeId} is invalid`,
    )
  }
  if (checkpoint.manifestChecksum !== manifestChecksum) {
    throw new MigrationOperationalError(
      'MANIFEST_CHECKSUM_MISMATCH',
      `Stored checkpoint for ${scopeId} belongs to a different manifest`,
    )
  }
}

export const validateExtractPage = <SourceRecord>(
  page: ExtractPage<SourceRecord>,
  previousCursor: string | null,
  batchSize: number,
): void => {
  if (
    !checksumPattern.test(page.sourceChecksum) ||
    page.records.length > batchSize
  ) {
    throw new MigrationOperationalError(
      'INVALID_EXTRACT_PAGE',
      'Legacy extractor returned an invalid page',
    )
  }
  if (page.nextCursor !== null && page.records.length === 0) {
    throw new MigrationOperationalError(
      'EMPTY_EXTRACT_PAGE',
      'Legacy extractor returned an empty non-final page',
    )
  }
  if (page.nextCursor !== null && page.nextCursor === previousCursor) {
    throw new MigrationOperationalError(
      'STALLED_EXTRACT_CURSOR',
      'Legacy extractor did not advance its cursor',
    )
  }
}

export const materializeMigrationRecords = <TargetValue extends JsonValue>(
  manifest: MigrationManifest,
  prepared: readonly PreparedMigrationRecord<TargetValue>[],
): readonly MigrationRecord<TargetValue>[] => {
  const mappingKeys = new Set<string>()

  return prepared.map((record) => {
    const mappingKey = createLegacyMappingKey(manifest, record.identity)
    if (mappingKeys.has(mappingKey)) {
      throw new MigrationOperationalError(
        'DUPLICATE_LEGACY_IDENTITY',
        'Transformer returned a duplicate legacy identity in one page',
      )
    }
    mappingKeys.add(mappingKey)

    return {
      ...record,
      mappingKey,
      targetId: createDeterministicTargetId(manifest, record.identity),
    }
  })
}

export const extendMigrationEvidence = <TargetValue extends JsonValue>(
  previous: MigrationEvidence,
  page: ExtractPage<unknown>,
  records: readonly MigrationRecord<TargetValue>[],
): MigrationEvidence => {
  const targetPageChecksum = checksumJson(
    records.map((record) => ({
      mappingKey: record.mappingKey,
      targetId: record.targetId,
      value: record.value,
    })),
  )

  return {
    extractedRecordCount: previous.extractedRecordCount + page.records.length,
    loadedRecordCount: previous.loadedRecordCount + records.length,
    sourceChecksum: extendChecksum(
      previous.sourceChecksum,
      page.sourceChecksum,
    ),
    targetChecksum: extendChecksum(previous.targetChecksum, targetPageChecksum),
  }
}

export const assertValidLoadReport = (
  report: MigrationLoadReport,
  recordCount: number,
): void => {
  const counts = [report.inserted, report.updated, report.unchanged]
  const validCounts = counts.every(
    (count) => Number.isSafeInteger(count) && count >= 0,
  )
  const reportedCount = counts.reduce((total, count) => total + count, 0)

  if (!validCounts || reportedCount !== recordCount) {
    throw new MigrationOperationalError(
      'INVALID_LOAD_REPORT',
      'Migration loader returned inconsistent record counts',
    )
  }
}
