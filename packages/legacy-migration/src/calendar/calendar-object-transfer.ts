import { createHash } from 'node:crypto'

import type { Client } from 'pg'

import { CalendarImportError } from './calendar-error'
import type {
  CalendarObjectTransferReport,
  CalendarPlannedObject,
} from './calendar-model'

export type CalendarObjectStat = {
  readonly byteSize: number
  readonly sha256: string
}

export type CalendarTargetObjectInventoryItem = CalendarObjectStat & {
  readonly objectKey: string
}

export type CalendarSourceObjectReader = {
  readonly read: (
    source: CalendarPlannedObject['source'],
  ) => Promise<Uint8Array | null>
}

export type CalendarTargetObjectCopier = {
  readonly inspect: (
    target: CalendarPlannedObject['target'],
  ) => Promise<CalendarObjectStat | null>
  readonly copy: (
    target: CalendarPlannedObject['target'],
    bytes: Uint8Array,
  ) => Promise<void>
  readonly remove: (target: CalendarPlannedObject['target']) => Promise<void>
  /** Returns every stored object below `namespacePrefix`, including orphans. */
  readonly inventory: (
    namespacePrefix: string,
  ) => Promise<readonly CalendarTargetObjectInventoryItem[]>
}

export type CalendarObjectTransfer = {
  readonly reader: CalendarSourceObjectReader
  readonly copier: CalendarTargetObjectCopier
}

const emptyReport: CalendarObjectTransferReport = {
  verified: 0,
  copied: 0,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [],
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const readSource = async (
  reader: CalendarSourceObjectReader,
  object: CalendarPlannedObject,
): Promise<Uint8Array> => {
  let bytes: Uint8Array | null
  try {
    bytes = await reader.read(object.source)
  } catch {
    throw new CalendarImportError(
      'CALENDAR_SOURCE_OBJECT_READ_FAILED',
      'Calendar source object reader failed',
    )
  }
  if (
    bytes === null ||
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength !== object.source.byteSize ||
    sha256(bytes) !== object.source.sha256
  ) {
    throw new CalendarImportError(
      bytes === null
        ? 'CALENDAR_SOURCE_OBJECT_MISSING'
        : 'CALENDAR_SOURCE_OBJECT_MISMATCH',
      'Calendar source bytes are missing or disagree with reviewed evidence',
    )
  }
  return bytes
}

const inspectTarget = async (
  copier: CalendarTargetObjectCopier,
  object: CalendarPlannedObject,
): Promise<CalendarObjectStat | null> => {
  try {
    const actual = await copier.inspect(object.target)
    if (
      actual !== null &&
      (!Number.isSafeInteger(actual.byteSize) ||
        actual.byteSize < 0 ||
        !/^[a-f0-9]{64}$/u.test(actual.sha256))
    ) {
      throw new Error('Invalid Calendar target object stat')
    }
    return actual
  } catch {
    throw new CalendarImportError(
      'CALENDAR_TARGET_OBJECT_INSPECTION_FAILED',
      'Calendar target object inspection failed',
    )
  }
}

const inspectTargetInventory = async (
  copier: CalendarTargetObjectCopier,
  namespacePrefix: string,
): Promise<readonly CalendarTargetObjectInventoryItem[]> => {
  try {
    const inventory = await copier.inventory(namespacePrefix)
    if (!Array.isArray(inventory)) {
      throw new Error('Invalid Calendar target object inventory')
    }
    const objectKeys = new Set<string>()
    for (const item of inventory) {
      if (
        typeof item.objectKey !== 'string' ||
        !item.objectKey.startsWith(namespacePrefix) ||
        objectKeys.has(item.objectKey) ||
        !Number.isSafeInteger(item.byteSize) ||
        item.byteSize < 0 ||
        !/^[a-f0-9]{64}$/u.test(item.sha256)
      ) {
        throw new Error('Invalid Calendar target object inventory')
      }
      objectKeys.add(item.objectKey)
    }
    return inventory
  } catch {
    throw new CalendarImportError(
      'CALENDAR_TARGET_OBJECT_INVENTORY_FAILED',
      'Calendar target object namespace inventory failed',
    )
  }
}

const matches = (
  actual: CalendarObjectStat,
  expected: CalendarPlannedObject['source'],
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

export const transferCalendarObjects = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly objects: readonly CalendarPlannedObject[]
  readonly reader?: CalendarSourceObjectReader | undefined
  readonly copier?: CalendarTargetObjectCopier | undefined
  readonly client?: Client | undefined
}): Promise<CalendarObjectTransferReport> => {
  if (options.objects.length === 0) return emptyReport
  if (!options.reader) {
    throw new CalendarImportError(
      'CALENDAR_SOURCE_OBJECT_READER_REQUIRED',
      'Media-bearing Calendar import requires a source object reader',
    )
  }

  const verified: CalendarObjectTransferReport['objects'][number][] = []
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
    throw new CalendarImportError(
      'CALENDAR_TARGET_OBJECT_COPIER_REQUIRED',
      'Calendar apply requires a target object copier and tenant connection',
    )
  }

  let copied = 0
  let replacedOrphans = 0
  let unchanged = 0
  const objects: CalendarObjectTransferReport['objects'][number][] = []
  for (const object of options.objects) {
    const bytes = await readSource(options.reader, object)
    let actual = await inspectTarget(options.copier, object)
    if (actual && matches(actual, object.source)) {
      unchanged += 1
    } else {
      if (await metadataExists(options.client, object.target.objectId)) {
        throw new CalendarImportError(
          'CALENDAR_TARGET_OBJECT_CONFLICT',
          'Committed Calendar object metadata is missing bytes or disagrees with target bytes',
        )
      }
      try {
        if (actual) await options.copier.remove(object.target)
        await options.copier.copy(object.target, bytes)
      } catch {
        throw new CalendarImportError(
          'CALENDAR_TARGET_OBJECT_COPY_FAILED',
          'Calendar target object copy failed',
        )
      }
      copied += 1
      if (actual) replacedOrphans += 1
      actual = await inspectTarget(options.copier, object)
    }
    if (!actual || !matches(actual, object.source)) {
      throw new CalendarImportError(
        'CALENDAR_TARGET_OBJECT_MISMATCH',
        'Copied Calendar object does not match reviewed evidence',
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

export const inspectCalendarTargetObjects = async (options: {
  readonly objects: readonly CalendarPlannedObject[]
  readonly copier: CalendarTargetObjectCopier
  readonly namespacePrefix: string
  readonly transfer: CalendarObjectTransferReport
}): Promise<CalendarObjectTransferReport> => {
  const objectIds = new Map(
    options.objects.map(({ target }) => [target.objectKey, target.objectId]),
  )
  const inventory = await inspectTargetInventory(
    options.copier,
    options.namespacePrefix,
  )
  const objects = inventory.map((item) => ({
    objectId:
      objectIds.get(item.objectKey) ??
      `unexpected-object-key:${item.objectKey}`,
    byteSize: item.byteSize,
    sha256: item.sha256,
  }))
  return { ...options.transfer, objects }
}
