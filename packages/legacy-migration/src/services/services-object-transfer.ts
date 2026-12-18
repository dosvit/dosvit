import { createHash } from 'node:crypto'

import type { Client } from 'pg'

import { ServicesImportError } from './services-error'
import type {
  ServicesObjectTransferReport,
  ServicesPlannedObject,
  ServicesVerifiedObject,
} from './services-model'

export type ServicesObjectStat = {
  readonly byteSize: number
  readonly sha256: string
}

export type ServicesSourceObjectReader = {
  readonly read: (
    source: ServicesPlannedObject['source'],
  ) => Promise<Uint8Array | null>
}

export type ServicesTargetObjectCopier = {
  readonly inspect: (
    target: ServicesPlannedObject['target'],
  ) => Promise<ServicesObjectStat | null>
  readonly copy: (
    target: ServicesPlannedObject['target'],
    bytes: Uint8Array,
  ) => Promise<void>
  readonly remove: (target: ServicesPlannedObject['target']) => Promise<void>
}

export type ServicesObjectTransfer = {
  readonly reader: ServicesSourceObjectReader
  readonly copier: ServicesTargetObjectCopier
}

const emptyReport: ServicesObjectTransferReport = {
  verified: 0,
  copied: 0,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [],
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const readVerifiedSource = async (
  reader: ServicesSourceObjectReader,
  object: ServicesPlannedObject,
): Promise<Uint8Array> => {
  let bytes: Uint8Array | null
  try {
    bytes = await reader.read(object.source)
  } catch {
    throw new ServicesImportError(
      'SERVICES_SOURCE_OBJECT_READ_FAILED',
      'Services source object reader failed',
    )
  }
  if (bytes === null) {
    throw new ServicesImportError(
      'SERVICES_SOURCE_OBJECT_MISSING',
      'A checksummed Services source object is missing',
    )
  }
  if (
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength !== object.source.byteSize ||
    sha256(bytes) !== object.source.sha256
  ) {
    throw new ServicesImportError(
      'SERVICES_SOURCE_OBJECT_MISMATCH',
      'Services source object bytes do not match the reviewed size and SHA-256',
    )
  }
  return bytes
}

const inspectTarget = async (
  copier: ServicesTargetObjectCopier,
  object: ServicesPlannedObject,
): Promise<ServicesObjectStat | null> => {
  let stat: ServicesObjectStat | null
  try {
    stat = await copier.inspect(object.target)
  } catch {
    throw new ServicesImportError(
      'SERVICES_TARGET_OBJECT_INSPECTION_FAILED',
      'Services target object inspection failed',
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
    throw new ServicesImportError(
      'SERVICES_TARGET_OBJECT_STAT_INVALID',
      'Services target object inspection returned invalid evidence',
    )
  }
  return stat
}

const statMatches = (
  actual: ServicesObjectStat,
  expected: ServicesPlannedObject['source'],
): boolean =>
  actual.byteSize === expected.byteSize && actual.sha256 === expected.sha256

const targetMetadataExists = async (
  client: Client,
  objectId: string,
): Promise<boolean> => {
  const result = await client.query({
    text: 'select id from stored_objects where id = $1',
    values: [objectId],
  })
  return result.rows.length > 0
}

const replaceTarget = async (
  copier: ServicesTargetObjectCopier,
  object: ServicesPlannedObject,
  bytes: Uint8Array,
  remove: boolean,
): Promise<void> => {
  try {
    if (remove) {
      await copier.remove(object.target)
    }
    await copier.copy(object.target, bytes)
  } catch {
    throw new ServicesImportError(
      'SERVICES_TARGET_OBJECT_COPY_FAILED',
      'Services target object replacement failed',
    )
  }
}

export const transferServicesObjects = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly objects: readonly ServicesPlannedObject[]
  readonly reader?: ServicesSourceObjectReader | undefined
  readonly copier?: ServicesTargetObjectCopier | undefined
  readonly client?: Client | undefined
}): Promise<ServicesObjectTransferReport> => {
  if (options.objects.length === 0) {
    return emptyReport
  }
  if (!options.reader) {
    throw new ServicesImportError(
      'SERVICES_SOURCE_OBJECT_READER_REQUIRED',
      'Asset-bearing Services migration requires an explicit source-object reader',
    )
  }

  const verified: ServicesVerifiedObject[] = []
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
  if (!options.client || !options.copier) {
    throw new ServicesImportError(
      'SERVICES_TARGET_OBJECT_COPIER_REQUIRED',
      'Services apply requires an explicit target-object copier and tenant connection',
    )
  }

  let copied = 0
  let replacedOrphans = 0
  let unchanged = 0
  const objects: ServicesVerifiedObject[] = []
  for (const object of options.objects) {
    const bytes = await readVerifiedSource(options.reader, object)
    let actual = await inspectTarget(options.copier, object)
    if (actual && statMatches(actual, object.source)) {
      unchanged += 1
    } else {
      if (
        actual &&
        (await targetMetadataExists(options.client, object.target.objectId))
      ) {
        throw new ServicesImportError(
          'SERVICES_TARGET_OBJECT_CONFLICT',
          'Committed Services object metadata disagrees with target bytes',
        )
      }
      await replaceTarget(options.copier, object, bytes, actual !== null)
      copied += 1
      replacedOrphans += actual === null ? 0 : 1
      actual = await inspectTarget(options.copier, object)
    }
    if (!actual || !statMatches(actual, object.source)) {
      throw new ServicesImportError(
        'SERVICES_TARGET_OBJECT_MISMATCH',
        'Copied Services target object does not match reviewed evidence',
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

export const inspectServicesTargetObjects = async (options: {
  readonly objects: readonly ServicesPlannedObject[]
  readonly copier?: ServicesTargetObjectCopier | undefined
  readonly transfer: ServicesObjectTransferReport
}): Promise<ServicesObjectTransferReport> => {
  if (options.objects.length === 0) {
    return options.transfer
  }
  if (!options.copier) {
    throw new ServicesImportError(
      'SERVICES_TARGET_OBJECT_COPIER_REQUIRED',
      'Services target reconciliation requires an explicit object copier',
    )
  }
  const objects: ServicesVerifiedObject[] = []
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
