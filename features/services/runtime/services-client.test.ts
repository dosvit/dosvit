import type { ServicesContractClient } from '@dosvit/contracts/services'
import type { ReadyStoredObject } from '@dosvit/contracts/stored-objects'
import { describe, expect, it, vi } from 'vitest'

import {
  createServicesClientFacade,
  type ServicesClientSource,
} from './services-client'

describe('Services client facade', () => {
  it('copies the complete callable tree and binds uploads to Services', async () => {
    const procedure = vi.fn()
    const uploaded: ReadyStoredObject = {
      id: 'a9000000-0000-4000-8000-000000000001',
      ownerFeature: 'services',
      originalName: 'forma.pdf',
      mediaType: 'application/pdf',
      sizeBytes: 512,
      sha256: 'a'.repeat(64),
      state: 'ready',
      createdAt: '2026-01-01T00:00:00.000Z',
      readyAt: '2026-01-01T00:00:00.000Z',
    }
    const upload = vi.fn(async () => uploaded)
    const rpc = {
      catalog: procedure,
      section: procedure,
      get: procedure,
      media: { download: procedure },
      admin: {
        settings: { get: procedure, update: procedure },
        references: procedure,
        sections: {
          list: procedure,
          get: procedure,
          create: procedure,
          update: procedure,
          publish: procedure,
          unpublish: procedure,
          archive: procedure,
          restore: procedure,
          remove: procedure,
        },
        items: {
          list: procedure,
          get: procedure,
          create: procedure,
          update: procedure,
          publish: procedure,
          unpublish: procedure,
          archive: procedure,
          restore: procedure,
          remove: procedure,
        },
      },
    } as unknown as ServicesContractClient
    const source: ServicesClientSource = {
      services: rpc,
      storedObjects: { upload },
    }

    const facade = createServicesClientFacade(source)
    const file = new File(['fixture'], 'forma.pdf', {
      type: 'application/pdf',
    })

    expect(facade).not.toBe(rpc)
    expect(facade.admin.items).not.toBe(rpc.admin.items)
    expect(facade.admin.items.restore).not.toBe(procedure)
    await facade.catalog({})
    expect(procedure).toHaveBeenCalledWith({})
    await expect(facade.uploadTemplate(file)).resolves.toEqual(uploaded)
    expect(upload).toHaveBeenCalledWith({
      ownerFeature: 'services',
      file,
    })
  })
})
