import { createHash } from 'node:crypto'

import { BroadcastsImportError } from './broadcasts-error'
import type {
  BroadcastsObjectTransferReport,
  BroadcastsPlannedObject,
  BroadcastsVerifiedObject,
} from './broadcasts-model'

export type BroadcastsObjectStat = {
  readonly byteSize: number
  readonly sha256: string
}

export type BroadcastsSourceObjectReader = {
  readonly read: (
    source: BroadcastsPlannedObject['source'],
  ) => Promise<Uint8Array | null>
}

export type BroadcastsTargetObjectCopier = {
  readonly inspect: (
    target: BroadcastsPlannedObject['target'],
  ) => Promise<BroadcastsObjectStat | null>
  readonly hasCommittedMetadata: (objectId: string) => Promise<boolean>
  readonly copy: (
    target: BroadcastsPlannedObject['target'],
    bytes: Uint8Array,
  ) => Promise<void>
  readonly remove: (target: BroadcastsPlannedObject['target']) => Promise<void>
}

export type BroadcastsObjectTransfer = {
  readonly reader: BroadcastsSourceObjectReader
  readonly copier: BroadcastsTargetObjectCopier
}

const emptyReport: BroadcastsObjectTransferReport = {
  verified: 0,
  copied: 0,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [],
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const hasImageSignature = (
  bytes: Uint8Array,
  mediaType: BroadcastsPlannedObject['source']['mediaType'],
): boolean => {
  if (mediaType === 'image/jpeg') {
    return (
      bytes.byteLength >= 4 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[bytes.byteLength - 2] === 0xff &&
      bytes[bytes.byteLength - 1] === 0xd9
    )
  }
  if (mediaType === 'image/png') {
    const magic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
    return (
      bytes.byteLength >= magic.length &&
      magic.every((byte, index) => bytes[index] === byte)
    )
  }
  return (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  )
}

const readVerifiedSource = async (
  reader: BroadcastsSourceObjectReader,
  object: BroadcastsPlannedObject,
): Promise<Uint8Array> => {
  let bytes: Uint8Array | null
  try {
    bytes = await reader.read(object.source)
  } catch {
    throw new BroadcastsImportError(
      'BROADCASTS_SOURCE_OBJECT_READ_FAILED',
      'Broadcasts source object reader failed',
    )
  }
  if (bytes === null) {
    throw new BroadcastsImportError(
      'BROADCASTS_SOURCE_OBJECT_MISSING',
      'A connected Broadcasts cover object is missing',
    )
  }
  if (
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength !== object.source.byteSize ||
    sha256(bytes) !== object.source.sha256
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_SOURCE_OBJECT_MISMATCH',
      'Broadcasts cover bytes disagree with reviewed size or SHA-256',
    )
  }
  if (!hasImageSignature(bytes, object.source.mediaType)) {
    throw new BroadcastsImportError(
      'BROADCASTS_SOURCE_OBJECT_IMAGE_SIGNATURE_INVALID',
      'Broadcasts cover bytes do not match their detected image family',
    )
  }
  return bytes
}

const inspectTarget = async (
  copier: BroadcastsTargetObjectCopier,
  object: BroadcastsPlannedObject,
): Promise<BroadcastsObjectStat | null> => {
  let stat: BroadcastsObjectStat | null
  try {
    stat = await copier.inspect(object.target)
  } catch {
    throw new BroadcastsImportError(
      'BROADCASTS_TARGET_OBJECT_INSPECTION_FAILED',
      'Broadcasts target object inspection failed',
    )
  }
  if (stat === null) return null
  if (
    !Number.isSafeInteger(stat.byteSize) ||
    stat.byteSize < 0 ||
    !/^[a-f0-9]{64}$/u.test(stat.sha256)
  ) {
    throw new BroadcastsImportError(
      'BROADCASTS_TARGET_OBJECT_STAT_INVALID',
      'Broadcasts target object inspection returned invalid evidence',
    )
  }
  return stat
}

const matches = (
  actual: BroadcastsObjectStat,
  expected: BroadcastsPlannedObject['source'],
): boolean =>
  actual.byteSize === expected.byteSize && actual.sha256 === expected.sha256

const hasCommittedMetadata = async (
  copier: BroadcastsTargetObjectCopier,
  objectId: string,
): Promise<boolean> => {
  try {
    return await copier.hasCommittedMetadata(objectId)
  } catch {
    throw new BroadcastsImportError(
      'BROADCASTS_TARGET_OBJECT_METADATA_INSPECTION_FAILED',
      'Broadcasts target object metadata inspection failed',
    )
  }
}

const copyTarget = async (
  copier: BroadcastsTargetObjectCopier,
  object: BroadcastsPlannedObject,
  bytes: Uint8Array,
  removeFirst: boolean,
): Promise<void> => {
  try {
    if (removeFirst) await copier.remove(object.target)
    await copier.copy(object.target, bytes)
  } catch {
    throw new BroadcastsImportError(
      'BROADCASTS_TARGET_OBJECT_COPY_FAILED',
      'Broadcasts target object copy failed',
    )
  }
}

/** Verifies every source cover before mutating any target object. */
export const transferBroadcastsObjects = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly objects: readonly BroadcastsPlannedObject[]
  readonly reader?: BroadcastsSourceObjectReader | undefined
  readonly copier?: BroadcastsTargetObjectCopier | undefined
}): Promise<BroadcastsObjectTransferReport> => {
  if (options.objects.length === 0) return emptyReport
  if (!options.reader) {
    throw new BroadcastsImportError(
      'BROADCASTS_SOURCE_OBJECT_READER_REQUIRED',
      'Asset-bearing Broadcasts import requires a source-object reader',
    )
  }

  const verified: BroadcastsVerifiedObject[] = []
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
    throw new BroadcastsImportError(
      'BROADCASTS_TARGET_OBJECT_COPIER_REQUIRED',
      'Broadcasts apply requires a target object copier',
    )
  }

  let copied = 0
  let replacedOrphans = 0
  let unchanged = 0
  const objects: BroadcastsVerifiedObject[] = []
  for (const object of options.objects) {
    // Re-read and re-verify immediately before each target write.
    const bytes = await readVerifiedSource(options.reader, object)
    let actual = await inspectTarget(options.copier, object)
    if (actual && matches(actual, object.source)) {
      unchanged += 1
    } else {
      if (
        actual &&
        (await hasCommittedMetadata(options.copier, object.target.objectId))
      ) {
        throw new BroadcastsImportError(
          'BROADCASTS_TARGET_OBJECT_CONFLICT',
          'Committed Broadcasts object metadata disagrees with target bytes',
        )
      }
      await copyTarget(options.copier, object, bytes, actual !== null)
      copied += 1
      replacedOrphans += actual === null ? 0 : 1
      actual = await inspectTarget(options.copier, object)
    }
    if (!actual || !matches(actual, object.source)) {
      throw new BroadcastsImportError(
        'BROADCASTS_TARGET_OBJECT_MISMATCH',
        'Copied Broadcasts cover does not match reviewed evidence',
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

export const inspectBroadcastsTargetObjects = async (options: {
  readonly objects: readonly BroadcastsPlannedObject[]
  readonly copier?: BroadcastsTargetObjectCopier | undefined
  readonly transfer: BroadcastsObjectTransferReport
}): Promise<BroadcastsObjectTransferReport> => {
  if (options.objects.length === 0) return options.transfer
  if (!options.copier) {
    throw new BroadcastsImportError(
      'BROADCASTS_TARGET_OBJECT_COPIER_REQUIRED',
      'Broadcasts reconciliation requires a target object inspector',
    )
  }
  const objects: BroadcastsVerifiedObject[] = []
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
