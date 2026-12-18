import { createHash } from 'node:crypto'

import { z } from 'zod'

import { checksumJson } from './canonical-json'
import type { JsonValue } from './migration-model'
import {
  checksumMunicipalityFreshTargetBundle,
  parseMunicipalityFreshTargetBundle,
} from './municipality-blue-green-model'
import type { LegacyS3BucketClient } from './s3-object-transfer'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const inventoryObjectSchema = z
  .object({
    objectKey: z.string().min(1).max(4_096),
    byteSize: z.number().int().nonnegative(),
    sha256: checksumSchema,
  })
  .strict()

const inventoryPayloadSchema = z
  .object({
    kind: z.literal('dosvit-municipality-candidate-object-inventory/v1'),
    municipalityId: z.uuid(),
    bundleChecksum: checksumSchema,
    bucket: z.string().min(3).max(63),
    prefix: z.string().min(1).max(200),
    objects: z.array(inventoryObjectSchema).max(1_000_000),
  })
  .strict()
  .superRefine((inventory, context) => {
    const keys = inventory.objects.map(({ objectKey }) => objectKey)
    if (
      new Set(keys).size !== keys.length ||
      keys.some((key, index) => index > 0 && key <= (keys[index - 1] ?? '')) ||
      keys.some((key) => !key.startsWith(inventory.prefix))
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Object inventory keys must be unique, sorted, and scoped',
        path: ['objects'],
      })
    }
  })

export const municipalityCandidateObjectInventorySchema = inventoryPayloadSchema
  .extend({ inventoryChecksum: checksumSchema })
  .strict()
  .superRefine((inventory, context) => {
    const { inventoryChecksum: _inventoryChecksum, ...payload } = inventory
    if (
      inventory.inventoryChecksum !==
      checksumMunicipalityCandidateObjectInventoryPayload(payload)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Object inventory checksum does not match its payload',
        path: ['inventoryChecksum'],
      })
    }
  })

export type MunicipalityCandidateObjectInventory = z.infer<
  typeof municipalityCandidateObjectInventorySchema
>
export type MunicipalityCandidateObjectInventoryPayload = z.infer<
  typeof inventoryPayloadSchema
>

export type MunicipalityCandidateObjectInventoryClient = Pick<
  LegacyS3BucketClient,
  'listPage'
> & {
  /**
   * Returns GET bytes only when a following HEAD confirms the same strong
   * ETag and byte size. ETag is concurrency control and is not evidence.
   */
  readonly readStable: (
    objectKey: string,
    maximumBytes: number,
    signal?: AbortSignal,
  ) => Promise<{
    readonly bytes: Uint8Array
    readonly etag: string
  } | null>
}

const asJson = (value: unknown): JsonValue => value as JsonValue

export const checksumMunicipalityCandidateObjectInventoryPayload = (
  input: unknown,
): string => checksumJson(asJson(inventoryPayloadSchema.parse(input)))

export const parseMunicipalityCandidateObjectInventory = (
  input: unknown,
): MunicipalityCandidateObjectInventory =>
  municipalityCandidateObjectInventorySchema.parse(input)

type ListedObject = { readonly objectKey: string; readonly byteSize: number }

const listCandidateObjects = async (options: {
  readonly client: MunicipalityCandidateObjectInventoryClient
  readonly prefix: string
  readonly maximumBytes: number
  readonly maximumObjects: number
  readonly maximumObjectBytes: number
  readonly signal?: AbortSignal | undefined
}): Promise<readonly ListedObject[]> => {
  const listed: ListedObject[] = []
  const cursors = new Set<string>()
  const keys = new Set<string>()
  let cursor: string | null = null
  let byteCount = 0
  let pageCount = 0
  do {
    if (options.signal?.aborted) {
      throw new Error('Candidate S3 inventory was cancelled')
    }
    pageCount += 1
    if (pageCount > options.maximumObjects + 1) {
      throw new Error('Candidate S3 listing exceeded its pagination bound')
    }
    const page = await options.client.listPage(options.prefix, cursor)
    if (options.signal?.aborted) {
      throw new Error('Candidate S3 inventory was cancelled')
    }
    for (const object of page.items) {
      if (
        !object.objectKey.startsWith(options.prefix) ||
        keys.has(object.objectKey) ||
        !Number.isSafeInteger(object.byteSize) ||
        object.byteSize < 0 ||
        object.byteSize > options.maximumObjectBytes
      ) {
        throw new Error('Candidate S3 listing returned an invalid object')
      }
      keys.add(object.objectKey)
      listed.push(object)
      byteCount += object.byteSize
      if (
        !Number.isSafeInteger(byteCount) ||
        listed.length > options.maximumObjects ||
        byteCount > options.maximumBytes
      ) {
        throw new Error('Candidate S3 inventory exceeded its reviewed bound')
      }
    }
    cursor = page.nextCursor
    if (cursor !== null && cursors.has(cursor)) {
      throw new Error('Candidate S3 listing repeated a continuation cursor')
    }
    if (cursor !== null) cursors.add(cursor)
  } while (cursor !== null)
  return listed.sort((left, right) =>
    left.objectKey.localeCompare(right.objectKey),
  )
}

/** Reads and hashes every byte in the exact final municipality prefix. */
export const inspectMunicipalityCandidateObjectInventory = async (options: {
  readonly bundle: unknown
  readonly bundleChecksum: string
  readonly client: MunicipalityCandidateObjectInventoryClient
  readonly maximumBytes: number
  readonly maximumObjectBytes: number
  readonly maximumObjects: number
  readonly signal?: AbortSignal | undefined
}): Promise<MunicipalityCandidateObjectInventory> => {
  const bundle = parseMunicipalityFreshTargetBundle(options.bundle)
  const bundleChecksum = checksumMunicipalityFreshTargetBundle(bundle)
  if (
    options.bundleChecksum !== bundleChecksum ||
    !Number.isSafeInteger(options.maximumBytes) ||
    !Number.isSafeInteger(options.maximumObjectBytes) ||
    !Number.isSafeInteger(options.maximumObjects) ||
    options.maximumBytes < 0 ||
    options.maximumObjectBytes < 1 ||
    options.maximumObjects < 1
  ) {
    throw new Error('Candidate object inventory input is invalid')
  }
  const listingOptions = {
    client: options.client,
    prefix: bundle.objectNamespace.prefix,
    maximumBytes: options.maximumBytes,
    maximumObjectBytes: options.maximumObjectBytes,
    maximumObjects: options.maximumObjects,
    signal: options.signal,
  }
  const listed = await listCandidateObjects(listingOptions)
  const objects: MunicipalityCandidateObjectInventory['objects'][number][] = []
  for (const object of listed) {
    if (options.signal?.aborted) {
      throw new Error('Candidate S3 inventory was cancelled')
    }
    const snapshot = await options.client.readStable(
      object.objectKey,
      options.maximumObjectBytes,
      options.signal,
    )
    if (options.signal?.aborted) {
      throw new Error('Candidate S3 inventory was cancelled')
    }
    if (snapshot === null || snapshot.bytes.byteLength !== object.byteSize) {
      throw new Error('Candidate S3 object changed during inventory')
    }
    objects.push({
      ...object,
      sha256: createHash('sha256').update(snapshot.bytes).digest('hex'),
    })
  }
  const confirmed = await listCandidateObjects(listingOptions)
  if (checksumJson(asJson(confirmed)) !== checksumJson(asJson(listed))) {
    throw new Error('Candidate S3 prefix changed between inventory passes')
  }
  const payload = inventoryPayloadSchema.parse({
    kind: 'dosvit-municipality-candidate-object-inventory/v1',
    municipalityId: bundle.municipalityId,
    bundleChecksum,
    bucket: bundle.objectNamespace.bucket,
    prefix: bundle.objectNamespace.prefix,
    objects,
  })
  return {
    ...payload,
    inventoryChecksum:
      checksumMunicipalityCandidateObjectInventoryPayload(payload),
  }
}
