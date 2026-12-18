import { createHash } from 'node:crypto'

import type { Client } from 'pg'

import { OpenBudgetImportError } from './open-budget-error'
import type {
  OpenBudgetObjectTransferReport,
  OpenBudgetPlannedObject,
  OpenBudgetVerifiedObject,
} from './open-budget-model'

export type OpenBudgetObjectStat = {
  readonly byteSize: number
  readonly sha256: string
}

export type OpenBudgetSourceObjectReader = {
  readonly read: (
    source: OpenBudgetPlannedObject['source'],
  ) => Promise<Uint8Array | null>
}

export type OpenBudgetTargetObjectCopier = {
  readonly inspect: (
    target: OpenBudgetPlannedObject['target'],
  ) => Promise<OpenBudgetObjectStat | null>
  readonly copy: (
    target: OpenBudgetPlannedObject['target'],
    bytes: Uint8Array,
  ) => Promise<void>
  readonly remove: (target: OpenBudgetPlannedObject['target']) => Promise<void>
}

export type OpenBudgetObjectTransfer = {
  readonly reader: OpenBudgetSourceObjectReader
  readonly copier: OpenBudgetTargetObjectCopier
}

const emptyReport: OpenBudgetObjectTransferReport = {
  verified: 0,
  copied: 0,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [],
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const readVerifiedSource = async (
  reader: OpenBudgetSourceObjectReader,
  object: OpenBudgetPlannedObject,
): Promise<Uint8Array> => {
  let bytes: Uint8Array | null
  try {
    bytes = await reader.read(object.source)
  } catch {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_SOURCE_OBJECT_READ_FAILED',
      'Open Budget source object reader failed',
    )
  }
  if (bytes === null) {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_SOURCE_OBJECT_MISSING',
      'A checksummed Open Budget source object is missing',
    )
  }
  if (
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength !== object.source.byteSize ||
    sha256(bytes) !== object.source.sha256
  ) {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_SOURCE_OBJECT_MISMATCH',
      'Open Budget source object bytes do not match the reviewed size and SHA-256',
    )
  }
  return bytes
}

const inspectTarget = async (
  copier: OpenBudgetTargetObjectCopier,
  object: OpenBudgetPlannedObject,
): Promise<OpenBudgetObjectStat | null> => {
  let stat: OpenBudgetObjectStat | null
  try {
    stat = await copier.inspect(object.target)
  } catch {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_TARGET_OBJECT_INSPECTION_FAILED',
      'Open Budget target object inspection failed',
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
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_TARGET_OBJECT_STAT_INVALID',
      'Open Budget target object inspection returned invalid evidence',
    )
  }
  return stat
}

const statMatches = (
  actual: OpenBudgetObjectStat,
  expected: OpenBudgetPlannedObject['source'],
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
  copier: OpenBudgetTargetObjectCopier,
  object: OpenBudgetPlannedObject,
  bytes: Uint8Array,
  remove: boolean,
): Promise<void> => {
  try {
    if (remove) {
      await copier.remove(object.target)
    }
    await copier.copy(object.target, bytes)
  } catch {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_TARGET_OBJECT_COPY_FAILED',
      'Open Budget target object replacement failed',
    )
  }
}

export const transferOpenBudgetObjects = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly objects: readonly OpenBudgetPlannedObject[]
  readonly reader?: OpenBudgetSourceObjectReader | undefined
  readonly copier?: OpenBudgetTargetObjectCopier | undefined
  readonly client?: Client | undefined
}): Promise<OpenBudgetObjectTransferReport> => {
  if (options.objects.length === 0) {
    return emptyReport
  }
  if (!options.reader) {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_SOURCE_OBJECT_READER_REQUIRED',
      'Attachment-bearing Open Budget migration requires an explicit source-object reader',
    )
  }

  const verified: OpenBudgetVerifiedObject[] = []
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
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_TARGET_OBJECT_COPIER_REQUIRED',
      'Open Budget apply requires an explicit target-object copier and tenant connection',
    )
  }

  let copied = 0
  let replacedOrphans = 0
  let unchanged = 0
  const objects: OpenBudgetVerifiedObject[] = []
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
        throw new OpenBudgetImportError(
          'OPEN_BUDGET_TARGET_OBJECT_CONFLICT',
          'Committed Open Budget object metadata disagrees with target bytes',
        )
      }
      await replaceTarget(options.copier, object, bytes, actual !== null)
      copied += 1
      replacedOrphans += actual === null ? 0 : 1
      actual = await inspectTarget(options.copier, object)
    }
    if (!actual || !statMatches(actual, object.source)) {
      throw new OpenBudgetImportError(
        'OPEN_BUDGET_TARGET_OBJECT_MISMATCH',
        'Copied Open Budget target object does not match reviewed evidence',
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

export const inspectOpenBudgetTargetObjects = async (options: {
  readonly objects: readonly OpenBudgetPlannedObject[]
  readonly copier?: OpenBudgetTargetObjectCopier | undefined
  readonly transfer: OpenBudgetObjectTransferReport
}): Promise<OpenBudgetObjectTransferReport> => {
  if (options.objects.length === 0) {
    return options.transfer
  }
  if (!options.copier) {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_TARGET_OBJECT_COPIER_REQUIRED',
      'Open Budget target reconciliation requires an explicit object copier',
    )
  }
  const objects: OpenBudgetVerifiedObject[] = []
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
