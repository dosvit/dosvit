import { createHash } from 'node:crypto'

import { PetitionsImportError } from './petitions-error'
import type {
  PetitionsObjectTransferReport,
  PetitionsPlannedObject,
  PetitionsVerifiedObject,
} from './petitions-model'

export type PetitionsObjectStat = {
  readonly byteSize: number
  readonly sha256: string
}

export type PetitionsSourceObjectReader = {
  readonly read: (
    source: PetitionsPlannedObject['source'],
  ) => Promise<Uint8Array | null>
}

export type PetitionsTargetObjectCopier = {
  readonly inspect: (
    target: PetitionsPlannedObject['target'],
  ) => Promise<PetitionsObjectStat | null>
  readonly hasCommittedMetadata: (objectId: string) => Promise<boolean>
  readonly copy: (
    target: PetitionsPlannedObject['target'],
    bytes: Uint8Array,
  ) => Promise<void>
  readonly remove: (target: PetitionsPlannedObject['target']) => Promise<void>
}

export type PetitionsObjectTransfer = {
  readonly reader: PetitionsSourceObjectReader
  readonly copier: PetitionsTargetObjectCopier
}

const emptyReport: PetitionsObjectTransferReport = {
  verified: 0,
  copied: 0,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [],
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const readVerifiedSource = async (
  reader: PetitionsSourceObjectReader,
  object: PetitionsPlannedObject,
): Promise<Uint8Array> => {
  let bytes: Uint8Array | null
  try {
    bytes = await reader.read(object.source)
  } catch {
    throw new PetitionsImportError(
      'PETITIONS_SOURCE_OBJECT_READ_FAILED',
      'Petitions source object reader failed',
    )
  }
  if (bytes === null) {
    throw new PetitionsImportError(
      'PETITIONS_SOURCE_OBJECT_MISSING',
      'A connected Petitions source object is missing',
    )
  }
  if (
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength !== object.source.byteSize ||
    sha256(bytes) !== object.source.sha256
  ) {
    throw new PetitionsImportError(
      'PETITIONS_SOURCE_OBJECT_MISMATCH',
      'Petitions source bytes disagree with reviewed size or SHA-256',
    )
  }
  return bytes
}

const inspectTarget = async (
  copier: PetitionsTargetObjectCopier,
  object: PetitionsPlannedObject,
): Promise<PetitionsObjectStat | null> => {
  let stat: PetitionsObjectStat | null
  try {
    stat = await copier.inspect(object.target)
  } catch {
    throw new PetitionsImportError(
      'PETITIONS_TARGET_OBJECT_INSPECTION_FAILED',
      'Petitions target object inspection failed',
    )
  }
  if (stat === null) {
    return null
  }
  if (
    !Number.isSafeInteger(stat.byteSize) ||
    stat.byteSize < 0 ||
    !/^[a-f0-9]{64}$/u.test(stat.sha256)
  ) {
    throw new PetitionsImportError(
      'PETITIONS_TARGET_OBJECT_STAT_INVALID',
      'Petitions target object inspection returned invalid evidence',
    )
  }
  return stat
}

const matches = (
  actual: PetitionsObjectStat,
  expected: PetitionsPlannedObject['source'],
): boolean =>
  actual.byteSize === expected.byteSize && actual.sha256 === expected.sha256

const hasCommittedMetadata = async (
  copier: PetitionsTargetObjectCopier,
  objectId: string,
): Promise<boolean> => {
  try {
    return await copier.hasCommittedMetadata(objectId)
  } catch {
    throw new PetitionsImportError(
      'PETITIONS_TARGET_OBJECT_METADATA_INSPECTION_FAILED',
      'Petitions target object metadata inspection failed',
    )
  }
}

const copyTarget = async (
  copier: PetitionsTargetObjectCopier,
  object: PetitionsPlannedObject,
  bytes: Uint8Array,
  removeFirst: boolean,
): Promise<void> => {
  try {
    if (removeFirst) {
      await copier.remove(object.target)
    }
    await copier.copy(object.target, bytes)
  } catch {
    throw new PetitionsImportError(
      'PETITIONS_TARGET_OBJECT_COPY_FAILED',
      'Petitions target object copy failed',
    )
  }
}

export const transferPetitionsObjects = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly objects: readonly PetitionsPlannedObject[]
  readonly reader?: PetitionsSourceObjectReader | undefined
  readonly copier?: PetitionsTargetObjectCopier | undefined
}): Promise<PetitionsObjectTransferReport> => {
  if (options.objects.length === 0) {
    return emptyReport
  }
  if (!options.reader) {
    throw new PetitionsImportError(
      'PETITIONS_SOURCE_OBJECT_READER_REQUIRED',
      'Asset-bearing Petitions import requires a source-object reader',
    )
  }

  const verified: PetitionsVerifiedObject[] = []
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
    throw new PetitionsImportError(
      'PETITIONS_TARGET_OBJECT_COPIER_REQUIRED',
      'Petitions apply requires a target object copier',
    )
  }

  let copied = 0
  let replacedOrphans = 0
  let unchanged = 0
  const objects: PetitionsVerifiedObject[] = []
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
        throw new PetitionsImportError(
          'PETITIONS_TARGET_OBJECT_CONFLICT',
          'Committed Petitions object metadata disagrees with target bytes',
        )
      }
      await copyTarget(options.copier, object, bytes, actual !== null)
      copied += 1
      replacedOrphans += actual === null ? 0 : 1
      actual = await inspectTarget(options.copier, object)
    }
    if (!actual || !matches(actual, object.source)) {
      throw new PetitionsImportError(
        'PETITIONS_TARGET_OBJECT_MISMATCH',
        'Copied Petitions object does not match reviewed evidence',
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

export const inspectPetitionsTargetObjects = async (options: {
  readonly objects: readonly PetitionsPlannedObject[]
  readonly copier?: PetitionsTargetObjectCopier | undefined
  readonly transfer: PetitionsObjectTransferReport
}): Promise<PetitionsObjectTransferReport> => {
  if (options.objects.length === 0) {
    return options.transfer
  }
  if (!options.copier) {
    throw new PetitionsImportError(
      'PETITIONS_TARGET_OBJECT_COPIER_REQUIRED',
      'Petitions reconciliation requires a target object inspector',
    )
  }
  const objects: PetitionsVerifiedObject[] = []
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
