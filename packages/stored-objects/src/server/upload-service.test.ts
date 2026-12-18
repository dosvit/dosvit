import { createHash } from 'node:crypto'
import type {
  ObjectStorage,
  StoredObjectStat,
} from '@dosvit/storage/object-storage'
import { StorageError } from '@dosvit/storage/storage-error'
import { describe, expect, it, vi } from 'vitest'

import {
  markStoredObjectReady,
  type PendingStoredObject,
  type StoredObject,
} from '../lifecycle'
import type { StoredObjectRepository } from './repository'
import {
  createStoredObjectUploadService,
  type StoredObjectUploadError,
} from './upload-service'

const municipalityId = '10000000-0000-4000-8000-000000000001'
const objectId = '20000000-0000-4000-8000-000000000001'
const occurredAt = new Date('2026-07-31T00:00:00.000Z')

const createHarness = () => {
  let object: StoredObject | null = null
  const repository: StoredObjectRepository = {
    createPending: vi.fn(async (pending) => {
      object = pending
    }),
    discardPending: vi.fn(async (id) => {
      const current = object
      if (!current || current.id !== id || current.state !== 'pending') {
        return false
      }
      object = null
      return true
    }),
    find: vi.fn(async () => object),
    markReady: vi.fn(async (id, readyAt) => {
      const current = object
      if (!current || current.id !== id || current.state !== 'pending') {
        return null
      }
      object = markStoredObjectReady(current, readyAt)
      return object
    }),
  }
  const storedKeys = new Set<string>()
  const storage: Pick<ObjectStorage, 'delete' | 'exists' | 'putOriginal'> = {
    delete: vi.fn(async (_municipalityId, key) => {
      storedKeys.delete(key)
    }),
    exists: vi.fn(async (_municipalityId, key) => storedKeys.has(key)),
    putOriginal: vi.fn(async (_municipalityId, key, body, mediaType) => {
      storedKeys.add(key)
      const size = body instanceof Blob ? body.size : body.byteLength
      return {
        etag: 'test-etag',
        lastModified: occurredAt,
        mediaType,
        size,
      } satisfies StoredObjectStat
    }),
  }
  const service = createStoredObjectUploadService({
    municipalityId,
    ownerFeature: 'documents',
    repository,
    storage,
    idGenerator: () => objectId,
  })

  return {
    current: () => object,
    repository,
    service,
    storage,
  }
}

describe('stored object upload service', () => {
  it('stores an immutable original and finalizes checksummed metadata', async () => {
    const harness = createHarness()
    const file = new File(['тестовий документ'], '../рішення.txt', {
      type: 'text/plain; charset=utf-8',
    })

    const uploaded = await harness.service.upload(file, occurredAt)

    expect(uploaded).toMatchObject({
      id: objectId,
      municipalityId,
      ownerFeature: 'documents',
      originalName: 'рішення.txt',
      mediaType: 'text/plain',
      sizeBytes: file.size,
      sha256: createHash('sha256')
        .update(new Uint8Array(await file.arrayBuffer()))
        .digest('hex'),
      state: 'ready',
      readyAt: occurredAt,
    })
    expect(uploaded.objectKey).toBe(
      `originals/${municipalityId}/documents/${objectId}.txt`,
    )
    expect(harness.repository.createPending).toHaveBeenCalledOnce()
    expect(harness.repository.markReady).toHaveBeenCalledOnce()
  })

  it('stores an MP4 original for features that allow video attachments', async () => {
    const harness = createHarness()
    const file = new File(['fictional-video'], 'evidence.mp4', {
      type: 'video/mp4',
    })

    const uploaded = await harness.service.upload(file, occurredAt)

    expect(uploaded).toMatchObject({
      mediaType: 'video/mp4',
      objectKey: `originals/${municipalityId}/documents/${objectId}.mp4`,
    })
  })

  it('accepts a PDF only when its bytes carry the PDF signature', async () => {
    const harness = createHarness()
    const file = new File(
      ['%PDF-1.7\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n'],
      'resume.pdf',
      { type: 'application/pdf' },
    )

    await expect(
      harness.service.upload(file, occurredAt),
    ).resolves.toMatchObject({
      mediaType: 'application/pdf',
    })
  })

  it('rejects a file that only claims the PDF media type', async () => {
    const harness = createHarness()

    await expect(
      harness.service.upload(
        new File(['not-a-pdf'], 'resume.pdf', { type: 'application/pdf' }),
        occurredAt,
      ),
    ).rejects.toMatchObject({
      code: 'FILE_INVALID',
    } satisfies Partial<StoredObjectUploadError>)
    expect(harness.repository.createPending).not.toHaveBeenCalled()
  })

  it.each([
    new File(['unsafe'], 'page.html', { type: 'text/html' }),
    new File(['unsafe'], 'vector.svg', { type: 'image/svg+xml' }),
  ])('rejects active-content media before reserving metadata', async (file) => {
    const harness = createHarness()

    await expect(
      harness.service.upload(file, occurredAt),
    ).rejects.toMatchObject({
      code: 'MEDIA_TYPE_UNSUPPORTED',
    } satisfies Partial<StoredObjectUploadError>)
    expect(harness.repository.createPending).not.toHaveBeenCalled()
  })

  it('rejects an oversized file before reserving metadata', async () => {
    const harness = createHarness()
    const service = createStoredObjectUploadService({
      municipalityId,
      ownerFeature: 'documents',
      repository: harness.repository,
      storage: harness.storage,
      idGenerator: () => objectId,
      maxUploadBytes: 3,
    })

    await expect(
      service.upload(
        new File(['1234'], 'large.txt', { type: 'text/plain' }),
        occurredAt,
      ),
    ).rejects.toMatchObject({
      code: 'FILE_TOO_LARGE',
    } satisfies Partial<StoredObjectUploadError>)
    expect(harness.repository.createPending).not.toHaveBeenCalled()
  })

  it('rejects an empty file before reserving metadata', async () => {
    const harness = createHarness()

    await expect(
      harness.service.upload(
        new File([], 'empty.pdf', { type: 'application/pdf' }),
        occurredAt,
      ),
    ).rejects.toMatchObject({
      code: 'FILE_INVALID',
    } satisfies Partial<StoredObjectUploadError>)
    expect(harness.repository.createPending).not.toHaveBeenCalled()
  })

  it('compensates a failed object-store write when no orphan remains', async () => {
    const harness = createHarness()
    vi.mocked(harness.storage.putOriginal).mockRejectedValueOnce(
      new Error('store unavailable'),
    )

    await expect(
      harness.service.upload(
        new File(['data'], 'data.csv', { type: 'text/csv' }),
        occurredAt,
      ),
    ).rejects.toMatchObject({
      code: 'OBJECT_STORE_FAILED',
    } satisfies Partial<StoredObjectUploadError>)

    expect(harness.current()).toBeNull()
    expect(harness.repository.discardPending).toHaveBeenCalledWith(objectId)
  })

  it('keeps pending metadata when orphan cleanup cannot be confirmed', async () => {
    const harness = createHarness()
    vi.mocked(harness.storage.putOriginal).mockRejectedValueOnce(
      new Error('store unavailable'),
    )
    vi.mocked(harness.storage.exists).mockRejectedValueOnce(
      new Error('store still unavailable'),
    )

    await expect(
      harness.service.upload(
        new File(['data'], 'data.csv', { type: 'text/csv' }),
        occurredAt,
      ),
    ).rejects.toMatchObject({
      code: 'OBJECT_STORE_FAILED',
    } satisfies Partial<StoredObjectUploadError>)

    expect((harness.current() as PendingStoredObject | null)?.state).toBe(
      'pending',
    )
    expect(harness.repository.discardPending).not.toHaveBeenCalled()
  })

  it('never deletes a pre-existing object on an impossible ID collision', async () => {
    const harness = createHarness()
    vi.mocked(harness.storage.putOriginal).mockRejectedValueOnce(
      new StorageError(
        'OBJECT_ALREADY_EXISTS',
        'Generated object key already exists.',
      ),
    )

    await expect(
      harness.service.upload(
        new File(['data'], 'data.csv', { type: 'text/csv' }),
        occurredAt,
      ),
    ).rejects.toMatchObject({
      code: 'OBJECT_STORE_FAILED',
    } satisfies Partial<StoredObjectUploadError>)

    expect(harness.repository.discardPending).toHaveBeenCalledWith(objectId)
    expect(harness.storage.exists).not.toHaveBeenCalled()
    expect(harness.storage.delete).not.toHaveBeenCalled()
  })
})
