import { createOriginalObjectKey } from '@dosvit/storage/object-key'
import { describe, expect, it } from 'vitest'

import {
  createPendingStoredObject,
  markStoredObjectDeleted,
  markStoredObjectReady,
  retireStoredObject,
  revisePendingStoredObjectMetadata,
  type StoredObjectLifecycleError,
  type StoredObjectRegistration,
} from './lifecycle'

const objectId = '40000000-0000-4000-8000-000000000001'
const municipalityId = '00000000-0000-4000-8000-000000000001'
const createdAt = new Date('2026-01-01T00:00:00.000Z')

const registration = {
  id: objectId,
  municipalityId,
  ownerFeature: 'documents',
  objectKey: createOriginalObjectKey({
    extension: 'pdf',
    featureKey: 'documents',
    municipalityId,
    objectId,
  }),
  originalName: 'Вигаданий документ.pdf',
  mediaType: 'application/pdf',
  sizeBytes: 1_024,
  sha256: 'a'.repeat(64),
  createdAt,
} as const satisfies StoredObjectRegistration

describe('stored object lifecycle', () => {
  it('moves through the monotonic lifecycle with matching timestamps', () => {
    const pending = createPendingStoredObject(registration)
    const ready = markStoredObjectReady(
      pending,
      new Date('2026-01-01T00:01:00.000Z'),
    )
    const retired = retireStoredObject(
      ready,
      new Date('2026-02-01T00:00:00.000Z'),
    )
    const deleted = markStoredObjectDeleted(
      retired,
      new Date('2026-03-01T00:00:00.000Z'),
    )

    expect(pending).toMatchObject({
      state: 'pending',
      readyAt: null,
      retiredAt: null,
      deletedAt: null,
    })
    expect(ready).toMatchObject({
      state: 'ready',
      retiredAt: null,
      deletedAt: null,
    })
    expect(retired).toMatchObject({
      state: 'retired',
      deletedAt: null,
    })
    expect(deleted).toMatchObject({
      state: 'deleted',
      readyAt: ready.readyAt,
      retiredAt: retired.retiredAt,
    })
  })

  it('allows verified content metadata to change only while pending', () => {
    const pending = createPendingStoredObject(registration)
    const revised = revisePendingStoredObjectMetadata(pending, {
      originalName: 'Уточнений вигаданий документ.pdf',
      mediaType: 'application/pdf',
      sizeBytes: 2_048,
      sha256: 'b'.repeat(64),
    })
    const ready = markStoredObjectReady(
      revised,
      new Date('2026-01-01T00:01:00.000Z'),
    )

    expect(revised).toMatchObject({
      id: pending.id,
      municipalityId: pending.municipalityId,
      ownerFeature: pending.ownerFeature,
      objectKey: pending.objectKey,
      sizeBytes: 2_048,
      sha256: 'b'.repeat(64),
    })
    expect(() =>
      revisePendingStoredObjectMetadata(ready, {
        originalName: 'Спроба підміни.pdf',
        mediaType: 'application/pdf',
        sizeBytes: 3_072,
        sha256: 'c'.repeat(64),
      }),
    ).toThrow(
      expect.objectContaining<Partial<StoredObjectLifecycleError>>({
        code: 'INVALID_STATE',
      }),
    )
  })

  it('rejects skipped states and timestamps that move backwards', () => {
    const pending = createPendingStoredObject(registration)

    expect(() =>
      retireStoredObject(pending, new Date('2026-01-02T00:00:00.000Z')),
    ).toThrow(
      expect.objectContaining<Partial<StoredObjectLifecycleError>>({
        code: 'INVALID_STATE',
      }),
    )
    expect(() =>
      markStoredObjectReady(pending, new Date('2025-12-31T23:59:59.000Z')),
    ).toThrow(
      expect.objectContaining<Partial<StoredObjectLifecycleError>>({
        code: 'INVALID_TIMESTAMP',
      }),
    )
  })

  it.each([
    {
      name: 'foreign municipality key',
      value: {
        ...registration,
        municipalityId: '00000000-0000-4000-8000-000000000101',
      },
    },
    {
      name: 'foreign feature key',
      value: { ...registration, ownerFeature: 'static-pages' },
    },
    {
      name: 'negative size',
      value: { ...registration, sizeBytes: -1 },
    },
    {
      name: 'uppercase SHA-256',
      value: { ...registration, sha256: 'A'.repeat(64) },
    },
  ])('rejects invalid registration metadata: $name', ({ value }) => {
    expect(() => createPendingStoredObject(value)).toThrow(
      expect.objectContaining<Partial<StoredObjectLifecycleError>>({
        code: 'INVALID_METADATA',
      }),
    )
  })
})
