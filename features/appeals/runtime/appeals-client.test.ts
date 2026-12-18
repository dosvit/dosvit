import { describe, expect, it, vi } from 'vitest'

import {
  type AppealsClientSource,
  createAppealsClientFacade,
} from './appeals-client'

describe('Appeals client facade', () => {
  it('copies public, member, and admin procedures without invoking them', () => {
    const procedure = vi.fn()
    const source = {
      appeals: {
        public: {
          overview: procedure,
          topics: procedure,
          list: procedure,
          get: procedure,
          rules: procedure,
          terms: procedure,
          download: procedure,
        },
        member: {
          listMine: procedure,
          getMine: procedure,
          createMine: procedure,
          downloadMine: procedure,
        },
        admin: {
          references: procedure,
          list: procedure,
          get: procedure,
          createForMember: procedure,
          updateContent: procedure,
          transition: procedure,
          download: procedure,
          topics: {
            list: procedure,
            create: procedure,
            update: procedure,
            deactivate: procedure,
            reactivate: procedure,
          },
          statuses: {
            list: procedure,
            create: procedure,
            update: procedure,
            deactivate: procedure,
            reactivate: procedure,
          },
          workflow: { replace: procedure },
          settings: { get: procedure, update: procedure },
          statistics: procedure,
          export: procedure,
          notifications: { list: procedure, retry: procedure },
        },
      },
    } as unknown as AppealsClientSource

    const client = createAppealsClientFacade(source)

    expect(client.public.overview).not.toBe(procedure)
    expect(client.public.topics).not.toBe(procedure)
    expect(client.uploadObject).toBeTypeOf('function')
    expect(client.member.createMine).not.toBe(procedure)
    expect(client.admin.transition).not.toBe(procedure)
    expect(client.admin.notifications.retry).not.toBe(procedure)
    expect(procedure).not.toHaveBeenCalled()
  })
})
