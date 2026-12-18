import { createHash } from 'node:crypto'

import type { Client } from 'pg'

import { CommunityStructureImportError } from './community-structure-error'
import type {
  CommunityStructureObjectTransferReport,
  CommunityStructurePlannedObject,
} from './community-structure-model'

export type CommunityStructureObjectStat = {
  readonly byteSize: number
  readonly sha256: string
}

export type CommunityStructureTargetObjectInventoryItem =
  CommunityStructureObjectStat & {
    readonly objectKey: string
  }

export type CommunityStructureSourceObjectReader = {
  readonly read: (
    source: CommunityStructurePlannedObject['source'],
  ) => Promise<Uint8Array | null>
}

export type CommunityStructureTargetObjectCopier = {
  readonly inspect: (
    target: CommunityStructurePlannedObject['target'],
  ) => Promise<CommunityStructureObjectStat | null>
  readonly copy: (
    target: CommunityStructurePlannedObject['target'],
    bytes: Uint8Array,
  ) => Promise<void>
  readonly remove: (
    target: CommunityStructurePlannedObject['target'],
  ) => Promise<void>
  readonly inventory: (
    namespacePrefix: string,
  ) => Promise<readonly CommunityStructureTargetObjectInventoryItem[]>
}

export type CommunityStructureObjectTransfer = {
  readonly reader: CommunityStructureSourceObjectReader
  readonly copier: CommunityStructureTargetObjectCopier
}

const emptyReport: CommunityStructureObjectTransferReport = {
  verified: 0,
  copied: 0,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [],
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const readSource = async (
  reader: CommunityStructureSourceObjectReader,
  object: CommunityStructurePlannedObject,
): Promise<Uint8Array> => {
  let bytes: Uint8Array | null
  try {
    bytes = await reader.read(object.source)
  } catch {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_SOURCE_OBJECT_READ_FAILED',
      'Community Structure source object reader failed',
    )
  }
  if (
    bytes === null ||
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength !== object.source.byteSize ||
    sha256(bytes) !== object.source.sha256
  ) {
    throw new CommunityStructureImportError(
      bytes === null
        ? 'COMMUNITY_STRUCTURE_SOURCE_OBJECT_MISSING'
        : 'COMMUNITY_STRUCTURE_SOURCE_OBJECT_MISMATCH',
      'Community Structure source bytes are missing or disagree with reviewed evidence',
    )
  }
  return bytes
}

const inspectTarget = async (
  copier: CommunityStructureTargetObjectCopier,
  object: CommunityStructurePlannedObject,
): Promise<CommunityStructureObjectStat | null> => {
  try {
    const actual = await copier.inspect(object.target)
    if (
      actual !== null &&
      (!Number.isSafeInteger(actual.byteSize) ||
        actual.byteSize < 0 ||
        !/^[a-f0-9]{64}$/u.test(actual.sha256))
    ) {
      throw new Error('Invalid Community Structure target object stat')
    }
    return actual
  } catch {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_TARGET_OBJECT_INSPECTION_FAILED',
      'Community Structure target object inspection failed',
    )
  }
}

const inspectTargetInventory = async (
  copier: CommunityStructureTargetObjectCopier,
  namespacePrefix: string,
): Promise<readonly CommunityStructureTargetObjectInventoryItem[]> => {
  try {
    const inventory = await copier.inventory(namespacePrefix)
    if (!Array.isArray(inventory)) {
      throw new Error('Invalid Community Structure object inventory')
    }
    const keys = new Set<string>()
    for (const item of inventory) {
      if (
        !item.objectKey.startsWith(namespacePrefix) ||
        keys.has(item.objectKey) ||
        !Number.isSafeInteger(item.byteSize) ||
        item.byteSize < 0 ||
        !/^[a-f0-9]{64}$/u.test(item.sha256)
      ) {
        throw new Error('Invalid Community Structure object inventory')
      }
      keys.add(item.objectKey)
    }
    return inventory
  } catch {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_TARGET_OBJECT_INVENTORY_FAILED',
      'Community Structure target object namespace inventory failed',
    )
  }
}

const matches = (
  actual: CommunityStructureObjectStat,
  expected: CommunityStructurePlannedObject['source'],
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

export const transferCommunityStructureObjects = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly objects: readonly CommunityStructurePlannedObject[]
  readonly reader?: CommunityStructureSourceObjectReader | undefined
  readonly copier?: CommunityStructureTargetObjectCopier | undefined
  readonly client?: Client | undefined
}): Promise<CommunityStructureObjectTransferReport> => {
  if (options.objects.length === 0) return emptyReport
  if (!options.reader) {
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_SOURCE_OBJECT_READER_REQUIRED',
      'Media-bearing Community Structure import requires a source object reader',
    )
  }

  const verified: CommunityStructureObjectTransferReport['objects'][number][] =
    []
  for (const object of options.objects) {
    const bytes = await readSource(options.reader, object)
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
    throw new CommunityStructureImportError(
      'COMMUNITY_STRUCTURE_TARGET_OBJECT_COPIER_REQUIRED',
      'Community Structure apply requires a target object copier and tenant connection',
    )
  }

  let copied = 0
  let replacedOrphans = 0
  let unchanged = 0
  const objects: CommunityStructureObjectTransferReport['objects'][number][] =
    []
  for (const object of options.objects) {
    const bytes = await readSource(options.reader, object)
    let actual = await inspectTarget(options.copier, object)
    if (actual && matches(actual, object.source)) {
      unchanged += 1
    } else {
      if (await metadataExists(options.client, object.target.objectId)) {
        throw new CommunityStructureImportError(
          'COMMUNITY_STRUCTURE_TARGET_OBJECT_CONFLICT',
          'Committed Community Structure metadata is missing bytes or disagrees with target bytes',
        )
      }
      try {
        if (actual) await options.copier.remove(object.target)
        await options.copier.copy(object.target, bytes)
      } catch {
        throw new CommunityStructureImportError(
          'COMMUNITY_STRUCTURE_TARGET_OBJECT_COPY_FAILED',
          'Community Structure target object copy failed',
        )
      }
      copied += 1
      if (actual) replacedOrphans += 1
      actual = await inspectTarget(options.copier, object)
    }
    if (!actual || !matches(actual, object.source)) {
      throw new CommunityStructureImportError(
        'COMMUNITY_STRUCTURE_TARGET_OBJECT_MISMATCH',
        'Copied Community Structure object does not match reviewed evidence',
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

export const inspectCommunityStructureTargetObjects = async (options: {
  readonly objects: readonly CommunityStructurePlannedObject[]
  readonly copier: CommunityStructureTargetObjectCopier
  readonly namespacePrefix: string
  readonly transfer: CommunityStructureObjectTransferReport
}): Promise<CommunityStructureObjectTransferReport> => {
  const objectIds = new Map(
    options.objects.map(({ target }) => [target.objectKey, target.objectId]),
  )
  const inventory = await inspectTargetInventory(
    options.copier,
    options.namespacePrefix,
  )
  return {
    ...options.transfer,
    objects: inventory.map((item) => ({
      objectId:
        objectIds.get(item.objectKey) ??
        `unexpected-object-key:${item.objectKey}`,
      byteSize: item.byteSize,
      sha256: item.sha256,
    })),
  }
}
