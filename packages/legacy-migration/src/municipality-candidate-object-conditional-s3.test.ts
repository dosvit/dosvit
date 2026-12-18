import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import {
  createMunicipalityCandidateObjectConditionalS3Client,
  type MunicipalityCandidateConditionalS3Transport,
} from './municipality-candidate-object-conditional-s3'
import type { LegacyS3BucketClient } from './s3-object-transfer'

const bytes = (value: string): Uint8Array => new TextEncoder().encode(value)
const sha256 = (value: Uint8Array): string =>
  createHash('sha256').update(value).digest('hex')
const etag = (value: Uint8Array): string => `"${sha256(value).slice(0, 32)}"`

const fixture = (
  options: {
    readonly ignoreIfMatch?: boolean
    readonly afterGet?: (key: string, objects: Map<string, Uint8Array>) => void
  } = {},
) => {
  const objects = new Map<string, Uint8Array>()
  const observedDeletes: {
    readonly key: string
    readonly ifMatch: string | null
  }[] = []
  const base: LegacyS3BucketClient = {
    put: async (key, value) => {
      objects.set(key, value.slice())
    },
    delete: async (key) => {
      objects.delete(key)
    },
    head: async (key) => {
      const value = objects.get(key)
      return value
        ? { byteSize: value.byteLength, mediaType: 'application/octet-stream' }
        : null
    },
    read: async (key, maximumBytes) => {
      const value = objects.get(key)
      if (!value) return null
      if (value.byteLength > maximumBytes) throw new Error('too large')
      return value.slice()
    },
    listPage: async (prefix, cursor) => {
      if (cursor !== null) throw new Error('unexpected cursor')
      return {
        items: [...objects]
          .filter(([key]) => key.startsWith(prefix))
          .map(([objectKey, value]) => ({
            objectKey,
            byteSize: value.byteLength,
          })),
        nextCursor: null,
      }
    },
  }
  const transport: MunicipalityCandidateConditionalS3Transport = {
    request: async (key, method, headers, signal) => {
      if (signal?.aborted) throw new Error('test transport aborted')
      const value = objects.get(key)
      if (method === 'GET') {
        if (!value) return new Response(null, { status: 404 })
        const response = new Response(value.slice(), {
          status: 200,
          headers: {
            'content-length': String(value.byteLength),
            etag: etag(value),
          },
        })
        options.afterGet?.(key, objects)
        return response
      }
      if (method === 'HEAD') {
        return value
          ? new Response(null, {
              status: 200,
              headers: {
                'content-length': String(value.byteLength),
                etag: etag(value),
              },
            })
          : new Response(null, { status: 404 })
      }
      const ifMatch = headers?.['if-match'] ?? null
      observedDeletes.push({ key, ifMatch })
      if (!value) return new Response(null, { status: 404 })
      if (!options.ignoreIfMatch && ifMatch !== etag(value)) {
        return new Response(null, { status: 412 })
      }
      objects.delete(key)
      return new Response(null, { status: 204 })
    },
  }
  const client = createMunicipalityCandidateObjectConditionalS3Client(
    {
      endpoint: 'http://127.0.0.1:7070',
      accessKeyId: 'test-access',
      secretAccessKey: 'test-secret',
      region: 'us-east-1',
      bucket: 'test-bucket',
      operationTimeoutMs: 5_000,
    },
    { baseClient: base, transport },
  )
  return { client, objects, observedDeletes }
}

describe('conditional municipality candidate S3 client', () => {
  it('proves endpoint support with a harmless mismatch before reset', async () => {
    const { client, objects, observedDeletes } = fixture()

    await client.assertConditionalDeleteSupported({
      probeKey: '.dosvit-reset-capability/probe',
    })

    expect(objects.size).toBe(0)
    expect(observedDeletes).toHaveLength(2)
    expect(observedDeletes[0]?.ifMatch).not.toBe(observedDeletes[1]?.ifMatch)
  })

  it('fails closed when an S3-compatible endpoint ignores If-Match', async () => {
    const { client, objects } = fixture({ ignoreIfMatch: true })

    await expect(
      client.assertConditionalDeleteSupported({
        probeKey: '.dosvit-reset-capability/probe',
      }),
    ).rejects.toThrow('does not prove DeleteObject If-Match support')
    expect(objects.size).toBe(0)
  })

  it('deletes only the exact content snapshot and forwards its strong ETag', async () => {
    const { client, objects, observedDeletes } = fixture()
    const key = 'originals/municipality/document.pdf'
    const value = bytes('reviewed content')
    objects.set(key, value)

    await expect(
      client.deleteIfUnchanged({
        objectKey: key,
        byteSize: value.byteLength,
        sha256: sha256(value),
      }),
    ).resolves.toBe('deleted')
    expect(objects.has(key)).toBe(false)
    expect(observedDeletes).toEqual([{ key, ifMatch: etag(value) }])
  })

  it('refuses a same-size replacement between inventory GET and HEAD', async () => {
    const key = 'originals/municipality/same-size.bin'
    const before = bytes('before')
    const after = bytes('after!')
    let replaced = false
    const state = fixture({
      afterGet: (readKey, objects) => {
        if (readKey === key && !replaced) {
          replaced = true
          objects.set(key, after)
        }
      },
    })
    state.objects.set(key, before)

    await expect(state.client.readStable(key, 100)).rejects.toThrow(
      'changed between GET and HEAD',
    )
    expect(state.objects.get(key)).toEqual(after)
  })

  it('maps a concurrent overwrite refusal to changed without deleting it', async () => {
    const key = 'originals/municipality/document.pdf'
    const reviewed = bytes('reviewed content')
    const changed = bytes('changed content')
    let replaced = false
    const state = fixture({
      afterGet: (readKey, objects) => {
        if (readKey === key && !replaced) {
          replaced = true
          objects.set(key, changed)
        }
      },
    })
    state.objects.set(key, reviewed)

    await expect(
      state.client.deleteIfUnchanged({
        objectKey: key,
        byteSize: reviewed.byteLength,
        sha256: sha256(reviewed),
      }),
    ).resolves.toBe('changed')
    expect(state.objects.get(key)).toEqual(changed)
    expect(state.observedDeletes).toEqual([{ key, ifMatch: etag(reviewed) }])
  })

  it('propagates reset cancellation into conditional S3 requests', async () => {
    const key = 'originals/municipality/cancelled.pdf'
    const value = bytes('reviewed content')
    const state = fixture()
    state.objects.set(key, value)
    const controller = new AbortController()
    controller.abort()

    await expect(
      state.client.deleteIfUnchanged({
        objectKey: key,
        byteSize: value.byteLength,
        sha256: sha256(value),
        signal: controller.signal,
      }),
    ).rejects.toThrow('test transport aborted')
    expect(state.objects.get(key)).toEqual(value)
    expect(state.observedDeletes).toEqual([])
  })
})
