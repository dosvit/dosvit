import { createHash } from 'node:crypto'

import type { Client } from 'pg'

import { SurveyImportError } from './survey-error'
import type {
  SurveyObjectTransferReport,
  SurveyPlannedObject,
} from './survey-model'

export type SurveyObjectStat = {
  readonly byteSize: number
  readonly sha256: string
}

export type SurveyTargetObjectInventoryItem = SurveyObjectStat & {
  readonly objectKey: string
}

export type SurveySourceObjectReader = {
  readonly read: (
    source: SurveyPlannedObject['source'],
  ) => Promise<Uint8Array | null>
}

export type SurveyTargetObjectCopier = {
  readonly inspect: (
    target: SurveyPlannedObject['target'],
  ) => Promise<SurveyObjectStat | null>
  readonly copy: (
    target: SurveyPlannedObject['target'],
    bytes: Uint8Array,
  ) => Promise<void>
  readonly remove: (target: SurveyPlannedObject['target']) => Promise<void>
  readonly inventory: (
    namespacePrefix: string,
  ) => Promise<readonly SurveyTargetObjectInventoryItem[]>
}

export type SurveyObjectTransfer = {
  readonly reader: SurveySourceObjectReader
  readonly copier: SurveyTargetObjectCopier
}

const emptyReport: SurveyObjectTransferReport = {
  verified: 0,
  copied: 0,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [],
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const readSource = async (
  reader: SurveySourceObjectReader,
  object: SurveyPlannedObject,
): Promise<Uint8Array> => {
  let bytes: Uint8Array | null
  try {
    bytes = await reader.read(object.source)
  } catch {
    throw new SurveyImportError(
      'SURVEY_SOURCE_OBJECT_READ_FAILED',
      'Survey source object reader failed',
    )
  }
  if (
    bytes === null ||
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength !== object.source.byteSize ||
    sha256(bytes) !== object.source.sha256
  ) {
    throw new SurveyImportError(
      bytes === null
        ? 'SURVEY_SOURCE_OBJECT_MISSING'
        : 'SURVEY_SOURCE_OBJECT_MISMATCH',
      'Survey source bytes are missing or disagree with reviewed evidence',
    )
  }
  return bytes
}

const inspectTarget = async (
  copier: SurveyTargetObjectCopier,
  object: SurveyPlannedObject,
): Promise<SurveyObjectStat | null> => {
  try {
    const actual = await copier.inspect(object.target)
    if (
      actual !== null &&
      (!Number.isSafeInteger(actual.byteSize) ||
        actual.byteSize < 0 ||
        !/^[a-f0-9]{64}$/u.test(actual.sha256))
    ) {
      throw new Error('invalid Survey target object stat')
    }
    return actual
  } catch {
    throw new SurveyImportError(
      'SURVEY_TARGET_OBJECT_INSPECTION_FAILED',
      'Survey target object inspection failed',
    )
  }
}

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

const matches = (
  actual: SurveyObjectStat,
  expected: SurveyPlannedObject['source'],
): boolean =>
  actual.byteSize === expected.byteSize && actual.sha256 === expected.sha256

export const transferSurveyObjects = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly objects: readonly SurveyPlannedObject[]
  readonly reader?: SurveySourceObjectReader | undefined
  readonly copier?: SurveyTargetObjectCopier | undefined
  readonly client?: Client | undefined
}): Promise<SurveyObjectTransferReport> => {
  if (options.objects.length === 0) return emptyReport
  if (!options.reader) {
    throw new SurveyImportError(
      'SURVEY_SOURCE_OBJECT_READER_REQUIRED',
      'Media-bearing Survey import requires a source object reader',
    )
  }
  const verified: SurveyObjectTransferReport['objects'][number][] = []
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
    throw new SurveyImportError(
      'SURVEY_TARGET_OBJECT_COPIER_REQUIRED',
      'Survey apply requires a target object copier and tenant connection',
    )
  }
  let copied = 0
  let replacedOrphans = 0
  let unchanged = 0
  const transferred: SurveyObjectTransferReport['objects'][number][] = []
  for (const object of options.objects) {
    const bytes = await readSource(options.reader, object)
    let actual = await inspectTarget(options.copier, object)
    if (actual && matches(actual, object.source)) {
      unchanged += 1
    } else {
      if (await metadataExists(options.client, object.target.objectId)) {
        throw new SurveyImportError(
          'SURVEY_TARGET_OBJECT_CONFLICT',
          'Committed Survey object metadata disagrees with target bytes',
        )
      }
      try {
        if (actual) await options.copier.remove(object.target)
        await options.copier.copy(object.target, bytes)
      } catch {
        throw new SurveyImportError(
          'SURVEY_TARGET_OBJECT_COPY_FAILED',
          'Survey target object copy failed',
        )
      }
      copied += 1
      if (actual) replacedOrphans += 1
      actual = await inspectTarget(options.copier, object)
    }
    if (!actual || !matches(actual, object.source)) {
      throw new SurveyImportError(
        'SURVEY_TARGET_OBJECT_READBACK_MISMATCH',
        'Survey target object failed byte-size/hash readback',
      )
    }
    transferred.push({
      objectId: object.target.objectId,
      byteSize: actual.byteSize,
      sha256: actual.sha256,
    })
  }
  const namespacePrefix = `originals/${options.objects[0]?.target.objectKey.split('/').slice(1, 3).join('/') ?? ''}/`
  let inventory: readonly SurveyTargetObjectInventoryItem[]
  try {
    inventory = await options.copier.inventory(namespacePrefix)
  } catch {
    throw new SurveyImportError(
      'SURVEY_TARGET_OBJECT_INVENTORY_FAILED',
      'Survey target object namespace inventory failed',
    )
  }
  const expected = new Map(
    options.objects.map((object) => [object.target.objectKey, object]),
  )
  const actualKeys = new Set<string>()
  for (const item of inventory) {
    if (
      !item.objectKey.startsWith(namespacePrefix) ||
      actualKeys.has(item.objectKey) ||
      !Number.isSafeInteger(item.byteSize) ||
      item.byteSize < 0 ||
      !/^[a-f0-9]{64}$/u.test(item.sha256)
    ) {
      throw new SurveyImportError(
        'SURVEY_TARGET_OBJECT_INVENTORY_INVALID',
        'Survey target namespace inventory is malformed',
      )
    }
    actualKeys.add(item.objectKey)
    const planned = expected.get(item.objectKey)
    if (!planned || !matches(item, planned.source)) {
      throw new SurveyImportError(
        'SURVEY_TARGET_OBJECT_NAMESPACE_MISMATCH',
        'Survey target namespace contains orphan or mismatched bytes',
      )
    }
  }
  if (actualKeys.size !== expected.size) {
    throw new SurveyImportError(
      'SURVEY_TARGET_OBJECT_NAMESPACE_MISMATCH',
      'Survey target namespace does not contain exactly the planned objects',
    )
  }
  return {
    verified: verified.length,
    copied,
    replacedOrphans,
    unchanged,
    objects: transferred,
  }
}

export const inspectSurveyTargetObjects = async (options: {
  readonly objects: readonly SurveyPlannedObject[]
  readonly copier: SurveyTargetObjectCopier
  readonly namespacePrefix: string
  readonly transfer: SurveyObjectTransferReport
}): Promise<SurveyObjectTransferReport> => {
  let inventory: readonly SurveyTargetObjectInventoryItem[]
  try {
    inventory = await options.copier.inventory(options.namespacePrefix)
  } catch {
    throw new SurveyImportError(
      'SURVEY_TARGET_OBJECT_INVENTORY_FAILED',
      'Survey target object namespace inventory failed',
    )
  }
  const objectIds = new Map(
    options.objects.map(({ target }) => [target.objectKey, target.objectId]),
  )
  const keys = new Set<string>()
  const objects = inventory.map((item) => {
    if (
      !item.objectKey.startsWith(options.namespacePrefix) ||
      keys.has(item.objectKey) ||
      !Number.isSafeInteger(item.byteSize) ||
      item.byteSize < 0 ||
      !/^[a-f0-9]{64}$/u.test(item.sha256)
    ) {
      throw new SurveyImportError(
        'SURVEY_TARGET_OBJECT_INVENTORY_INVALID',
        'Survey target object namespace inventory is malformed',
      )
    }
    keys.add(item.objectKey)
    return {
      objectId:
        objectIds.get(item.objectKey) ??
        `unexpected-object-key:${item.objectKey}`,
      byteSize: item.byteSize,
      sha256: item.sha256,
    }
  })
  return { ...options.transfer, objects }
}
