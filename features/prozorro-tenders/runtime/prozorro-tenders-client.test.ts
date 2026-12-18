import { describe, expect, it, vi } from 'vitest'

import {
  createProzorroTendersClientFacade,
  type ProzorroTendersClientSource,
} from './prozorro-tenders-client'

describe('Prozorro Tenders client facade', () => {
  it('copies only procedures from the feature contract', () => {
    const list = vi.fn()
    const source = {
      prozorroTenders: {
        public: {
          list,
          facets: vi.fn(),
          statistics: vi.fn(),
        },
        admin: {
          overview: vi.fn(),
          updateSettings: vi.fn(),
        },
      },
    } as unknown as ProzorroTendersClientSource

    const facade = createProzorroTendersClientFacade(source)
    expect(facade.public.list).not.toBe(list)
    expect(Object.keys(facade)).toEqual(['public', 'admin'])
  })
})
