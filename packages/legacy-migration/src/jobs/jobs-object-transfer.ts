import { createHash } from 'node:crypto'

import { JobsImportError } from './jobs-error'
import type {
  JobsObjectTransferReport,
  JobsPlannedObject,
  JobsVerifiedObject,
} from './jobs-model'

export type JobsObjectStat = {
  readonly byteSize: number
  readonly sha256: string
}

export type JobsSourceObjectReader = {
  readonly read: (
    source: JobsPlannedObject['source'],
  ) => Promise<Uint8Array | null>
}

export type JobsTargetObjectCopier = {
  readonly inspect: (
    target: JobsPlannedObject['target'],
  ) => Promise<JobsObjectStat | null>
  readonly hasCommittedMetadata: (objectId: string) => Promise<boolean>
  readonly copy: (
    target: JobsPlannedObject['target'],
    bytes: Uint8Array,
  ) => Promise<void>
  readonly remove: (target: JobsPlannedObject['target']) => Promise<void>
}

export type JobsObjectTransfer = {
  readonly reader: JobsSourceObjectReader
  readonly copier: JobsTargetObjectCopier
}

const emptyReport: JobsObjectTransferReport = {
  verified: 0,
  copied: 0,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [],
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const hasPdfSignature = (bytes: Uint8Array): boolean =>
  bytes.byteLength >= 5 &&
  bytes[0] === 0x25 &&
  bytes[1] === 0x50 &&
  bytes[2] === 0x44 &&
  bytes[3] === 0x46 &&
  bytes[4] === 0x2d

const readVerifiedSource = async (
  reader: JobsSourceObjectReader,
  object: JobsPlannedObject,
): Promise<Uint8Array> => {
  let bytes: Uint8Array | null
  try {
    bytes = await reader.read(object.source)
  } catch {
    throw new JobsImportError(
      'JOBS_SOURCE_OBJECT_READ_FAILED',
      'Jobs source object reader failed',
    )
  }
  if (bytes === null) {
    throw new JobsImportError(
      'JOBS_SOURCE_OBJECT_MISSING',
      'A connected Jobs source object is missing',
    )
  }
  if (
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength !== object.source.byteSize ||
    sha256(bytes) !== object.source.sha256
  ) {
    throw new JobsImportError(
      'JOBS_SOURCE_OBJECT_MISMATCH',
      'Jobs source bytes disagree with reviewed size or SHA-256',
    )
  }
  if (!hasPdfSignature(bytes)) {
    throw new JobsImportError(
      'JOBS_SOURCE_OBJECT_PDF_SIGNATURE_INVALID',
      'Jobs source object does not have a verified PDF signature',
    )
  }
  return bytes
}

const inspectTarget = async (
  copier: JobsTargetObjectCopier,
  object: JobsPlannedObject,
): Promise<JobsObjectStat | null> => {
  let stat: JobsObjectStat | null
  try {
    stat = await copier.inspect(object.target)
  } catch {
    throw new JobsImportError(
      'JOBS_TARGET_OBJECT_INSPECTION_FAILED',
      'Jobs target object inspection failed',
    )
  }
  if (stat === null) return null
  if (
    !Number.isSafeInteger(stat.byteSize) ||
    stat.byteSize < 0 ||
    !/^[a-f0-9]{64}$/u.test(stat.sha256)
  ) {
    throw new JobsImportError(
      'JOBS_TARGET_OBJECT_STAT_INVALID',
      'Jobs target object inspection returned invalid evidence',
    )
  }
  return stat
}

const matches = (
  actual: JobsObjectStat,
  expected: JobsPlannedObject['source'],
): boolean =>
  actual.byteSize === expected.byteSize && actual.sha256 === expected.sha256

const hasCommittedMetadata = async (
  copier: JobsTargetObjectCopier,
  objectId: string,
): Promise<boolean> => {
  try {
    return await copier.hasCommittedMetadata(objectId)
  } catch {
    throw new JobsImportError(
      'JOBS_TARGET_OBJECT_METADATA_INSPECTION_FAILED',
      'Jobs target object metadata inspection failed',
    )
  }
}

const copyTarget = async (
  copier: JobsTargetObjectCopier,
  object: JobsPlannedObject,
  bytes: Uint8Array,
  removeFirst: boolean,
): Promise<void> => {
  try {
    if (removeFirst) await copier.remove(object.target)
    await copier.copy(object.target, bytes)
  } catch {
    throw new JobsImportError(
      'JOBS_TARGET_OBJECT_COPY_FAILED',
      'Jobs target object copy failed',
    )
  }
}

/**
 * Verifies all source PDFs before any target mutation. A second verified read
 * immediately precedes each copy, avoiding a review/copy time-of-check gap.
 */
export const transferJobsObjects = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly objects: readonly JobsPlannedObject[]
  readonly reader?: JobsSourceObjectReader | undefined
  readonly copier?: JobsTargetObjectCopier | undefined
}): Promise<JobsObjectTransferReport> => {
  if (options.objects.length === 0) return emptyReport
  if (!options.reader) {
    throw new JobsImportError(
      'JOBS_SOURCE_OBJECT_READER_REQUIRED',
      'Asset-bearing Jobs import requires a source-object reader',
    )
  }
  const verified: JobsVerifiedObject[] = []
  for (const object of options.objects) {
    const bytes = await readVerifiedSource(options.reader, object)
    verified.push({
      objectId: object.target.objectId,
      byteSize: bytes.byteLength,
      sha256: object.source.sha256,
    })
  }
  if (options.mode === 'dry-run') {
    return { ...emptyReport, verified: verified.length, objects: verified }
  }
  if (!options.copier) {
    throw new JobsImportError(
      'JOBS_TARGET_OBJECT_COPIER_REQUIRED',
      'Jobs apply requires a target object copier',
    )
  }

  let copied = 0
  let replacedOrphans = 0
  let unchanged = 0
  const objects: JobsVerifiedObject[] = []
  for (const object of options.objects) {
    const bytes = await readVerifiedSource(options.reader, object)
    let actual = await inspectTarget(options.copier, object)
    if (actual && matches(actual, object.source)) {
      unchanged += 1
    } else {
      if (
        actual &&
        (await hasCommittedMetadata(options.copier, object.target.objectId))
      ) {
        throw new JobsImportError(
          'JOBS_TARGET_OBJECT_CONFLICT',
          'Committed Jobs object metadata disagrees with target bytes',
        )
      }
      await copyTarget(options.copier, object, bytes, actual !== null)
      copied += 1
      replacedOrphans += actual === null ? 0 : 1
      actual = await inspectTarget(options.copier, object)
    }
    if (!actual || !matches(actual, object.source)) {
      throw new JobsImportError(
        'JOBS_TARGET_OBJECT_MISMATCH',
        'Copied Jobs object does not match reviewed evidence',
      )
    }
    objects.push({
      objectId: object.target.objectId,
      byteSize: actual.byteSize,
      sha256: actual.sha256,
    })
  }
  return {
    verified: verified.length,
    copied,
    replacedOrphans,
    unchanged,
    objects,
  }
}

export const inspectJobsTargetObjects = async (options: {
  readonly objects: readonly JobsPlannedObject[]
  readonly copier?: JobsTargetObjectCopier | undefined
  readonly transfer: JobsObjectTransferReport
}): Promise<JobsObjectTransferReport> => {
  if (options.objects.length === 0) return options.transfer
  if (!options.copier) {
    throw new JobsImportError(
      'JOBS_TARGET_OBJECT_COPIER_REQUIRED',
      'Jobs reconciliation requires a target object inspector',
    )
  }
  const objects: JobsVerifiedObject[] = []
  for (const object of options.objects) {
    const actual = await inspectTarget(options.copier, object)
    if (actual) {
      objects.push({
        objectId: object.target.objectId,
        byteSize: actual.byteSize,
        sha256: actual.sha256,
      })
    }
  }
  return { ...options.transfer, objects }
}
