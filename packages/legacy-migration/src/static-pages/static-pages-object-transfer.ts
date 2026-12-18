import { createHash } from 'node:crypto'

import type { Client } from 'pg'

import { StaticPagesImportError } from './static-pages-error'
import type {
  StaticPagesObjectTransferReport,
  StaticPagesPlannedObject,
  StaticPagesVerifiedObject,
} from './static-pages-model'

export type StaticPagesObjectStat = {
  readonly byteSize: number
  readonly sha256: string
}

export type StaticPagesSourceObjectReader = {
  /**
   * The reader must resolve only the exact reviewed storage-area/object-key
   * coordinate. A missing object returns null; callers never derive a path.
   */
  readonly read: (
    source: StaticPagesPlannedObject['source'],
  ) => Promise<Uint8Array | null>
}

export type StaticPagesTargetObjectCopier = {
  readonly inspect: (
    target: StaticPagesPlannedObject['target'],
  ) => Promise<StaticPagesObjectStat | null>
  readonly copy: (
    target: StaticPagesPlannedObject['target'],
    bytes: Uint8Array,
  ) => Promise<void>
  readonly remove: (target: StaticPagesPlannedObject['target']) => Promise<void>
}

export type StaticPagesObjectTransfer = {
  readonly reader: StaticPagesSourceObjectReader
  readonly copier: StaticPagesTargetObjectCopier
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const checksumPattern = /^[a-f0-9]{64}$/u

const statMatches = (
  actual: StaticPagesObjectStat,
  expected: StaticPagesPlannedObject['source'],
): boolean =>
  actual.byteSize === expected.byteSize && actual.sha256 === expected.sha256

const readVerifiedSource = async (
  reader: StaticPagesSourceObjectReader,
  object: StaticPagesPlannedObject,
): Promise<Uint8Array> => {
  let bytes: Uint8Array | null
  try {
    bytes = await reader.read(object.source)
  } catch {
    throw new StaticPagesImportError(
      'STATIC_PAGES_SOURCE_OBJECT_READ_FAILED',
      'Static Pages source object reader failed',
    )
  }
  if (bytes === null) {
    throw new StaticPagesImportError(
      'STATIC_PAGES_SOURCE_OBJECT_MISSING',
      'A checksummed Static Pages source object is missing',
    )
  }
  if (!(bytes instanceof Uint8Array)) {
    throw new StaticPagesImportError(
      'STATIC_PAGES_SOURCE_OBJECT_INVALID',
      'Static Pages source object reader returned invalid bytes',
    )
  }
  if (
    bytes.byteLength !== object.source.byteSize ||
    sha256(bytes) !== object.source.sha256
  ) {
    throw new StaticPagesImportError(
      'STATIC_PAGES_SOURCE_OBJECT_MISMATCH',
      'Static Pages source object bytes do not match the reviewed size and SHA-256',
    )
  }
  return bytes
}

const inspectTargetObject = async (
  copier: StaticPagesTargetObjectCopier,
  object: StaticPagesPlannedObject,
): Promise<StaticPagesObjectStat | null> => {
  let stat: StaticPagesObjectStat | null
  try {
    stat = await copier.inspect(object.target)
  } catch {
    throw new StaticPagesImportError(
      'STATIC_PAGES_TARGET_OBJECT_INSPECTION_FAILED',
      'Static Pages target object inspection failed',
    )
  }
  if (stat === null) {
    return null
  }
  if (
    typeof stat !== 'object' ||
    !Number.isSafeInteger(stat.byteSize) ||
    stat.byteSize < 0 ||
    !checksumPattern.test(stat.sha256)
  ) {
    throw new StaticPagesImportError(
      'STATIC_PAGES_TARGET_OBJECT_STAT_INVALID',
      'Static Pages target object inspection returned invalid evidence',
    )
  }
  return stat
}

const copyTargetObject = async (
  copier: StaticPagesTargetObjectCopier,
  object: StaticPagesPlannedObject,
  bytes: Uint8Array,
): Promise<void> => {
  try {
    await copier.copy(object.target, bytes)
  } catch {
    throw new StaticPagesImportError(
      'STATIC_PAGES_TARGET_OBJECT_COPY_FAILED',
      'Static Pages target object copy failed',
    )
  }
}

const removeTargetObject = async (
  copier: StaticPagesTargetObjectCopier,
  object: StaticPagesPlannedObject,
): Promise<void> => {
  try {
    await copier.remove(object.target)
  } catch {
    throw new StaticPagesImportError(
      'STATIC_PAGES_TARGET_OBJECT_REMOVE_FAILED',
      'Static Pages orphaned target object removal failed',
    )
  }
}

const targetMetadataExists = async (
  client: Client,
  objectId: string,
): Promise<boolean> => {
  const result = await client.query<{ readonly id: string }>({
    text: 'select id::text from stored_objects where id = $1',
    values: [objectId],
  })
  return result.rows.length > 0
}

const emptyReport: StaticPagesObjectTransferReport = {
  verified: 0,
  copied: 0,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [],
}

export const transferStaticPagesObjects = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly objects: readonly StaticPagesPlannedObject[]
  readonly reader?: StaticPagesSourceObjectReader | undefined
  readonly copier?: StaticPagesTargetObjectCopier | undefined
  readonly client?: Client | undefined
}): Promise<StaticPagesObjectTransferReport> => {
  if (options.objects.length === 0) {
    return emptyReport
  }
  if (!options.reader) {
    throw new StaticPagesImportError(
      'STATIC_PAGES_SOURCE_OBJECT_READER_REQUIRED',
      'Asset-bearing Static Pages migration requires an explicit source-object reader',
    )
  }

  const sourceObjects: StaticPagesVerifiedObject[] = []
  for (const object of options.objects) {
    const bytes = await readVerifiedSource(options.reader, object)
    sourceObjects.push({
      objectId: object.target.objectId,
      byteSize: bytes.byteLength,
      sha256: object.source.sha256,
    })
  }
  if (options.mode === 'dry-run') {
    return {
      ...emptyReport,
      verified: sourceObjects.length,
      objects: sourceObjects,
    }
  }
  if (!options.copier || !options.client) {
    throw new StaticPagesImportError(
      'STATIC_PAGES_TARGET_OBJECT_COPIER_REQUIRED',
      'Static Pages apply requires an explicit target-object copier and tenant connection',
    )
  }

  let copied = 0
  let replacedOrphans = 0
  let unchanged = 0
  const targetObjects: StaticPagesVerifiedObject[] = []
  for (const object of options.objects) {
    const bytes = await readVerifiedSource(options.reader, object)
    let actual = await inspectTargetObject(options.copier, object)
    if (actual && statMatches(actual, object.source)) {
      unchanged += 1
    } else {
      if (
        actual &&
        (await targetMetadataExists(options.client, object.target.objectId))
      ) {
        throw new StaticPagesImportError(
          'STATIC_PAGES_TARGET_OBJECT_CONFLICT',
          'A referenced Static Pages target object disagrees with reviewed source bytes',
        )
      }
      if (actual) {
        await removeTargetObject(options.copier, object)
        replacedOrphans += 1
      }
      await copyTargetObject(options.copier, object, bytes)
      copied += 1
      actual = await inspectTargetObject(options.copier, object)
    }
    if (!actual || !statMatches(actual, object.source)) {
      throw new StaticPagesImportError(
        'STATIC_PAGES_TARGET_OBJECT_MISMATCH',
        'Copied Static Pages target object does not match reviewed size and SHA-256',
      )
    }
    targetObjects.push({
      objectId: object.target.objectId,
      byteSize: actual.byteSize,
      sha256: actual.sha256,
    })
  }

  return {
    verified: sourceObjects.length,
    copied,
    replacedOrphans,
    unchanged,
    objects: targetObjects,
  }
}

export const inspectStaticPagesTargetObjects = async (options: {
  readonly objects: readonly StaticPagesPlannedObject[]
  readonly copier?: StaticPagesTargetObjectCopier | undefined
  readonly transfer: StaticPagesObjectTransferReport
}): Promise<StaticPagesObjectTransferReport> => {
  if (options.objects.length === 0) {
    return options.transfer
  }
  if (!options.copier) {
    throw new StaticPagesImportError(
      'STATIC_PAGES_TARGET_OBJECT_COPIER_REQUIRED',
      'Static Pages target reconciliation requires an explicit object copier',
    )
  }
  const objects: StaticPagesVerifiedObject[] = []
  for (const object of options.objects) {
    const actual = await inspectTargetObject(options.copier, object)
    if (actual) {
      objects.push({
        objectId: object.target.objectId,
        byteSize: actual.byteSize,
        sha256: actual.sha256,
      })
    }
  }
  return {
    ...options.transfer,
    objects,
  }
}
