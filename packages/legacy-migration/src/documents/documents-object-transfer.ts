import { createHash } from 'node:crypto'

import type { Client } from 'pg'

import { DocumentsLegacyImportError } from './documents-error'
import type {
  DocumentsObjectTransferReport,
  DocumentsPlannedObject,
  DocumentsVerifiedObject,
} from './documents-model'

export type DocumentsObjectStat = {
  readonly byteSize: number
  readonly sha256: string
}

export type DocumentsSourceObjectReader = {
  readonly read: (
    source: DocumentsPlannedObject['source'],
  ) => Promise<Uint8Array | null>
}

export type DocumentsTargetObjectCopier = {
  readonly inspect: (
    target: DocumentsPlannedObject['target'],
  ) => Promise<DocumentsObjectStat | null>
  readonly copy: (
    target: DocumentsPlannedObject['target'],
    bytes: Uint8Array,
  ) => Promise<void>
  readonly remove: (target: DocumentsPlannedObject['target']) => Promise<void>
}

export type DocumentsObjectTransfer = {
  readonly reader: DocumentsSourceObjectReader
  readonly copier: DocumentsTargetObjectCopier
}

const emptyReport: DocumentsObjectTransferReport = {
  verified: 0,
  copied: 0,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [],
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const readVerifiedSource = async (
  reader: DocumentsSourceObjectReader,
  object: DocumentsPlannedObject,
): Promise<Uint8Array> => {
  let bytes: Uint8Array | null
  try {
    bytes = await reader.read(object.source)
  } catch {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_SOURCE_OBJECT_READ_FAILED',
      'Documents source object reader failed',
    )
  }
  if (bytes === null) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_SOURCE_OBJECT_MISSING',
      'A connected Documents source object is missing',
    )
  }
  if (
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength !== object.source.byteSize ||
    sha256(bytes) !== object.source.sha256
  ) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_SOURCE_OBJECT_MISMATCH',
      'Documents source bytes disagree with reviewed size or SHA-256',
    )
  }
  return bytes
}

const inspectTarget = async (
  copier: DocumentsTargetObjectCopier,
  object: DocumentsPlannedObject,
): Promise<DocumentsObjectStat | null> => {
  let stat: DocumentsObjectStat | null
  try {
    stat = await copier.inspect(object.target)
  } catch {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_TARGET_OBJECT_INSPECTION_FAILED',
      'Documents target object inspection failed',
    )
  }
  if (stat === null) return null
  if (
    !Number.isSafeInteger(stat.byteSize) ||
    stat.byteSize < 0 ||
    !/^[a-f0-9]{64}$/u.test(stat.sha256)
  ) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_TARGET_OBJECT_STAT_INVALID',
      'Documents target object inspection returned invalid evidence',
    )
  }
  return stat
}

const matches = (
  actual: DocumentsObjectStat,
  expected: DocumentsPlannedObject['source'],
): boolean =>
  actual.byteSize === expected.byteSize && actual.sha256 === expected.sha256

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

const copyTarget = async (
  copier: DocumentsTargetObjectCopier,
  object: DocumentsPlannedObject,
  bytes: Uint8Array,
  removeFirst: boolean,
): Promise<void> => {
  try {
    if (removeFirst) await copier.remove(object.target)
    await copier.copy(object.target, bytes)
  } catch {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_TARGET_OBJECT_COPY_FAILED',
      'Documents target object copy failed',
    )
  }
}

export const transferDocumentsObjects = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly objects: readonly DocumentsPlannedObject[]
  readonly reader?: DocumentsSourceObjectReader | undefined
  readonly copier?: DocumentsTargetObjectCopier | undefined
  readonly client?: Client | undefined
}): Promise<DocumentsObjectTransferReport> => {
  if (options.objects.length === 0) return emptyReport
  if (!options.reader) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_SOURCE_OBJECT_READER_REQUIRED',
      'Object-bearing Documents import requires a source-object reader',
    )
  }
  const verified: DocumentsVerifiedObject[] = []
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
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_TARGET_OBJECT_COPIER_REQUIRED',
      'Documents apply requires a target copier and tenant connection',
    )
  }
  let copied = 0
  let replacedOrphans = 0
  let unchanged = 0
  const objects: DocumentsVerifiedObject[] = []
  for (const object of options.objects) {
    const bytes = await readVerifiedSource(options.reader, object)
    let actual = await inspectTarget(options.copier, object)
    if (actual && matches(actual, object.source)) {
      unchanged += 1
    } else {
      if (
        actual &&
        (await targetMetadataExists(options.client, object.target.objectId))
      ) {
        throw new DocumentsLegacyImportError(
          'DOCUMENTS_TARGET_OBJECT_CONFLICT',
          'Committed Documents object metadata disagrees with target bytes',
        )
      }
      await copyTarget(options.copier, object, bytes, actual !== null)
      copied += 1
      replacedOrphans += actual === null ? 0 : 1
      actual = await inspectTarget(options.copier, object)
    }
    if (!actual || !matches(actual, object.source)) {
      throw new DocumentsLegacyImportError(
        'DOCUMENTS_TARGET_OBJECT_MISMATCH',
        'Copied Documents object does not match reviewed evidence',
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

export const inspectDocumentsTargetObjects = async (options: {
  readonly objects: readonly DocumentsPlannedObject[]
  readonly copier?: DocumentsTargetObjectCopier | undefined
  readonly transfer: DocumentsObjectTransferReport
}): Promise<DocumentsObjectTransferReport> => {
  if (options.objects.length === 0) return options.transfer
  if (!options.copier) {
    throw new DocumentsLegacyImportError(
      'DOCUMENTS_TARGET_OBJECT_COPIER_REQUIRED',
      'Documents reconciliation requires a target-object inspector',
    )
  }
  const objects: DocumentsVerifiedObject[] = []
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
