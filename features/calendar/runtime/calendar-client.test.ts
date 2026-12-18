import type { CalendarContractClient } from '@dosvit/contracts/calendar'
import { describe, expect, it, vi } from 'vitest'

import { createCalendarClientFacade } from './calendar-client'

describe('Calendar client facade', () => {
  it('wraps every callable branch without returning the dynamic source', async () => {
    const procedure = vi.fn()
    const rpc = {
      list: procedure,
      get: procedure,
      facets: procedure,
      upcoming: procedure,
      admin: {
        list: procedure,
        get: procedure,
        references: procedure,
        create: procedure,
        update: procedure,
        publish: procedure,
        unpublish: procedure,
        archive: procedure,
        restore: procedure,
        remove: procedure,
        types: {
          list: procedure,
          create: procedure,
          update: procedure,
          setActive: procedure,
          remove: procedure,
        },
        tags: {
          list: procedure,
          create: procedure,
          update: procedure,
          setActive: procedure,
          remove: procedure,
        },
      },
    } as unknown as CalendarContractClient
    const upload = vi.fn()
    const source = { calendar: rpc, storedObjects: { upload } }
    const facade = createCalendarClientFacade(source)

    expect(facade).not.toBe(rpc)
    expect(facade.admin).not.toBe(rpc.admin)
    expect(facade.admin.types).not.toBe(rpc.admin.types)
    expect(facade.list).not.toBe(procedure)
    expect(facade.admin.tags.remove).not.toBe(procedure)
    expect(facade.uploadObject).toBeTypeOf('function')
    await facade.upcoming({ limit: 4 })
    expect(procedure).toHaveBeenCalledWith({ limit: 4 })
  })
})
