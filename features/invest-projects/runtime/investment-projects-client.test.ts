import { describe, expect, it, vi } from 'vitest'

import {
  createInvestmentProjectsClientFacade,
  type InvestmentProjectsClientSource,
} from './investment-projects-client'

describe('createInvestmentProjectsClientFacade', () => {
  it('copies the explicit contract surface and pins upload ownership', async () => {
    const listProcedure = vi.fn(async () => ({ items: [] }))
    const serializationProbe = vi.fn(() => null)
    const list = new Proxy(listProcedure, {
      get(target, property, receiver) {
        if (property === 'toJSON') return serializationProbe
        return Reflect.get(target, property, receiver)
      },
    })
    const upload = vi.fn().mockResolvedValue({ id: 'object-id' })
    const source = {
      investmentProjects: {
        list,
        getBySlug: vi.fn(),
        facets: vi.fn(),
        admin: {
          list: vi.fn(),
          get: vi.fn(),
          create: vi.fn(),
          update: vi.fn(),
          publish: vi.fn(),
          unpublish: vi.fn(),
          archive: vi.fn(),
          restore: vi.fn(),
          categories: {
            list: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            deactivate: vi.fn(),
            reactivate: vi.fn(),
          },
          fundingSources: {
            list: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            deactivate: vi.fn(),
            reactivate: vi.fn(),
          },
          tags: {
            search: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
          },
          statistics: vi.fn(),
        },
      },
      storedObjects: { upload },
    } as unknown as InvestmentProjectsClientSource
    const client = createInvestmentProjectsClientFacade(source)
    const file = new File(['fixture'], 'fixture.txt', { type: 'text/plain' })

    expect(client.list).not.toBe(list)
    JSON.stringify(client)
    expect(serializationProbe).not.toHaveBeenCalled()
    await client.list({})
    expect(listProcedure).toHaveBeenCalledWith({})
    await client.uploadObject(file)
    expect(upload).toHaveBeenCalledWith({
      ownerFeature: 'invest-projects',
      file,
    })
  })
})
