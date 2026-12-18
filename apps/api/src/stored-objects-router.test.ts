import {
  storedObjectUploadMediaTypes as contractUploadMediaTypes,
  type ReadyStoredObject,
} from '@dosvit/contracts/stored-objects'
import { storedObjectUploadMediaTypes as serviceUploadMediaTypes } from '@dosvit/stored-objects/server'
import { call } from '@orpc/server'
import { describe, expect, it, vi } from 'vitest'

import type { Context } from './context'
import { storedObjectsRouter } from './stored-objects-router'

const now = new Date('2026-07-31T00:00:00.000Z')
const uploaded = {
  id: '20000000-0000-4000-8000-000000000001',
  ownerFeature: 'documents',
  originalName: 'rishennia.pdf',
  mediaType: 'application/pdf',
  sizeBytes: 3,
  sha256: '0'.repeat(64),
  state: 'ready',
  createdAt: now.toISOString(),
  readyAt: now.toISOString(),
} satisfies ReadyStoredObject

const createContext = (
  scopes: readonly string[],
  enabledFeatureKeys: readonly string[] = ['documents'],
): Context =>
  ({
    actor: {
      actorId: '30000000-0000-4000-8000-000000000001',
      displayName: 'Тестовий адміністратор',
      email: 'admin@example.test',
      phone: '+380 00 000 00 00',
      subject: 'test-subject',
      organizationId: 'test-organization',
      scopes,
    },
    municipality: {
      id: '10000000-0000-4000-8000-000000000001',
      organizationId: 'test-organization',
      enabledFeatureKeys,
    },
    now,
    requestId: 'request-files',
    storedObjectUploader: {
      upload: vi.fn(async (ownerFeature) => ({
        ...uploaded,
        ownerFeature,
      })),
    },
  }) as unknown as Context

const file = new File(['pdf'], 'rishennia.pdf', {
  type: 'application/pdf',
})

describe('stored object router', () => {
  it('keeps the browser contract and server allowlists identical', () => {
    expect([...serviceUploadMediaTypes].sort()).toEqual(
      [...contractUploadMediaTypes].sort(),
    )
  })

  it('uploads for an enabled feature with its write permission', async () => {
    const context = createContext(['documents:write'])

    await expect(
      call(
        storedObjectsRouter.upload,
        { ownerFeature: 'documents', file },
        { context },
      ),
    ).resolves.toEqual(uploaded)
    expect(context.storedObjectUploader?.upload).toHaveBeenCalledWith(
      'documents',
      file,
      now,
    )
  })

  it('rejects a disabled owner before touching storage', async () => {
    const context = createContext(['documents:write'], [])

    await expect(
      call(
        storedObjectsRouter.upload,
        { ownerFeature: 'documents', file },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(context.storedObjectUploader?.upload).not.toHaveBeenCalled()
  })

  it('maps Calendar uploads to the Calendar write permission', async () => {
    const context = createContext(['calendar:write'], ['calendar'])

    await expect(
      call(
        storedObjectsRouter.upload,
        { ownerFeature: 'calendar', file },
        { context },
      ),
    ).resolves.toMatchObject({ ownerFeature: 'calendar' })
    expect(context.storedObjectUploader?.upload).toHaveBeenCalledWith(
      'calendar',
      file,
      now,
    )
  })

  it('maps Broadcast cover uploads to the Broadcasts write permission', async () => {
    const context = createContext(['broadcasts:write'], ['broadcasts'])

    await expect(
      call(
        storedObjectsRouter.upload,
        { ownerFeature: 'broadcasts', file },
        { context },
      ),
    ).resolves.toMatchObject({ ownerFeature: 'broadcasts' })
    expect(context.storedObjectUploader?.upload).toHaveBeenCalledWith(
      'broadcasts',
      file,
      now,
    )
  })

  it('maps Economic Profile uploads to its section-write permission', async () => {
    const context = createContext(
      ['economic-profile:write'],
      ['economic-profile'],
    )

    await expect(
      call(
        storedObjectsRouter.upload,
        { ownerFeature: 'economic-profile', file },
        { context },
      ),
    ).resolves.toMatchObject({ ownerFeature: 'economic-profile' })
    expect(context.storedObjectUploader?.upload).toHaveBeenCalledWith(
      'economic-profile',
      file,
      now,
    )
  })

  it('maps Survey uploads to its write permission', async () => {
    const context = createContext(['survey:write'], ['survey'])

    await expect(
      call(
        storedObjectsRouter.upload,
        { ownerFeature: 'survey', file },
        { context },
      ),
    ).resolves.toMatchObject({ ownerFeature: 'survey' })
  })

  it('maps Open Budget uploads to its settings permission', async () => {
    const context = createContext(['open-budget:configure'], ['open-budget'])

    await expect(
      call(
        storedObjectsRouter.upload,
        { ownerFeature: 'open-budget', file },
        { context },
      ),
    ).resolves.toMatchObject({ ownerFeature: 'open-budget' })
  })

  it('maps Public Discussions rich-text uploads to its write permission', async () => {
    const context = createContext(
      ['public-discussions:write'],
      ['public-discussions'],
    )

    await expect(
      call(
        storedObjectsRouter.upload,
        { ownerFeature: 'public-discussions', file },
        { context },
      ),
    ).resolves.toMatchObject({ ownerFeature: 'public-discussions' })
    expect(context.storedObjectUploader?.upload).toHaveBeenCalledWith(
      'public-discussions',
      file,
      now,
    )
  })

  it('maps member Appeals uploads to its submit permission', async () => {
    const context = createContext(['appeals:submit'], ['appeals'])

    await expect(
      call(
        storedObjectsRouter.upload,
        { ownerFeature: 'appeals', file },
        { context },
      ),
    ).resolves.toMatchObject({ ownerFeature: 'appeals' })
  })

  it('maps member Jobs uploads to its application permission', async () => {
    const context = createContext(['jobs:applications'], ['jobs'])

    await expect(
      call(
        storedObjectsRouter.upload,
        { ownerFeature: 'jobs', file },
        { context },
      ),
    ).resolves.toMatchObject({ ownerFeature: 'jobs' })
  })

  it('rejects a missing feature permission', async () => {
    const context = createContext([])

    await expect(
      call(
        storedObjectsRouter.upload,
        { ownerFeature: 'documents', file },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(context.storedObjectUploader?.upload).not.toHaveBeenCalled()
  })
})
