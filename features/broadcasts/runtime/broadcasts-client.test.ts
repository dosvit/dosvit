import { describe, expect, it, vi } from 'vitest'

import {
  type BroadcastsClientSource,
  createBroadcastsClientFacade,
} from './broadcasts-client'

describe('createBroadcastsClientFacade', () => {
  it('materializes the contract and pins uploads to Broadcasts', async () => {
    const listProcedure = vi.fn(async () => ({ items: [] }))
    const serializationProbe = vi.fn(() => null)
    const list = new Proxy(listProcedure, {
      get(target, property, receiver) {
        if (property === 'toJSON') return serializationProbe
        return Reflect.get(target, property, receiver)
      },
    })
    const upload = vi.fn().mockResolvedValue({ id: 'cover-object' })
    const source = {
      broadcasts: {
        list,
        get: vi.fn(),
        facets: vi.fn(),
        about: vi.fn(),
        admin: {
          list: vi.fn(),
          get: vi.fn(),
          references: vi.fn(),
          create: vi.fn(),
          update: vi.fn(),
          publish: vi.fn(),
          unpublish: vi.fn(),
          archive: vi.fn(),
          restore: vi.fn(),
          remove: vi.fn(),
          updateAbout: vi.fn(),
        },
      },
      storedObjects: { upload },
    } as unknown as BroadcastsClientSource
    const client = createBroadcastsClientFacade(source)
    const file = new File(['jpeg'], 'cover.jpg', { type: 'image/jpeg' })

    JSON.stringify(client)
    expect(serializationProbe).not.toHaveBeenCalled()
    await client.list({ kind: 'board_meeting' })
    expect(listProcedure).toHaveBeenCalledWith({ kind: 'board_meeting' })
    await client.uploadObject(file)
    expect(upload).toHaveBeenCalledWith({
      ownerFeature: 'broadcasts',
      file,
    })
  })
})
