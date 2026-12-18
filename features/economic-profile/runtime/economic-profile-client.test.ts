import type { EconomicProfileContractClient } from '@dosvit/contracts/economic-profile'
import { describe, expect, it, vi } from 'vitest'

import { createEconomicProfileClientFacade } from './economic-profile-client'

describe('Economic Profile client facade', () => {
  it('copies the full callable tree without returning dynamic proxies', () => {
    const procedure = vi.fn()
    const rpc = {
      getCategory: procedure,
      admin: {
        listSections: procedure,
        getSection: procedure,
        saveSection: procedure,
        setSectionVisibility: procedure,
        assets: {
          attach: procedure,
          remove: procedure,
          reorder: procedure,
          updateMetadata: procedure,
        },
      },
    } as unknown as EconomicProfileContractClient

    const upload = vi.fn()
    const facade = createEconomicProfileClientFacade({
      economicProfile: rpc,
      storedObjects: { upload },
    })

    expect(facade).not.toBe(rpc)
    expect(facade.admin).not.toBe(rpc.admin)
    expect(facade.admin.assets).not.toBe(rpc.admin.assets)
    expect(facade.getCategory).not.toBe(procedure)
    expect(facade.admin.assets.updateMetadata).not.toBe(procedure)
    expect(facade.uploadObject).toBeTypeOf('function')
  })
})
