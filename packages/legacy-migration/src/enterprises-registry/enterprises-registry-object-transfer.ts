import { createHash } from 'node:crypto'

import type { Client } from 'pg'

import { EnterprisesRegistryImportError } from './enterprises-registry-error'
import type {
  EnterprisesRegistryObjectTransferReport,
  EnterprisesRegistryPlannedObject,
} from './enterprises-registry-model'

export type EnterprisesRegistryObjectStat = {
  readonly byteSize: number
  readonly sha256: string
}

export type EnterprisesRegistrySourceObjectReader = {
  readonly read: (
    source: EnterprisesRegistryPlannedObject['source'],
  ) => Promise<Uint8Array | null>
}

export type EnterprisesRegistryTargetObjectCopier = {
  readonly inspect: (
    target: EnterprisesRegistryPlannedObject['target'],
  ) => Promise<EnterprisesRegistryObjectStat | null>
  readonly copy: (
    target: EnterprisesRegistryPlannedObject['target'],
    bytes: Uint8Array,
  ) => Promise<void>
  readonly remove: (
    target: EnterprisesRegistryPlannedObject['target'],
  ) => Promise<void>
}

export type EnterprisesRegistryObjectTransfer = {
  readonly reader: EnterprisesRegistrySourceObjectReader
  readonly copier: EnterprisesRegistryTargetObjectCopier
}

const emptyReport: EnterprisesRegistryObjectTransferReport = {
  verified: 0,
  copied: 0,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [],
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const readSource = async (
  reader: EnterprisesRegistrySourceObjectReader,
  object: EnterprisesRegistryPlannedObject,
): Promise<Uint8Array> => {
  let bytes: Uint8Array | null
  try {
    bytes = await reader.read(object.source)
  } catch {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_SOURCE_OBJECT_READ_FAILED',
      'Enterprises Registry source object reader failed',
    )
  }
  if (
    bytes === null ||
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength !== object.source.byteSize ||
    sha256(bytes) !== object.source.sha256
  ) {
    throw new EnterprisesRegistryImportError(
      bytes === null
        ? 'ENTERPRISES_REGISTRY_SOURCE_OBJECT_MISSING'
        : 'ENTERPRISES_REGISTRY_SOURCE_OBJECT_MISMATCH',
      'Enterprises Registry source bytes are missing or disagree with reviewed evidence',
    )
  }
  return bytes
}

const inspectTarget = async (
  copier: EnterprisesRegistryTargetObjectCopier,
  object: EnterprisesRegistryPlannedObject,
): Promise<EnterprisesRegistryObjectStat | null> => {
  try {
    const stat = await copier.inspect(object.target)
    if (
      stat !== null &&
      (!Number.isSafeInteger(stat.byteSize) ||
        stat.byteSize < 0 ||
        !/^[a-f0-9]{64}$/u.test(stat.sha256))
    ) {
      throw new Error('invalid stat')
    }
    return stat
  } catch {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_TARGET_OBJECT_INSPECTION_FAILED',
      'Enterprises Registry target object inspection failed',
    )
  }
}

const matches = (
  actual: EnterprisesRegistryObjectStat,
  source: EnterprisesRegistryPlannedObject['source'],
): boolean =>
  actual.byteSize === source.byteSize && actual.sha256 === source.sha256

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

export const transferEnterprisesRegistryObjects = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly objects: readonly EnterprisesRegistryPlannedObject[]
  readonly reader?: EnterprisesRegistrySourceObjectReader | undefined
  readonly copier?: EnterprisesRegistryTargetObjectCopier | undefined
  readonly client?: Client | undefined
}): Promise<EnterprisesRegistryObjectTransferReport> => {
  if (options.objects.length === 0) return emptyReport
  if (!options.reader) {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_SOURCE_OBJECT_READER_REQUIRED',
      'Asset-bearing Enterprises Registry import requires a source-object reader',
    )
  }
  const verified: EnterprisesRegistryObjectTransferReport['objects'][number][] =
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
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_TARGET_OBJECT_COPIER_REQUIRED',
      'Enterprises Registry apply requires a target object copier and tenant connection',
    )
  }

  let copied = 0
  let replacedOrphans = 0
  let unchanged = 0
  const objects: EnterprisesRegistryObjectTransferReport['objects'][number][] =
    []
  for (const object of options.objects) {
    const bytes = await readSource(options.reader, object)
    let actual = await inspectTarget(options.copier, object)
    if (actual && matches(actual, object.source)) {
      unchanged += 1
    } else {
      if (
        actual &&
        (await metadataExists(options.client, object.target.objectId))
      ) {
        throw new EnterprisesRegistryImportError(
          'ENTERPRISES_REGISTRY_TARGET_OBJECT_CONFLICT',
          'Committed Enterprises Registry object metadata disagrees with target bytes',
        )
      }
      try {
        if (actual) await options.copier.remove(object.target)
        await options.copier.copy(object.target, bytes)
      } catch {
        throw new EnterprisesRegistryImportError(
          'ENTERPRISES_REGISTRY_TARGET_OBJECT_COPY_FAILED',
          'Enterprises Registry target object copy failed',
        )
      }
      copied += 1
      if (actual) replacedOrphans += 1
      actual = await inspectTarget(options.copier, object)
    }
    if (!actual || !matches(actual, object.source)) {
      throw new EnterprisesRegistryImportError(
        'ENTERPRISES_REGISTRY_TARGET_OBJECT_MISMATCH',
        'Copied Enterprises Registry object does not match reviewed evidence',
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

export const inspectEnterprisesRegistryTargetObjects = async (options: {
  readonly objects: readonly EnterprisesRegistryPlannedObject[]
  readonly copier?: EnterprisesRegistryTargetObjectCopier | undefined
  readonly transfer: EnterprisesRegistryObjectTransferReport
}): Promise<EnterprisesRegistryObjectTransferReport> => {
  if (options.objects.length === 0) return options.transfer
  if (!options.copier) {
    throw new EnterprisesRegistryImportError(
      'ENTERPRISES_REGISTRY_TARGET_OBJECT_COPIER_REQUIRED',
      'Enterprises Registry reconciliation requires a target object inspector',
    )
  }
  const objects: EnterprisesRegistryObjectTransferReport['objects'][number][] =
    []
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
