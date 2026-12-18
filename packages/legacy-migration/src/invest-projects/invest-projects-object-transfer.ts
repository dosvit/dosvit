import { createHash } from 'node:crypto'

import type { Client } from 'pg'

import { InvestmentProjectsImportError } from './invest-projects-error'
import type {
  InvestmentProjectsObjectTransferReport,
  InvestmentProjectsPlannedObject,
  InvestmentProjectsVerifiedObject,
} from './invest-projects-model'

export type InvestmentProjectsObjectStat = {
  readonly byteSize: number
  readonly sha256: string
}

export type InvestmentProjectsSourceObjectReader = {
  readonly read: (
    source: InvestmentProjectsPlannedObject['source'],
  ) => Promise<Uint8Array | null>
}

export type InvestmentProjectsTargetObjectCopier = {
  readonly inspect: (
    target: InvestmentProjectsPlannedObject['target'],
  ) => Promise<InvestmentProjectsObjectStat | null>
  readonly copy: (
    target: InvestmentProjectsPlannedObject['target'],
    bytes: Uint8Array,
  ) => Promise<void>
  readonly remove: (
    target: InvestmentProjectsPlannedObject['target'],
  ) => Promise<void>
}

export type InvestmentProjectsObjectTransfer = {
  readonly reader: InvestmentProjectsSourceObjectReader
  readonly copier: InvestmentProjectsTargetObjectCopier
}

const emptyReport: InvestmentProjectsObjectTransferReport = {
  verified: 0,
  copied: 0,
  replacedOrphans: 0,
  unchanged: 0,
  objects: [],
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const readVerifiedSource = async (
  reader: InvestmentProjectsSourceObjectReader,
  object: InvestmentProjectsPlannedObject,
): Promise<Uint8Array> => {
  let bytes: Uint8Array | null
  try {
    bytes = await reader.read(object.source)
  } catch {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_SOURCE_OBJECT_READ_FAILED',
      'Investment Projects source object reader failed',
    )
  }
  if (bytes === null) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_SOURCE_OBJECT_MISSING',
      'A connected Investment Projects source object is missing',
    )
  }
  if (
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength !== object.source.byteSize ||
    sha256(bytes) !== object.source.sha256
  ) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_SOURCE_OBJECT_MISMATCH',
      'Investment Projects source bytes disagree with reviewed size or SHA-256',
    )
  }
  return bytes
}

const inspectTarget = async (
  copier: InvestmentProjectsTargetObjectCopier,
  object: InvestmentProjectsPlannedObject,
): Promise<InvestmentProjectsObjectStat | null> => {
  let stat: InvestmentProjectsObjectStat | null
  try {
    stat = await copier.inspect(object.target)
  } catch {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_TARGET_OBJECT_INSPECTION_FAILED',
      'Investment Projects target object inspection failed',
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
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_TARGET_OBJECT_STAT_INVALID',
      'Investment Projects target object inspection returned invalid evidence',
    )
  }
  return stat
}

const matches = (
  actual: InvestmentProjectsObjectStat,
  expected: InvestmentProjectsPlannedObject['source'],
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
  copier: InvestmentProjectsTargetObjectCopier,
  object: InvestmentProjectsPlannedObject,
  bytes: Uint8Array,
  removeFirst: boolean,
): Promise<void> => {
  try {
    if (removeFirst) {
      await copier.remove(object.target)
    }
    await copier.copy(object.target, bytes)
  } catch {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_TARGET_OBJECT_COPY_FAILED',
      'Investment Projects target object copy failed',
    )
  }
}

export const transferInvestmentProjectsObjects = async (options: {
  readonly mode: 'apply' | 'dry-run'
  readonly objects: readonly InvestmentProjectsPlannedObject[]
  readonly reader?: InvestmentProjectsSourceObjectReader | undefined
  readonly copier?: InvestmentProjectsTargetObjectCopier | undefined
  readonly client?: Client | undefined
}): Promise<InvestmentProjectsObjectTransferReport> => {
  if (options.objects.length === 0) {
    return emptyReport
  }
  if (!options.reader) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_SOURCE_OBJECT_READER_REQUIRED',
      'Asset-bearing Investment Projects import requires a source-object reader',
    )
  }

  const verified: InvestmentProjectsVerifiedObject[] = []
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
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_TARGET_OBJECT_COPIER_REQUIRED',
      'Investment Projects apply requires a target copier and tenant connection',
    )
  }

  let copied = 0
  let replacedOrphans = 0
  let unchanged = 0
  const objects: InvestmentProjectsVerifiedObject[] = []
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
        throw new InvestmentProjectsImportError(
          'INVEST_PROJECTS_TARGET_OBJECT_CONFLICT',
          'Committed Investment Projects object metadata disagrees with target bytes',
        )
      }
      await copyTarget(options.copier, object, bytes, actual !== null)
      copied += 1
      replacedOrphans += actual === null ? 0 : 1
      actual = await inspectTarget(options.copier, object)
    }
    if (!actual || !matches(actual, object.source)) {
      throw new InvestmentProjectsImportError(
        'INVEST_PROJECTS_TARGET_OBJECT_MISMATCH',
        'Copied Investment Projects object does not match reviewed evidence',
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

export const inspectInvestmentProjectsTargetObjects = async (options: {
  readonly objects: readonly InvestmentProjectsPlannedObject[]
  readonly copier?: InvestmentProjectsTargetObjectCopier | undefined
  readonly transfer: InvestmentProjectsObjectTransferReport
}): Promise<InvestmentProjectsObjectTransferReport> => {
  if (options.objects.length === 0) {
    return options.transfer
  }
  if (!options.copier) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_TARGET_OBJECT_COPIER_REQUIRED',
      'Investment Projects reconciliation requires a target-object inspector',
    )
  }
  const objects: InvestmentProjectsVerifiedObject[] = []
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
