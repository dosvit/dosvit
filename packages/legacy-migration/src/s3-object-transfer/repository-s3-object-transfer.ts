import { createHash } from 'node:crypto'

import { assertMunicipalityOriginalObjectKey } from '@dosvit/storage/object-key'

import {
  createBunLegacyS3BucketClient,
  type LegacyS3BucketClient,
  type LegacyS3BucketClientFactory,
} from './s3-bucket-client'
import type { LegacyS3ObjectTransferConfig } from './s3-object-transfer-config'

export type LegacySourceObjectCoordinate = {
  readonly objectKey: string
  readonly storageArea: string
}

export type LegacyTargetObjectCoordinate = {
  readonly mediaType: string
  readonly municipalityId: string
  readonly objectId: string
  readonly objectKey: string
}

export type RepositoryS3ObjectTransfer = {
  readonly reader: {
    readonly read: (
      source: LegacySourceObjectCoordinate,
    ) => Promise<Uint8Array | null>
  }
  readonly copier: {
    readonly copy: (
      target: LegacyTargetObjectCoordinate,
      bytes: Uint8Array,
    ) => Promise<void>
    readonly hasCommittedMetadata: (objectId: string) => Promise<boolean>
    readonly inspect: (
      target: LegacyTargetObjectCoordinate,
    ) => Promise<{ readonly byteSize: number; readonly sha256: string } | null>
    readonly inventory: (prefix: string) => Promise<
      readonly {
        readonly byteSize: number
        readonly objectKey: string
        readonly sha256: string
      }[]
    >
    readonly remove: (target: LegacyTargetObjectCoordinate) => Promise<void>
  }
}

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const hasControlCharacter = (value: string): boolean =>
  [...value].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0
    return codePoint <= 31 || codePoint === 127
  })

const assertObjectKey = (objectKey: string): void => {
  if (
    objectKey.length === 0 ||
    objectKey.length > 4_096 ||
    hasControlCharacter(objectKey)
  ) {
    throw new Error('S3 object key is outside the migration safety policy')
  }
}

const targetObjectKeyIdentity = (
  objectKey: string,
): { readonly municipalityId: string; readonly objectId: string } => {
  assertObjectKey(objectKey)
  const segments = objectKey.split('/')
  const municipalityId = segments[1]
  if (!municipalityId) {
    throw new Error('Target object key omits its municipality identity')
  }
  assertMunicipalityOriginalObjectKey(municipalityId, objectKey)
  const filename = segments[3]
  const objectId = filename?.slice(0, filename.lastIndexOf('.'))
  if (!objectId) {
    throw new Error('Target object key omits its object identity')
  }
  return { municipalityId, objectId }
}

const assertTargetCoordinate = (target: LegacyTargetObjectCoordinate): void => {
  const identity = targetObjectKeyIdentity(target.objectKey)
  if (target.municipalityId !== identity.municipalityId) {
    throw new Error('Target object key belongs to another municipality')
  }
  if (target.objectId !== identity.objectId) {
    throw new Error('Target object key belongs to another object')
  }
}

const targetPrefixPattern =
  /^originals\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[a-z][a-z0-9-]{0,62}\/$/u

const assertTargetPrefix = (prefix: string): void => {
  if (!targetPrefixPattern.test(prefix)) {
    throw new Error('Target inventory prefix is outside one feature namespace')
  }
}

const mediaTypePattern = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/iu
const targetMediaType = (target: LegacyTargetObjectCoordinate): string => {
  if (!mediaTypePattern.test(target.mediaType)) {
    throw new Error('Target object media type is invalid')
  }
  return target.mediaType
}

const readInspectedObject = async (input: {
  readonly client: LegacyS3BucketClient
  readonly maximumBytes: number
  readonly objectKey: string
}): Promise<Uint8Array | null> => {
  const head = await input.client.head(input.objectKey)
  if (!head) return null
  if (head.byteSize > input.maximumBytes) {
    throw new Error('S3 object exceeds the configured byte limit')
  }
  const bytes = await input.client.read(input.objectKey, input.maximumBytes)
  if (!bytes) {
    throw new Error('S3 object disappeared between HEAD and GET')
  }
  if (bytes.byteLength !== head.byteSize) {
    throw new Error('S3 HEAD and GET returned different object lengths')
  }
  return bytes
}

export const createRepositoryS3SourceReader = (
  config: LegacyS3ObjectTransferConfig['source'],
  limits: LegacyS3ObjectTransferConfig['limits'],
  createBucketClient: LegacyS3BucketClientFactory = createBunLegacyS3BucketClient,
): RepositoryS3ObjectTransfer['reader'] => {
  const sourceClients = new Map<string, LegacyS3BucketClient>()
  const sourceClient = (storageArea: string): LegacyS3BucketClient => {
    const bucket =
      config.bucketsByStorageArea.get(storageArea) ?? config.defaultBucket
    if (!bucket) {
      throw new Error('Source storage area has no reviewed S3 bucket mapping')
    }
    const existing = sourceClients.get(bucket)
    if (existing) return existing
    const client = createBucketClient({
      ...config,
      bucket,
      operationTimeoutMs: limits.operationTimeoutMs,
    })
    sourceClients.set(bucket, client)
    return client
  }
  return {
    read: async (source) => {
      assertObjectKey(source.objectKey)
      return readInspectedObject({
        client: sourceClient(source.storageArea),
        objectKey: source.objectKey,
        maximumBytes: limits.maxObjectBytes,
      })
    },
  }
}

export const createRepositoryS3ObjectTransfer = (input: {
  readonly config: Pick<LegacyS3ObjectTransferConfig, 'limits'> &
    Partial<Omit<LegacyS3ObjectTransferConfig, 'limits'>>
  readonly reader?: RepositoryS3ObjectTransfer['reader']
  readonly createBucketClient?: LegacyS3BucketClientFactory | undefined
  readonly metadataExists?: ((objectId: string) => Promise<boolean>) | undefined
}): RepositoryS3ObjectTransfer => {
  const { source, target, limits } = input.config
  const createBucketClient =
    input.createBucketClient ?? createBunLegacyS3BucketClient
  const reader =
    input.reader ??
    (source &&
      createRepositoryS3SourceReader(source, limits, createBucketClient))
  if (!reader) throw new Error('Source object reader is missing')
  const client =
    target &&
    createBucketClient({
      ...target,
      operationTimeoutMs: limits.operationTimeoutMs,
    })
  const targetClient = (): LegacyS3BucketClient => {
    if (!client) throw new Error('Target S3 configuration is missing')
    return client
  }

  const inspect = async (
    target: LegacyTargetObjectCoordinate,
  ): Promise<{ readonly byteSize: number; readonly sha256: string } | null> => {
    assertTargetCoordinate(target)
    const bytes = await readInspectedObject({
      client: targetClient(),
      objectKey: target.objectKey,
      maximumBytes: input.config.limits.maxObjectBytes,
    })
    return bytes ? { byteSize: bytes.byteLength, sha256: sha256(bytes) } : null
  }

  return {
    reader,
    copier: {
      inspect,
      copy: async (target, bytes) => {
        assertTargetCoordinate(target)
        if (bytes.byteLength > input.config.limits.maxObjectBytes) {
          throw new Error('Target object exceeds the configured byte limit')
        }
        await targetClient().put(
          target.objectKey,
          bytes,
          targetMediaType(target),
        )
      },
      remove: async (target) => {
        assertTargetCoordinate(target)
        await targetClient().delete(target.objectKey)
      },
      hasCommittedMetadata: async (objectId) => {
        if (!input.metadataExists) {
          throw new Error(
            'Committed metadata inspection requires a tenant database callback',
          )
        }
        return input.metadataExists(objectId)
      },
      inventory: async (prefix) => {
        assertTargetPrefix(prefix)
        const listed = new Map<string, number>()
        const seenCursors = new Set<string>()
        let cursor: string | null = null
        let inventoryBytes = 0
        let pageCount = 0
        do {
          pageCount += 1
          if (pageCount > input.config.limits.maxInventoryObjects + 1) {
            throw new Error('S3 inventory exceeds its page safety limit')
          }
          if (cursor) {
            if (seenCursors.has(cursor)) {
              throw new Error('S3 LIST repeated a continuation cursor')
            }
            seenCursors.add(cursor)
          }
          const page = await targetClient().listPage(prefix, cursor)
          for (const item of page.items) {
            if (
              !item.objectKey.startsWith(prefix) ||
              listed.has(item.objectKey)
            ) {
              throw new Error('S3 LIST returned an invalid inventory item')
            }
            targetObjectKeyIdentity(item.objectKey)
            if (item.byteSize > input.config.limits.maxObjectBytes) {
              throw new Error('Inventory object exceeds its byte limit')
            }
            inventoryBytes += item.byteSize
            if (
              listed.size >= input.config.limits.maxInventoryObjects ||
              inventoryBytes > input.config.limits.maxInventoryBytes
            ) {
              throw new Error(
                'S3 inventory exceeds its configured safety limit',
              )
            }
            listed.set(item.objectKey, item.byteSize)
          }
          cursor = page.nextCursor
        } while (cursor)

        const inventory = []
        for (const [objectKey, listedByteSize] of listed) {
          const bytes = await readInspectedObject({
            client: targetClient(),
            objectKey,
            maximumBytes: input.config.limits.maxObjectBytes,
          })
          if (!bytes || bytes.byteLength !== listedByteSize) {
            throw new Error('S3 inventory changed while it was inspected')
          }
          inventory.push({
            objectKey,
            byteSize: bytes.byteLength,
            sha256: sha256(bytes),
          })
        }
        return inventory.sort((left, right) =>
          left.objectKey.localeCompare(right.objectKey),
        )
      },
    },
  }
}
