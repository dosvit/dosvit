import { createHash } from 'node:crypto'

import type { Client } from 'pg'

import { NewsImportError } from './news-error'
import type { NewsObjectTransferReport, NewsPlannedObject } from './news-model'

export type NewsObjectStat = {
  readonly byteSize: number
  readonly sha256: string
}

export type NewsSourceObjectReader = {
  readonly read: (
    source: NewsPlannedObject['source'],
  ) => Promise<Uint8Array | null>
}

export type NewsTargetObjectCopier = {
  readonly inspect: (
    target: NewsPlannedObject['target'],
  ) => Promise<NewsObjectStat | null>
  readonly copy: (
    target: NewsPlannedObject['target'],
    bytes: Uint8Array,
  ) => Promise<void>
  readonly remove: (target: NewsPlannedObject['target']) => Promise<void>
}

export type NewsObjectTransfer = {
  readonly reader: NewsSourceObjectReader
  readonly copier: NewsTargetObjectCopier
}

const emptyReport: NewsObjectTransferReport = {
  verified: 0,
  copied: 0,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [],
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const readSource = async (
  reader: NewsSourceObjectReader,
  object: NewsPlannedObject,
): Promise<Uint8Array> => {
  let bytes: Uint8Array | null
  try {
    bytes = await reader.read(object.source)
  } catch {
    throw new NewsImportError(
      'NEWS_SOURCE_OBJECT_READ_FAILED',
      'News source object reader failed',
    )
  }
  if (
    bytes === null ||
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength !== object.source.byteSize ||
    sha256(bytes) !== object.source.sha256
  ) {
    throw new NewsImportError(
      bytes === null
        ? 'NEWS_SOURCE_OBJECT_MISSING'
        : 'NEWS_SOURCE_OBJECT_MISMATCH',
      'News source image bytes are missing or disagree with reviewed evidence',
    )
  }
  return bytes
}

const inspectTarget = async (
  copier: NewsTargetObjectCopier,
  object: NewsPlannedObject,
): Promise<NewsObjectStat | null> => {
  try {
    const stat = await copier.inspect(object.target)
    if (
      stat !== null &&
      (!Number.isSafeInteger(stat.byteSize) ||
        stat.byteSize < 0 ||
        !/^[a-f0-9]{64}$/u.test(stat.sha256))
    ) {
      throw new Error('invalid object stat')
    }
    return stat
  } catch {
    throw new NewsImportError(
      'NEWS_TARGET_OBJECT_INSPECTION_FAILED',
      'News target object inspection failed',
    )
  }
}

const matches = (
  actual: NewsObjectStat,
  expected: NewsPlannedObject['source'],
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

export const transferNewsObjects = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly objects: readonly NewsPlannedObject[]
  readonly reader?: NewsSourceObjectReader | undefined
  readonly copier?: NewsTargetObjectCopier | undefined
  readonly client?: Client | undefined
}): Promise<NewsObjectTransferReport> => {
  if (options.objects.length === 0) return emptyReport
  if (!options.reader) {
    throw new NewsImportError(
      'NEWS_SOURCE_OBJECT_READER_REQUIRED',
      'Image-bearing News import requires a source object reader',
    )
  }

  const verified: NewsObjectTransferReport['objects'][number][] = []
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
    throw new NewsImportError(
      'NEWS_TARGET_OBJECT_COPIER_REQUIRED',
      'News apply requires a target object copier and tenant connection',
    )
  }

  let copied = 0
  let replacedOrphans = 0
  let unchanged = 0
  const objects: NewsObjectTransferReport['objects'][number][] = []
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
        throw new NewsImportError(
          'NEWS_TARGET_OBJECT_CONFLICT',
          'Committed News object metadata disagrees with target bytes',
        )
      }
      try {
        if (actual) await options.copier.remove(object.target)
        await options.copier.copy(object.target, bytes)
      } catch {
        throw new NewsImportError(
          'NEWS_TARGET_OBJECT_COPY_FAILED',
          'News target object copy failed',
        )
      }
      copied += 1
      if (actual) replacedOrphans += 1
      actual = await inspectTarget(options.copier, object)
    }
    if (!actual || !matches(actual, object.source)) {
      throw new NewsImportError(
        'NEWS_TARGET_OBJECT_MISMATCH',
        'Copied News object does not match reviewed evidence',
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

export const inspectNewsTargetObjects = async (options: {
  readonly objects: readonly NewsPlannedObject[]
  readonly copier?: NewsTargetObjectCopier | undefined
  readonly transfer: NewsObjectTransferReport
}): Promise<NewsObjectTransferReport> => {
  if (options.objects.length === 0) return options.transfer
  if (!options.copier) {
    throw new NewsImportError(
      'NEWS_TARGET_OBJECT_COPIER_REQUIRED',
      'News reconciliation requires a target object inspector',
    )
  }
  const objects: NewsObjectTransferReport['objects'][number][] = []
  for (const object of options.objects) {
    const actual = await inspectTarget(options.copier, object)
    if (!actual) continue
    objects.push({
      objectId: object.target.objectId,
      byteSize: actual.byteSize,
      sha256: actual.sha256,
    })
  }
  return { ...options.transfer, objects }
}
