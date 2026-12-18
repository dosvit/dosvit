import { describe, expect, it, vi } from 'vitest'

import {
  createPublicDiscussionsClientFacade,
  type PublicDiscussionsClientSource,
} from './public-discussions-client'

describe('Public Discussions client facade', () => {
  it('copies procedures and binds feature-owned uploads without proxy inspection', async () => {
    const procedure = vi.fn()
    const upload = vi.fn().mockResolvedValue({ id: 'object-id' })
    const source = {
      publicDiscussions: {
        overview: procedure,
        acts: { list: procedure, get: procedure },
        consultations: { list: procedure, get: procedure },
        comments: {
          list: procedure,
          create: procedure,
          react: procedure,
          removeReaction: procedure,
        },
        admin: {
          references: procedure,
          settings: { get: procedure, update: procedure },
          acts: {
            list: procedure,
            get: procedure,
            create: procedure,
            update: procedure,
            schedule: procedure,
            close: procedure,
            visibility: procedure,
            archive: procedure,
          },
          consultations: {
            list: procedure,
            get: procedure,
            create: procedure,
            update: procedure,
            archive: procedure,
          },
          comments: { list: procedure },
          moderation: procedure,
          categories: {
            list: procedure,
            create: procedure,
            update: procedure,
            deactivate: procedure,
            reactivate: procedure,
          },
          types: {
            list: procedure,
            create: procedure,
            update: procedure,
            deactivate: procedure,
            reactivate: procedure,
          },
          tags: {
            list: procedure,
            create: procedure,
            update: procedure,
            deactivate: procedure,
            reactivate: procedure,
          },
        },
      },
      storedObjects: { upload },
    } as unknown as PublicDiscussionsClientSource

    const facade = createPublicDiscussionsClientFacade(source)

    expect(facade.overview).not.toBe(procedure)
    expect(facade.comments.create).not.toBe(procedure)
    expect(facade.admin.acts.archive).not.toBe(procedure)
    expect(facade.admin.tags.reactivate).not.toBe(procedure)
    expect(facade.uploadObject).toBeTypeOf('function')
    expect(procedure).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
    const file = new File(['image'], 'map.png', { type: 'image/png' })

    await facade.uploadObject(file)

    expect(upload).toHaveBeenCalledWith({
      ownerFeature: 'public-discussions',
      file,
    })
  })
})
