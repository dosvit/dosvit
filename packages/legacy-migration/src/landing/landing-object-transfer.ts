import { createHash } from 'node:crypto'

import type { Client } from 'pg'

import { LandingImportError } from './landing-error'
import type {
  LandingObjectTransferReport,
  LandingPlannedObject,
} from './landing-model'

export type LandingObjectStat = {
  readonly byteSize: number
  readonly sha256: string
}

export type LandingSourceObjectReader = {
  readonly read: (
    source: LandingPlannedObject['source'],
  ) => Promise<Uint8Array | null>
}

export type LandingTargetObjectCopier = {
  readonly inspect: (
    target: LandingPlannedObject['target'],
  ) => Promise<LandingObjectStat | null>
  readonly copy: (
    target: LandingPlannedObject['target'],
    bytes: Uint8Array,
  ) => Promise<void>
  readonly remove: (target: LandingPlannedObject['target']) => Promise<void>
}

export type LandingObjectTransfer = {
  readonly reader: LandingSourceObjectReader
  readonly copier: LandingTargetObjectCopier
}

const emptyReport: LandingObjectTransferReport = {
  verified: 0,
  copied: 0,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [],
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const readSource = async (
  reader: LandingSourceObjectReader,
  object: LandingPlannedObject,
): Promise<Uint8Array> => {
  let bytes: Uint8Array | null
  try {
    bytes = await reader.read(object.source)
  } catch {
    throw new LandingImportError(
      'LANDING_SOURCE_OBJECT_READ_FAILED',
      'Landing source object reader failed',
    )
  }
  if (
    bytes === null ||
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength !== object.source.byteSize ||
    sha256(bytes) !== object.source.sha256
  ) {
    throw new LandingImportError(
      bytes === null
        ? 'LANDING_SOURCE_OBJECT_MISSING'
        : 'LANDING_SOURCE_OBJECT_MISMATCH',
      'Landing source image bytes are missing or disagree with reviewed evidence',
    )
  }
  return bytes
}

const inspectTarget = async (
  copier: LandingTargetObjectCopier,
  object: LandingPlannedObject,
): Promise<LandingObjectStat | null> => {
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
    throw new LandingImportError(
      'LANDING_TARGET_OBJECT_INSPECTION_FAILED',
      'Landing target object inspection failed',
    )
  }
}

const matches = (
  actual: LandingObjectStat,
  expected: LandingPlannedObject['source'],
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

export const transferLandingObjects = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly objects: readonly LandingPlannedObject[]
  readonly reader?: LandingSourceObjectReader | undefined
  readonly copier?: LandingTargetObjectCopier | undefined
  readonly client?: Client | undefined
}): Promise<LandingObjectTransferReport> => {
  if (options.objects.length === 0) return emptyReport
  if (!options.reader) {
    throw new LandingImportError(
      'LANDING_SOURCE_OBJECT_READER_REQUIRED',
      'Image-bearing Landing import requires a source object reader',
    )
  }
  const verified: LandingObjectTransferReport['objects'][number][] = []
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
    throw new LandingImportError(
      'LANDING_TARGET_OBJECT_COPIER_REQUIRED',
      'Landing apply requires a target object copier and tenant connection',
    )
  }
  let copied = 0
  let replacedOrphans = 0
  let unchanged = 0
  const objects: LandingObjectTransferReport['objects'][number][] = []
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
        throw new LandingImportError(
          'LANDING_TARGET_OBJECT_CONFLICT',
          'Committed Landing object metadata disagrees with target bytes',
        )
      }
      try {
        if (actual) await options.copier.remove(object.target)
        await options.copier.copy(object.target, bytes)
      } catch {
        throw new LandingImportError(
          'LANDING_TARGET_OBJECT_COPY_FAILED',
          'Landing target object copy failed',
        )
      }
      copied += 1
      if (actual) replacedOrphans += 1
      actual = await inspectTarget(options.copier, object)
    }
    if (!actual || !matches(actual, object.source)) {
      throw new LandingImportError(
        'LANDING_TARGET_OBJECT_MISMATCH',
        'Copied Landing object does not match reviewed evidence',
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

export const inspectLandingTargetObjects = async (options: {
  readonly objects: readonly LandingPlannedObject[]
  readonly copier?: LandingTargetObjectCopier | undefined
  readonly transfer: LandingObjectTransferReport
}): Promise<LandingObjectTransferReport> => {
  if (options.objects.length === 0) return options.transfer
  if (!options.copier) {
    throw new LandingImportError(
      'LANDING_TARGET_OBJECT_COPIER_REQUIRED',
      'Landing reconciliation requires a target object inspector',
    )
  }
  const objects: LandingObjectTransferReport['objects'][number][] = []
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
