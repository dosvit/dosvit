import { describe, expect, it } from 'vitest'

import { readImagorConfig, readObjectStorageConfig } from './config'
import { createDownloadContentDisposition } from './download-filename'
import { createImagorUrl, signImagorPath } from './imagor'
import { createOriginalObjectKey, toImagorSourcePath } from './object-key'
import { ObjectStorage } from './object-storage'
import { runObjectStorageOperation } from './object-storage-observer'
import { S3Client } from './s3-client'
import { StorageError } from './storage-error'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const objectId = '20000000-0000-4000-8000-000000000001'
const objectKey =
  'originals/10000000-0000-4000-8000-000000000001/news/20000000-0000-4000-8000-000000000001.jpg'

describe('object keys', () => {
  it('creates immutable, municipality-scoped original keys', () => {
    expect(
      createOriginalObjectKey({
        municipalityId,
        objectId,
        featureKey: 'news',
        extension: '.JPG',
      }),
    ).toBe(objectKey)
    expect(toImagorSourcePath(municipalityId, objectKey)).toBe(
      '10000000-0000-4000-8000-000000000001/news/20000000-0000-4000-8000-000000000001.jpg',
    )
  })

  it.each([
    '../news/file.jpg',
    'originals/10000000-0000-4000-8000-000000000002/news/20000000-0000-4000-8000-000000000001.jpg',
    'originals/10000000-0000-4000-8000-000000000001/../20000000-0000-4000-8000-000000000001.jpg',
    'originals/10000000-0000-4000-8000-000000000001/news/not-a-uuid.jpg',
  ])('rejects a traversal, foreign, or malformed key: %s', (key) => {
    expect(() => toImagorSourcePath(municipalityId, key)).toThrow(StorageError)
  })
})

describe('configuration', () => {
  it('reads explicit S3-compatible storage settings', () => {
    expect(
      readObjectStorageConfig({
        DOSVIT_S3_ENDPOINT: 'http://127.0.0.1:7070/',
        DOSVIT_S3_ACCESS_KEY: 'local-key',
        DOSVIT_S3_SECRET_KEY: 'local-secret',
        DOSVIT_S3_REGION: 'us-east-1',
        DOSVIT_S3_BUCKET: 'dosvit-local-images',
      }),
    ).toEqual({
      endpoint: 'http://127.0.0.1:7070',
      publicEndpoint: 'http://127.0.0.1:7070',
      accessKeyId: 'local-key',
      secretAccessKey: 'local-secret',
      region: 'us-east-1',
      bucket: 'dosvit-local-images',
      maxUploadBytes: 10_485_760,
    })
  })

  it('separates the name the store answers to from the one browsers use', () => {
    const config = readObjectStorageConfig({
      DOSVIT_S3_ENDPOINT: 'http://versity:7070',
      DOSVIT_S3_PUBLIC_ENDPOINT: 'http://localhost:7070/',
      DOSVIT_S3_ACCESS_KEY: 'local-key',
      DOSVIT_S3_SECRET_KEY: 'local-secret',
      DOSVIT_S3_REGION: 'us-east-1',
      DOSVIT_S3_BUCKET: 'dosvit-local-images',
    })

    expect(config.endpoint).toBe('http://versity:7070')
    expect(config.publicEndpoint).toBe('http://localhost:7070')

    /*
     * The signature covers the host, so a download URL signed for the
     * internal name would be rejected when a browser sends the public one.
     */
    const storage = new ObjectStorage(config)
    const url = new URL(
      storage.createDownloadUrl(municipalityId, objectKey, 900),
    )
    expect(url.host).toBe('localhost:7070')
    expect(url.searchParams.get('X-Amz-Signature')).not.toBe(
      new URL(
        new ObjectStorage({
          ...config,
          publicEndpoint: config.endpoint,
        }).createDownloadUrl(municipalityId, objectKey, 900),
      ).searchParams.get('X-Amz-Signature'),
    )
  })

  it('allows unsigned Imagor only on loopback', () => {
    expect(
      readImagorConfig({
        DOSVIT_IMAGOR_PUBLIC_URL: 'http://localhost:8000/',
        DOSVIT_IMAGOR_UNSAFE: 'true',
      }),
    ).toEqual({
      baseUrl: 'http://localhost:8000',
      mode: 'unsafe-local',
    })

    expect(() =>
      readImagorConfig({
        DOSVIT_IMAGOR_PUBLIC_URL: 'https://images.example.test',
        DOSVIT_IMAGOR_UNSAFE: 'true',
      }),
    ).toThrow('Unsigned Imagor URLs are allowed only for a loopback endpoint.')
  })
})

describe('private download URLs', () => {
  it('creates a bounded attachment header', () => {
    expect(createDownloadContentDisposition(' appeals-2026-08-01.csv ')).toBe(
      'attachment; filename="appeals-2026-08-01.csv"',
    )
  })

  it.each(['../appeals.csv', 'appeals".csv', 'appeals.csv; inline'])(
    'rejects an unsafe attachment filename: %s',
    (filename) => {
      expect(() => createDownloadContentDisposition(filename)).toThrow(
        StorageError,
      )
    },
  )
})

describe('S3 request signing', () => {
  /*
   * The signatures below were produced by this implementation and then proven
   * against the real gateway by `bun run storage:test:integration`. Locking
   * them here turns a silent canonicalization regression — an unsorted query,
   * a differently escaped path — into a failing unit test, which matters
   * because the integration proof needs Docker and does not run in `check`.
   */
  const client = new S3Client({
    endpoint: 'http://127.0.0.1:7070',
    bucket: 'dosvit-local-images',
    region: 'us-east-1',
    accessKeyId: 'dosvit-local-access-key',
    secretAccessKey: 'dosvit-local-secret-key-not-for-production',
  })
  const now = new Date('2026-08-08T09:41:12.482Z')

  it('addresses buckets path-style and signs the canonical request', () => {
    expect(
      client.presign(objectKey, { method: 'GET', expiresIn: 900, now }),
    ).toBe(
      'http://127.0.0.1:7070/dosvit-local-images/originals/10000000-0000-4000-8000-000000000001/news/20000000-0000-4000-8000-000000000001.jpg' +
        '?X-Amz-Algorithm=AWS4-HMAC-SHA256' +
        '&X-Amz-Credential=dosvit-local-access-key%2F20260808%2Fus-east-1%2Fs3%2Faws4_request' +
        '&X-Amz-Date=20260808T094112Z&X-Amz-Expires=900&X-Amz-SignedHeaders=host' +
        '&X-Amz-Signature=87a5ed366d6eb614930ed2e4c9d897940cf1e399e4989106fbb34d580bcebebb',
    )
  })

  it('covers the response content disposition with the signature', () => {
    const signed = client.presign(objectKey, {
      method: 'GET',
      expiresIn: 900,
      now,
      contentDisposition: 'attachment; filename="a b.jpg"',
    })

    expect(signed).toContain(
      'response-content-disposition=attachment%3B%20filename%3D%22a%20b.jpg%22',
    )
    expect(signed).toContain(
      'X-Amz-Signature=15c2b970091f047e30f18ecdab2691272173569dd00dd1ddaeefbc5315d36e52',
    )
  })

  it.each(['DELETE', 'GET', 'HEAD', 'PUT'] as const)(
    'binds the %s verb to a distinct signature',
    (method) => {
      const signatures = new Set(
        (['DELETE', 'GET', 'HEAD', 'PUT'] as const).map(
          (verb) =>
            new URL(
              client.presign(objectKey, { method: verb, expiresIn: 900, now }),
            ).searchParams.get('X-Amz-Signature') ?? '',
        ),
      )

      expect(signatures.size).toBe(4)
      expect(
        client.presign(objectKey, { method, expiresIn: 900, now }),
      ).toMatch(/&X-Amz-Signature=[0-9a-f]{64}$/u)
    },
  )

  it('rejects an endpoint that is not an absolute URL', () => {
    expect(
      () =>
        new S3Client({
          endpoint: '127.0.0.1:7070',
          bucket: 'dosvit-local-images',
          region: 'us-east-1',
          accessKeyId: 'key',
          secretAccessKey: 'secret',
        }),
    ).toThrow(StorageError)
  })
})

describe('object-storage observation', () => {
  it('reports a bounded operation name without exposing the object key', async () => {
    const operations: string[] = []
    const result = await runObjectStorageOperation(
      {
        run: async (operation, task) => {
          operations.push(operation)
          return task()
        },
      },
      'object-storage.exists',
      async () => true,
    )

    expect(result).toBe(true)
    expect(operations).toEqual(['object-storage.exists'])
    expect(JSON.stringify(operations)).not.toContain('private-key')
  })
})

describe('Imagor URLs', () => {
  it('matches the official SHA-256/truncate-40 signature vector', () => {
    const path =
      '500x500/top/raw.githubusercontent.com/cshum/imagor/master/testdata/gopher.png'
    expect(signImagorPath(path, 'mysecret')).toBe(
      'IGEn3TxngivD0jy4uuiZim2bdUCvhcnVi1Nm0xGy',
    )
  })

  it('builds only bounded, signed transformations over owned originals', () => {
    expect(
      createImagorUrl(
        {
          baseUrl: 'https://images.example.test',
          mode: 'signed',
          secret: 'test-secret-with-at-least-thirty-two-characters',
        },
        municipalityId,
        objectKey,
        {
          mode: 'fit-in',
          width: 1_280,
          height: 720,
          smart: true,
          format: 'webp',
          quality: 82,
        },
      ),
    ).toMatch(
      /^https:\/\/images\.example\.test\/[A-Za-z0-9_-]{40}\/fit-in\/1280x720\/smart\/filters:format\(webp\):quality\(82\)\/10000000-0000-4000-8000-000000000001\/news\/20000000-0000-4000-8000-000000000001\.jpg$/u,
    )
  })

  it('rejects an unbounded or invalid transformation', () => {
    expect(() =>
      createImagorUrl(
        {
          baseUrl: 'http://127.0.0.1:8000',
          mode: 'unsafe-local',
        },
        municipalityId,
        objectKey,
        {
          width: 8_192,
          height: 1,
        },
      ),
    ).toThrow('Image width must be an integer between zero and 4096.')
  })
})
