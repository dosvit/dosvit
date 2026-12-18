import { createHash } from 'node:crypto'

import { AppealsImportError } from './appeals-error'
import type {
  AppealsObjectTransferReport,
  AppealsPlannedObject,
  AppealsVerifiedObject,
} from './appeals-model'

export type AppealsObjectStat = {
  readonly byteSize: number
  readonly sha256: string
}

export type AppealsSourceObjectReader = {
  readonly read: (
    source: AppealsPlannedObject['source'],
  ) => Promise<Uint8Array | null>
}

export type AppealsTargetObjectCopier = {
  readonly inspect: (
    target: AppealsPlannedObject['target'],
  ) => Promise<AppealsObjectStat | null>
  readonly hasCommittedMetadata: (objectId: string) => Promise<boolean>
  readonly copy: (
    target: AppealsPlannedObject['target'],
    bytes: Uint8Array,
  ) => Promise<void>
  readonly remove: (target: AppealsPlannedObject['target']) => Promise<void>
}

export type AppealsObjectTransfer = {
  readonly reader: AppealsSourceObjectReader
  readonly copier: AppealsTargetObjectCopier
}

const emptyReport: AppealsObjectTransferReport = {
  verified: 0,
  copied: 0,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [],
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const readVerifiedSource = async (
  reader: AppealsSourceObjectReader,
  object: AppealsPlannedObject,
): Promise<Uint8Array> => {
  let bytes: Uint8Array | null
  try {
    bytes = await reader.read(object.source)
  } catch {
    throw new AppealsImportError(
      'APPEALS_SOURCE_OBJECT_READ_FAILED',
      'Appeals source object reader failed',
    )
  }
  if (bytes === null) {
    throw new AppealsImportError(
      'APPEALS_SOURCE_OBJECT_MISSING',
      'A connected Appeals source object is missing',
    )
  }
  if (
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength !== object.source.byteSize ||
    sha256(bytes) !== object.source.sha256
  ) {
    throw new AppealsImportError(
      'APPEALS_SOURCE_OBJECT_MISMATCH',
      'Appeals source bytes disagree with reviewed size or SHA-256',
    )
  }
  return bytes
}

const inspectTarget = async (
  copier: AppealsTargetObjectCopier,
  object: AppealsPlannedObject,
): Promise<AppealsObjectStat | null> => {
  let stat: AppealsObjectStat | null
  try {
    stat = await copier.inspect(object.target)
  } catch {
    throw new AppealsImportError(
      'APPEALS_TARGET_OBJECT_INSPECTION_FAILED',
      'Appeals target object inspection failed',
    )
  }
  if (stat === null) {
    return null
  }
  const valid =
    Number.isSafeInteger(stat.byteSize) &&
    stat.byteSize >= 0 &&
    /^[a-f0-9]{64}$/u.test(stat.sha256)
  if (!valid) {
    throw new AppealsImportError(
      'APPEALS_TARGET_OBJECT_STAT_INVALID',
      'Appeals target object inspection returned invalid evidence',
    )
  }
  return stat
}

const matches = (
  actual: AppealsObjectStat,
  expected: AppealsPlannedObject['source'],
): boolean =>
  actual.byteSize === expected.byteSize && actual.sha256 === expected.sha256

const hasCommittedMetadata = async (
  copier: AppealsTargetObjectCopier,
  objectId: string,
): Promise<boolean> => {
  try {
    return await copier.hasCommittedMetadata(objectId)
  } catch {
    throw new AppealsImportError(
      'APPEALS_TARGET_OBJECT_METADATA_INSPECTION_FAILED',
      'Appeals target object metadata inspection failed',
    )
  }
}

const copyTarget = async (
  copier: AppealsTargetObjectCopier,
  object: AppealsPlannedObject,
  bytes: Uint8Array,
  removeFirst: boolean,
): Promise<void> => {
  try {
    if (removeFirst) {
      await copier.remove(object.target)
    }
    await copier.copy(object.target, bytes)
  } catch {
    throw new AppealsImportError(
      'APPEALS_TARGET_OBJECT_COPY_FAILED',
      'Appeals target object copy failed',
    )
  }
}

/** Verifies every source object before any apply-mode object write occurs. */
export const transferAppealsObjects = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly objects: readonly AppealsPlannedObject[]
  readonly reader?: AppealsSourceObjectReader | undefined
  readonly copier?: AppealsTargetObjectCopier | undefined
}): Promise<AppealsObjectTransferReport> => {
  if (options.objects.length === 0) {
    return emptyReport
  }
  if (!options.reader) {
    throw new AppealsImportError(
      'APPEALS_SOURCE_OBJECT_READER_REQUIRED',
      'Asset-bearing Appeals import requires a source-object reader',
    )
  }

  const verified: AppealsVerifiedObject[] = []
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
    throw new AppealsImportError(
      'APPEALS_TARGET_OBJECT_COPIER_REQUIRED',
      'Appeals apply requires a target object copier',
    )
  }

  let copied = 0
  let replacedOrphans = 0
  let unchanged = 0
  const objects: AppealsVerifiedObject[] = []
  for (const object of options.objects) {
    // Re-read immediately before copying so a changed source cannot pass the
    // all-object preflight and then be written with different bytes.
    const bytes = await readVerifiedSource(options.reader, object)
    let actual = await inspectTarget(options.copier, object)
    if (actual && matches(actual, object.source)) {
      unchanged += 1
    } else {
      if (
        actual &&
        (await hasCommittedMetadata(options.copier, object.target.objectId))
      ) {
        throw new AppealsImportError(
          'APPEALS_TARGET_OBJECT_CONFLICT',
          'Committed Appeals object metadata disagrees with target bytes',
        )
      }
      await copyTarget(options.copier, object, bytes, actual !== null)
      copied += 1
      replacedOrphans += actual === null ? 0 : 1
      actual = await inspectTarget(options.copier, object)
    }
    if (!actual || !matches(actual, object.source)) {
      throw new AppealsImportError(
        'APPEALS_TARGET_OBJECT_MISMATCH',
        'Copied Appeals object does not match reviewed evidence',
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

export const inspectAppealsTargetObjects = async (options: {
  readonly objects: readonly AppealsPlannedObject[]
  readonly copier?: AppealsTargetObjectCopier | undefined
  readonly transfer: AppealsObjectTransferReport
}): Promise<AppealsObjectTransferReport> => {
  if (options.objects.length === 0) {
    return options.transfer
  }
  if (!options.copier) {
    throw new AppealsImportError(
      'APPEALS_TARGET_OBJECT_COPIER_REQUIRED',
      'Appeals reconciliation requires a target object inspector',
    )
  }
  const objects: AppealsVerifiedObject[] = []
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
