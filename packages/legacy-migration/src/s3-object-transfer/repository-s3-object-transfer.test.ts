import { describe, expect, it } from 'vitest'

import { createRepositoryS3ObjectTransfer } from './repository-s3-object-transfer'
import type {
  LegacyS3BucketClient,
  LegacyS3BucketClientFactory,
} from './s3-bucket-client'
import {
  LegacyS3ConfigurationError,
  type LegacyS3ObjectTransferConfig,
  readLegacyS3ObjectTransferConfig,
} from './s3-object-transfer-config'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const objectId = '00000000-0000-4000-8000-000000000002'
const targetKey = `originals/${municipalityId}/documents/${objectId}.pdf`

type StoredObject = {
  readonly bytes: Uint8Array
  readonly mediaType: string
}

const createMemoryS3 = () => {
  const buckets = new Map<string, Map<string, StoredObject>>()
  const calls: string[] = []
  const bucket = (name: string): Map<string, StoredObject> => {
    const existing = buckets.get(name)
    if (existing) return existing
    const created = new Map<string, StoredObject>()
    buckets.set(name, created)
    return created
  }
  const createBucketClient: LegacyS3BucketClientFactory = (input) => {
    const objects = bucket(`${input.endpoint}|${input.bucket}`)
    const client: LegacyS3BucketClient = {
      head: async (key) => {
        calls.push(`HEAD ${input.bucket} ${key}`)
        const object = objects.get(key)
        return object
          ? { byteSize: object.bytes.byteLength, mediaType: object.mediaType }
          : null
      },
      read: async (key, maximumBytes) => {
        calls.push(`GET ${input.bucket} ${key} <=${maximumBytes}`)
        const object = objects.get(key)
        return object ? object.bytes.slice() : null
      },
      put: async (key, bytes, mediaType) => {
        calls.push(`PUT ${input.bucket} ${key} ${mediaType}`)
        objects.set(key, { bytes: bytes.slice(), mediaType })
      },
      delete: async (key) => {
        calls.push(`DELETE ${input.bucket} ${key}`)
        objects.delete(key)
      },
      listPage: async (prefix, cursor) => {
        calls.push(`LIST ${input.bucket} ${prefix} ${cursor ?? '-'}`)
        const keys = [...objects.keys()]
          .filter((key) => key.startsWith(prefix))
          .sort()
        const offset = cursor ? Number(cursor) : 0
        const key = keys[offset]
        return {
          items: key
            ? [
                {
                  objectKey: key,
                  byteSize: objects.get(key)?.bytes.byteLength ?? 0,
                },
              ]
            : [],
          nextCursor: offset + 1 < keys.length ? String(offset + 1) : null,
        }
      },
    }
    return client
  }
  return { bucket, calls, createBucketClient }
}

const config = (
  overrides?: Partial<LegacyS3ObjectTransferConfig['limits']>,
): LegacyS3ObjectTransferConfig => ({
  source: {
    endpoint: 'https://source.example.test',
    region: 'source-region',
    accessKeyId: 'source-access',
    secretAccessKey: 'source-secret',
    bucketsByStorageArea: new Map([['legacy-files', 'legacy-bucket']]),
  },
  target: {
    endpoint: 'https://target.example.test',
    region: 'target-region',
    accessKeyId: 'target-access',
    secretAccessKey: 'target-secret',
    bucket: 'target-bucket',
  },
  limits: {
    maxObjectBytes: 1_024,
    maxInventoryObjects: 10,
    maxInventoryBytes: 10_240,
    operationTimeoutMs: 5_000,
    ...overrides,
  },
})

describe('repository S3 object transfer', () => {
  it('uses the exact source storage-area mapping and bounds HEAD before GET', async () => {
    const memory = createMemoryS3()
    memory
      .bucket('https://source.example.test|legacy-bucket')
      .set('reviewed/source.pdf', {
        bytes: new Uint8Array([1, 2, 3]),
        mediaType: 'application/pdf',
      })
    const transfer = createRepositoryS3ObjectTransfer({
      config: config(),
      createBucketClient: memory.createBucketClient,
    })

    await expect(
      transfer.reader.read({
        storageArea: 'legacy-files',
        objectKey: 'reviewed/source.pdf',
      }),
    ).resolves.toEqual(new Uint8Array([1, 2, 3]))
    expect(memory.calls.slice(-2)).toEqual([
      'HEAD legacy-bucket reviewed/source.pdf',
      'GET legacy-bucket reviewed/source.pdf <=1024',
    ])
    await expect(
      transfer.reader.read({
        storageArea: 'unmapped',
        objectKey: 'reviewed/source.pdf',
      }),
    ).rejects.toThrow('no reviewed S3 bucket mapping')
  })

  it('supports repeatable target inspect, PUT, DELETE, metadata, and inventory', async () => {
    const memory = createMemoryS3()
    const transfer = createRepositoryS3ObjectTransfer({
      config: config(),
      createBucketClient: memory.createBucketClient,
      metadataExists: async (candidate) => candidate === objectId,
    })
    const target = {
      municipalityId,
      objectId,
      objectKey: targetKey,
      mediaType: 'application/pdf',
    }
    const bytes = new Uint8Array([4, 5, 6])

    await transfer.copier.copy(target, bytes)
    await transfer.copier.copy(target, bytes)
    await expect(transfer.copier.inspect(target)).resolves.toEqual({
      byteSize: 3,
      sha256:
        '787c798e39a5bc1910355bae6d0cd87a36b2e10fd0202a83e3bb6b005da83472',
    })
    await expect(
      transfer.copier.inventory(`originals/${municipalityId}/documents/`),
    ).resolves.toEqual([
      {
        objectKey: targetKey,
        byteSize: 3,
        sha256:
          '787c798e39a5bc1910355bae6d0cd87a36b2e10fd0202a83e3bb6b005da83472',
      },
    ])
    await expect(transfer.copier.hasCommittedMetadata(objectId)).resolves.toBe(
      true,
    )
    await transfer.copier.remove(target)
    await transfer.copier.remove(target)
    await expect(transfer.copier.inspect(target)).resolves.toBeNull()
  })

  it('refuses oversized source objects before GET and bounded inventories', async () => {
    const memory = createMemoryS3()
    memory
      .bucket('https://source.example.test|legacy-bucket')
      .set('large.bin', {
        bytes: new Uint8Array([1, 2, 3, 4]),
        mediaType: 'application/octet-stream',
      })
    memory.bucket('https://target.example.test|target-bucket').set(targetKey, {
      bytes: new Uint8Array([1, 2, 3, 4]),
      mediaType: 'application/pdf',
    })
    const transfer = createRepositoryS3ObjectTransfer({
      config: config({ maxObjectBytes: 3 }),
      createBucketClient: memory.createBucketClient,
    })

    await expect(
      transfer.reader.read({
        storageArea: 'legacy-files',
        objectKey: 'large.bin',
      }),
    ).rejects.toThrow('configured byte limit')
    expect(memory.calls).not.toContain('GET legacy-bucket large.bin <=3')
    await expect(
      transfer.copier.inventory(`originals/${municipalityId}/documents/`),
    ).rejects.toThrow('Inventory object exceeds its byte limit')
  })

  it('does not write a target whose municipality field disagrees with its key', async () => {
    const memory = createMemoryS3()
    const transfer = createRepositoryS3ObjectTransfer({
      config: config(),
      createBucketClient: memory.createBucketClient,
    })

    await expect(
      transfer.copier.copy(
        {
          municipalityId: '00000000-0000-4000-8000-000000000099',
          objectId,
          objectKey: targetKey,
          mediaType: 'application/pdf',
        },
        new Uint8Array([1]),
      ),
    ).rejects.toThrow('belongs to another municipality')
    expect(memory.calls.some((call) => call.startsWith('PUT '))).toBe(false)
  })

  it('does not write a target whose object ID field disagrees with its key', async () => {
    const memory = createMemoryS3()
    const transfer = createRepositoryS3ObjectTransfer({
      config: config(),
      createBucketClient: memory.createBucketClient,
    })

    await expect(
      transfer.copier.copy(
        {
          municipalityId,
          objectId: '00000000-0000-4000-8000-000000000099',
          objectKey: targetKey,
          mediaType: 'application/pdf',
        },
        new Uint8Array([1]),
      ),
    ).rejects.toThrow('belongs to another object')
    expect(memory.calls.some((call) => call.startsWith('PUT '))).toBe(false)
  })
})

describe('legacy S3 object-transfer configuration', () => {
  const environment = {
    DOSVIT_MIGRATION_SOURCE_S3_ENDPOINT: 'https://source.example.test',
    DOSVIT_MIGRATION_SOURCE_S3_REGION: 'source-1',
    DOSVIT_MIGRATION_SOURCE_S3_ACCESS_KEY: 'source-access',
    DOSVIT_MIGRATION_SOURCE_S3_SECRET_KEY: 'source-secret',
    DOSVIT_MIGRATION_SOURCE_S3_BUCKETS_JSON: '{"legacy-files":"legacy-bucket"}',
    DOSVIT_MIGRATION_TARGET_S3_ENDPOINT: 'https://target.example.test',
    DOSVIT_MIGRATION_TARGET_S3_REGION: 'target-1',
    DOSVIT_MIGRATION_TARGET_S3_ACCESS_KEY: 'target-access',
    DOSVIT_MIGRATION_TARGET_S3_SECRET_KEY: 'target-secret',
    DOSVIT_MIGRATION_TARGET_S3_BUCKET: 'target-bucket',
  } as const

  it('strictly parses explicit source and target coordinates', () => {
    const parsed = readLegacyS3ObjectTransferConfig(environment)
    expect([...parsed.source.bucketsByStorageArea]).toEqual([
      ['legacy-files', 'legacy-bucket'],
    ])
    expect(parsed.target).toMatchObject({
      endpoint: 'https://target.example.test',
      bucket: 'target-bucket',
    })
    expect(parsed.limits).toMatchObject({
      maxObjectBytes: 256 * 1024 * 1024,
      operationTimeoutMs: 30_000,
    })
  })

  it('reports only configuration names and never credential values', () => {
    let failure: unknown
    try {
      readLegacyS3ObjectTransferConfig({
        ...environment,
        DOSVIT_MIGRATION_TARGET_S3_ENDPOINT: 'target-secret',
      })
    } catch (error) {
      failure = error
    }
    expect(failure).toBeInstanceOf(LegacyS3ConfigurationError)
    expect(String(failure)).toContain('DOSVIT_MIGRATION_TARGET_S3_ENDPOINT')
    expect(String(failure)).not.toContain('target-secret')
  })

  it('rejects rather than normalizes credential whitespace', () => {
    expect(() =>
      readLegacyS3ObjectTransferConfig({
        ...environment,
        DOSVIT_MIGRATION_SOURCE_S3_SECRET_KEY: ' source-secret',
      }),
    ).toThrow('DOSVIT_MIGRATION_SOURCE_S3_SECRET_KEY')
  })

  it('rejects non-portable or ambiguous bucket names', () => {
    for (const bucket of [
      'legacy_bucket',
      'legacy..bucket',
      '127.0.0.1',
      `legacy-${'x'.repeat(57)}`,
    ]) {
      expect(() =>
        readLegacyS3ObjectTransferConfig({
          ...environment,
          DOSVIT_MIGRATION_TARGET_S3_BUCKET: bucket,
        }),
      ).toThrow('DOSVIT_MIGRATION_TARGET_S3_BUCKET')
    }
  })
})
