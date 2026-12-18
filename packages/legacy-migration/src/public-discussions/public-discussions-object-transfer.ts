import { createHash } from 'node:crypto'

import type { Client } from 'pg'

import { PublicDiscussionsImportError } from './public-discussions-error'
import type {
  PublicDiscussionsObjectTransferReport,
  PublicDiscussionsPlannedObject,
} from './public-discussions-model'

export type PublicDiscussionsObjectStat = {
  readonly byteSize: number
  readonly sha256: string
}

export type PublicDiscussionsTargetObjectInventoryItem =
  PublicDiscussionsObjectStat & {
    readonly objectKey: string
  }

export type PublicDiscussionsSourceObjectReader = {
  readonly read: (
    source: PublicDiscussionsPlannedObject['source'],
  ) => Promise<Uint8Array | null>
}

export type PublicDiscussionsTargetObjectCopier = {
  readonly inspect: (
    target: PublicDiscussionsPlannedObject['target'],
  ) => Promise<PublicDiscussionsObjectStat | null>
  readonly copy: (
    target: PublicDiscussionsPlannedObject['target'],
    bytes: Uint8Array,
  ) => Promise<void>
  readonly remove: (
    target: PublicDiscussionsPlannedObject['target'],
  ) => Promise<void>
  readonly inventory: (
    namespacePrefix: string,
  ) => Promise<readonly PublicDiscussionsTargetObjectInventoryItem[]>
}

export type PublicDiscussionsObjectTransfer = {
  readonly reader: PublicDiscussionsSourceObjectReader
  readonly copier: PublicDiscussionsTargetObjectCopier
}

const emptyReport: PublicDiscussionsObjectTransferReport = {
  verified: 0,
  copied: 0,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [],
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const readSource = async (
  reader: PublicDiscussionsSourceObjectReader,
  object: PublicDiscussionsPlannedObject,
): Promise<Uint8Array> => {
  let bytes: Uint8Array | null
  try {
    bytes = await reader.read(object.source)
  } catch {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_SOURCE_OBJECT_READ_FAILED',
      'Public Discussions source object reader failed',
    )
  }
  if (
    bytes === null ||
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength !== object.source.byteSize ||
    sha256(bytes) !== object.source.sha256
  ) {
    throw new PublicDiscussionsImportError(
      bytes === null
        ? 'PUBLIC_DISCUSSIONS_SOURCE_OBJECT_MISSING'
        : 'PUBLIC_DISCUSSIONS_SOURCE_OBJECT_MISMATCH',
      'Public Discussions source bytes are missing or disagree with reviewed evidence',
    )
  }
  return bytes
}

const validStat = (value: PublicDiscussionsObjectStat): boolean =>
  Number.isSafeInteger(value.byteSize) &&
  value.byteSize >= 0 &&
  /^[a-f0-9]{64}$/u.test(value.sha256)

const inspectTarget = async (
  copier: PublicDiscussionsTargetObjectCopier,
  object: PublicDiscussionsPlannedObject,
): Promise<PublicDiscussionsObjectStat | null> => {
  try {
    const actual = await copier.inspect(object.target)
    if (actual !== null && !validStat(actual)) {
      throw new Error('Invalid target object stat')
    }
    return actual
  } catch {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_TARGET_OBJECT_INSPECTION_FAILED',
      'Public Discussions target object inspection failed',
    )
  }
}

const inspectInventory = async (
  copier: PublicDiscussionsTargetObjectCopier,
  namespacePrefix: string,
): Promise<readonly PublicDiscussionsTargetObjectInventoryItem[]> => {
  try {
    const inventory = await copier.inventory(namespacePrefix)
    if (!Array.isArray(inventory)) throw new Error('Invalid inventory')
    const keys = new Set<string>()
    for (const item of inventory) {
      if (
        typeof item.objectKey !== 'string' ||
        !item.objectKey.startsWith(namespacePrefix) ||
        keys.has(item.objectKey) ||
        !validStat(item)
      ) {
        throw new Error('Invalid inventory item')
      }
      keys.add(item.objectKey)
    }
    return inventory
  } catch {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_TARGET_OBJECT_INVENTORY_FAILED',
      'Public Discussions target object namespace inventory failed',
    )
  }
}

const matches = (
  actual: PublicDiscussionsObjectStat,
  expected: PublicDiscussionsPlannedObject['source'],
): boolean =>
  actual.byteSize === expected.byteSize && actual.sha256 === expected.sha256

const metadataExists = async (
  client: Client,
  objectId: string,
): Promise<boolean> =>
  (
    await client.query({
      text: 'select id from stored_objects where id = $1',
      values: [objectId],
    })
  ).rows.length > 0

const assertExactInventory = (
  inventory: readonly PublicDiscussionsTargetObjectInventoryItem[],
  objects: readonly PublicDiscussionsPlannedObject[],
): void => {
  const actual = new Map(inventory.map((item) => [item.objectKey, item]))
  if (actual.size !== objects.length) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_TARGET_OBJECT_NAMESPACE_MISMATCH',
      'Public Discussions target object namespace contains missing or extra keys',
    )
  }
  for (const object of objects) {
    const item = actual.get(object.target.objectKey)
    if (!item || !matches(item, object.source)) {
      throw new PublicDiscussionsImportError(
        'PUBLIC_DISCUSSIONS_TARGET_OBJECT_NAMESPACE_MISMATCH',
        'Public Discussions target object namespace bytes disagree with the immutable plan',
      )
    }
  }
}

export const transferPublicDiscussionsObjects = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly objects: readonly PublicDiscussionsPlannedObject[]
  readonly reader?: PublicDiscussionsSourceObjectReader | undefined
  readonly copier?: PublicDiscussionsTargetObjectCopier | undefined
  readonly client?: Client | undefined
  readonly namespacePrefix: string
}): Promise<PublicDiscussionsObjectTransferReport> => {
  if (options.objects.length === 0) return emptyReport
  if (!options.reader) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_SOURCE_OBJECT_READER_REQUIRED',
      'Media-bearing Public Discussions import requires a source object reader',
    )
  }

  const sourceBytes = new Map<string, Uint8Array>()
  const verified: PublicDiscussionsObjectTransferReport['objects'][number][] =
    []
  for (const object of options.objects) {
    const bytes = await readSource(options.reader, object)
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
  if (!options.client || !options.copier) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_TARGET_OBJECT_COPIER_REQUIRED',
      'Public Discussions apply requires a target object copier and tenant connection',
    )
  }

  const before = await inspectInventory(options.copier, options.namespacePrefix)
  const expectedKeys = new Set(
    options.objects.map(({ target }) => target.objectKey),
  )
  if (before.some(({ objectKey }) => !expectedKeys.has(objectKey))) {
    throw new PublicDiscussionsImportError(
      'PUBLIC_DISCUSSIONS_TARGET_OBJECT_NAMESPACE_MISMATCH',
      'Public Discussions target namespace contains an object absent from the immutable plan',
    )
  }

  let copied = 0
  let replacedOrphans = 0
  let unchanged = 0
  const objects: PublicDiscussionsObjectTransferReport['objects'][number][] = []
  for (const object of options.objects) {
    const bytes = sourceBytes.get(object.target.objectId)
    if (!bytes) {
      throw new PublicDiscussionsImportError(
        'PUBLIC_DISCUSSIONS_SOURCE_OBJECT_MISSING',
        'Verified Public Discussions source bytes disappeared before copy',
      )
    }
    let actual = await inspectTarget(options.copier, object)
    if (actual && matches(actual, object.source)) {
      unchanged += 1
    } else {
      if (await metadataExists(options.client, object.target.objectId)) {
        throw new PublicDiscussionsImportError(
          'PUBLIC_DISCUSSIONS_TARGET_OBJECT_CONFLICT',
          'Committed Public Discussions object metadata is missing bytes or disagrees with target bytes',
        )
      }
      try {
        if (actual) await options.copier.remove(object.target)
        await options.copier.copy(object.target, bytes)
      } catch {
        throw new PublicDiscussionsImportError(
          'PUBLIC_DISCUSSIONS_TARGET_OBJECT_COPY_FAILED',
          'Public Discussions target object copy failed',
        )
      }
      copied += 1
      if (actual) replacedOrphans += 1
      actual = await inspectTarget(options.copier, object)
    }
    if (!actual || !matches(actual, object.source)) {
      throw new PublicDiscussionsImportError(
        'PUBLIC_DISCUSSIONS_TARGET_OBJECT_VERIFY_FAILED',
        'Public Discussions target bytes do not match after copy',
      )
    }
    objects.push({
      objectId: object.target.objectId,
      byteSize: actual.byteSize,
      sha256: actual.sha256,
    })
  }
  const after = await inspectInventory(options.copier, options.namespacePrefix)
  assertExactInventory(after, options.objects)
  return {
    verified: verified.length,
    copied,
    replacedOrphans,
    unchanged,
    objects,
  }
}

export const inspectPublicDiscussionsTargetObjects = async (input: {
  readonly copier: PublicDiscussionsTargetObjectCopier
  readonly namespacePrefix: string
  readonly objects: readonly PublicDiscussionsPlannedObject[]
}): Promise<readonly PublicDiscussionsTargetObjectInventoryItem[]> => {
  const inventory = await inspectInventory(input.copier, input.namespacePrefix)
  assertExactInventory(inventory, input.objects)
  return inventory
}
