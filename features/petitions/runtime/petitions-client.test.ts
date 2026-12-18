import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { describe, expect, it, vi } from 'vitest'

import {
  createPetitionsClientFacade,
  type PetitionsClientSource,
} from './petitions-client'

describe('Petitions client facade', () => {
  it('copies every contract branch without invoking a procedure', () => {
    const procedure = vi.fn()
    const source = {
      petitions: {
        public: {
          activeCategories: procedure,
          overview: procedure,
          list: procedure,
          get: procedure,
          rules: procedure,
          download: procedure,
        },
        member: {
          listMine: procedure,
          listSigned: procedure,
          getMine: procedure,
          createMine: procedure,
          signatureState: procedure,
          sign: procedure,
          downloadMine: procedure,
        },
        admin: {
          references: procedure,
          list: procedure,
          get: procedure,
          createForMember: procedure,
          updateContent: procedure,
          publish: procedure,
          reject: procedure,
          completeCollection: procedure,
          answer: procedure,
          download: procedure,
          categories: {
            list: procedure,
            create: procedure,
            update: procedure,
            deactivate: procedure,
            reactivate: procedure,
          },
          receptionPoints: {
            list: procedure,
            create: procedure,
            update: procedure,
            deactivate: procedure,
            reactivate: procedure,
          },
          settings: { get: procedure, update: procedure },
          help: { get: procedure, update: procedure },
          signers: { list: procedure, export: procedure },
          statistics: procedure,
          notifications: { list: procedure, retry: procedure },
        },
      },
      storedObjects: { upload: procedure },
    } as unknown as PetitionsClientSource

    const facade = createPetitionsClientFacade(source)
    expect(facade.public.activeCategories).not.toBe(procedure)
    expect(facade.public.overview).not.toBe(procedure)
    expect(facade.member.sign).not.toBe(procedure)
    expect(facade.admin.completeCollection).not.toBe(procedure)
    expect(facade.admin.receptionPoints.reactivate).not.toBe(procedure)
    expect(facade.admin.notifications.retry).not.toBe(procedure)
    expect(procedure).not.toHaveBeenCalled()
  })

  it('scopes uploads to the Petitions owner boundary', async () => {
    const upload = vi.fn(
      async () =>
        ({
          id: '8f000000-0000-4000-8000-000000000001',
          ownerFeature: 'petitions',
          originalName: 'petition.pdf',
          mediaType: 'application/pdf',
          sizeBytes: 128,
          sha256: 'a'.repeat(64),
          state: 'ready',
          createdAt: '2026-01-01T00:00:00.000Z',
          readyAt: '2026-01-01T00:00:00.000Z',
        }) as unknown as ReadyStoredObject,
    )
    const procedure = vi.fn()
    const source = {
      petitions: new Proxy(
        {},
        { get: () => new Proxy({}, { get: () => procedure }) },
      ),
      storedObjects: { upload },
    } as unknown as PetitionsClientSource
    // The facade eagerly reads deep procedures, so provide the complete mock.
    const base = createPetitionsClientFacade({
      ...(source as PetitionsClientSource),
      petitions: {
        public: {
          activeCategories: procedure,
          overview: procedure,
          list: procedure,
          get: procedure,
          rules: procedure,
          download: procedure,
        },
        member: {
          listMine: procedure,
          listSigned: procedure,
          getMine: procedure,
          createMine: procedure,
          signatureState: procedure,
          sign: procedure,
          downloadMine: procedure,
        },
        admin: {
          references: procedure,
          list: procedure,
          get: procedure,
          createForMember: procedure,
          updateContent: procedure,
          publish: procedure,
          reject: procedure,
          completeCollection: procedure,
          answer: procedure,
          download: procedure,
          categories: {
            list: procedure,
            create: procedure,
            update: procedure,
            deactivate: procedure,
            reactivate: procedure,
          },
          receptionPoints: {
            list: procedure,
            create: procedure,
            update: procedure,
            deactivate: procedure,
            reactivate: procedure,
          },
          settings: { get: procedure, update: procedure },
          help: { get: procedure, update: procedure },
          signers: { list: procedure, export: procedure },
          statistics: procedure,
          notifications: { list: procedure, retry: procedure },
        },
      } as PetitionsClientSource['petitions'],
    })

    const file = new File(['petition'], 'petition.pdf', {
      type: 'application/pdf',
    })
    await base.uploadObject(file)
    expect(upload).toHaveBeenCalledWith({ ownerFeature: 'petitions', file })
  })
})
