import { createHash } from 'node:crypto'

import type { Client } from 'pg'

import { EconomicProfileImportError } from './economic-profile-error'
import type {
  EconomicProfileObjectTransferReport,
  EconomicProfilePlannedObject,
  EconomicProfileVerifiedObject,
} from './economic-profile-model'

export type EconomicProfileObjectStat = {
  readonly byteSize: number
  readonly sha256: string
}

export type EconomicProfileSourceObjectReader = {
  readonly read: (
    source: EconomicProfilePlannedObject['source'],
  ) => Promise<Uint8Array | null>
}

export type EconomicProfileTargetObjectCopier = {
  readonly inspect: (
    target: EconomicProfilePlannedObject['target'],
  ) => Promise<EconomicProfileObjectStat | null>
  readonly copy: (
    target: EconomicProfilePlannedObject['target'],
    bytes: Uint8Array,
  ) => Promise<void>
  readonly remove: (
    target: EconomicProfilePlannedObject['target'],
  ) => Promise<void>
}

export type EconomicProfileObjectTransfer = {
  readonly reader: EconomicProfileSourceObjectReader
  readonly copier: EconomicProfileTargetObjectCopier
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const matches = (
  actual: EconomicProfileObjectStat,
  object: EconomicProfilePlannedObject,
): boolean =>
  actual.byteSize === object.source.byteSize &&
  actual.sha256 === object.source.sha256

const readVerifiedSource = async (
  reader: EconomicProfileSourceObjectReader,
  object: EconomicProfilePlannedObject,
): Promise<Uint8Array> => {
  let bytes: Uint8Array | null
  try {
    bytes = await reader.read(object.source)
  } catch {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_SOURCE_OBJECT_READ_FAILED',
      'Economic Profile source object reader failed',
    )
  }
  if (!(bytes instanceof Uint8Array)) {
    throw new EconomicProfileImportError(
      bytes === null
        ? 'ECONOMIC_PROFILE_SOURCE_OBJECT_MISSING'
        : 'ECONOMIC_PROFILE_SOURCE_OBJECT_INVALID',
      'Economic Profile source object is missing or invalid',
    )
  }
  if (
    bytes.byteLength !== object.source.byteSize ||
    sha256(bytes) !== object.source.sha256
  ) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_SOURCE_OBJECT_MISMATCH',
      'Economic Profile source bytes disagree with the immutable asset manifest',
    )
  }
  return bytes
}

const inspect = async (
  copier: EconomicProfileTargetObjectCopier,
  object: EconomicProfilePlannedObject,
): Promise<EconomicProfileObjectStat | null> => {
  let result: EconomicProfileObjectStat | null
  try {
    result = await copier.inspect(object.target)
  } catch {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_TARGET_OBJECT_INSPECTION_FAILED',
      'Economic Profile target object inspection failed',
    )
  }
  if (result === null) {
    return null
  }
  if (
    !Number.isSafeInteger(result.byteSize) ||
    result.byteSize < 0 ||
    !/^[a-f0-9]{64}$/u.test(result.sha256)
  ) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_TARGET_OBJECT_STAT_INVALID',
      'Economic Profile target object inspection returned invalid evidence',
    )
  }
  return result
}

const targetMetadataExists = async (
  client: Client,
  objectId: string,
): Promise<boolean> =>
  (
    await client.query({
      text: 'select id from stored_objects where id = $1',
      values: [objectId],
    })
  ).rows.length > 0

const emptyReport: EconomicProfileObjectTransferReport = {
  verified: 0,
  copied: 0,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [],
}

export const transferEconomicProfileObjects = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly objects: readonly EconomicProfilePlannedObject[]
  readonly reader?: EconomicProfileSourceObjectReader | undefined
  readonly copier?: EconomicProfileTargetObjectCopier | undefined
  readonly client?: Client | undefined
}): Promise<EconomicProfileObjectTransferReport> => {
  if (options.objects.length === 0) {
    return emptyReport
  }
  if (!options.reader) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_SOURCE_OBJECT_READER_REQUIRED',
      'Asset-bearing Economic Profile migration requires a source-object reader',
    )
  }
  const verified: EconomicProfileVerifiedObject[] = []
  const sourceBytes = new Map<string, Uint8Array>()
  for (const object of options.objects) {
    const bytes = await readVerifiedSource(options.reader, object)
    sourceBytes.set(object.target.objectId, bytes)
    verified.push({
      objectId: object.target.objectId,
      byteSize: bytes.byteLength,
      sha256: object.source.sha256,
    })
  }
  if (options.mode === 'dry-run') {
    return { ...emptyReport, verified: verified.length, objects: verified }
  }
  if (!options.copier || !options.client) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_TARGET_OBJECT_COPIER_REQUIRED',
      'Economic Profile apply requires a target-object copier and tenant connection',
    )
  }

  let copied = 0
  let replacedOrphans = 0
  let unchanged = 0
  const targetObjects: EconomicProfileVerifiedObject[] = []
  for (const object of options.objects) {
    const bytes = sourceBytes.get(object.target.objectId)
    if (!bytes) {
      throw new Error('Verified Economic Profile source bytes disappeared.')
    }
    let actual = await inspect(options.copier, object)
    if (actual && matches(actual, object)) {
      unchanged += 1
    } else {
      if (
        actual &&
        (await targetMetadataExists(options.client, object.target.objectId))
      ) {
        throw new EconomicProfileImportError(
          'ECONOMIC_PROFILE_TARGET_OBJECT_CONFLICT',
          'Referenced Economic Profile target object disagrees with source bytes',
        )
      }
      if (actual) {
        try {
          await options.copier.remove(object.target)
        } catch {
          throw new EconomicProfileImportError(
            'ECONOMIC_PROFILE_TARGET_OBJECT_REMOVE_FAILED',
            'Economic Profile orphan target object removal failed',
          )
        }
        replacedOrphans += 1
      }
      try {
        await options.copier.copy(object.target, bytes)
      } catch {
        throw new EconomicProfileImportError(
          'ECONOMIC_PROFILE_TARGET_OBJECT_COPY_FAILED',
          'Economic Profile target object copy failed',
        )
      }
      copied += 1
      actual = await inspect(options.copier, object)
    }
    if (!actual || !matches(actual, object)) {
      throw new EconomicProfileImportError(
        'ECONOMIC_PROFILE_TARGET_OBJECT_MISMATCH',
        'Economic Profile copied object does not match the asset manifest',
      )
    }
    targetObjects.push({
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
    objects: targetObjects,
  }
}

export const inspectEconomicProfileTargetObjects = async (options: {
  readonly objects: readonly EconomicProfilePlannedObject[]
  readonly copier?: EconomicProfileTargetObjectCopier | undefined
  readonly transfer: EconomicProfileObjectTransferReport
}): Promise<EconomicProfileObjectTransferReport> => {
  if (options.objects.length === 0) {
    return options.transfer
  }
  if (!options.copier) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_TARGET_OBJECT_COPIER_REQUIRED',
      'Economic Profile reconciliation requires a target-object copier',
    )
  }
  const objects: EconomicProfileVerifiedObject[] = []
  for (const object of options.objects) {
    const actual = await inspect(options.copier, object)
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
