import { describe, expect, it, vi } from 'vitest'

import {
  type AdminAuthorizationClientSource,
  createAdminAuthorizationClientFacade,
} from './authorization-client-facade'

describe('admin authorization client facade', () => {
  it('copies the current procedure without inspecting the oRPC proxy', async () => {
    const current = vi.fn().mockResolvedValue({
      organizationId: 'org_test_hromada',
      scopes: ['news:read'],
    })
    const facade = createAdminAuthorizationClientFacade({
      authorization: { current },
    } as unknown as AdminAuthorizationClientSource)

    expect(current).not.toHaveBeenCalled()
    await expect(facade.current({})).resolves.toMatchObject({
      scopes: ['news:read'],
    })
    expect(current).toHaveBeenCalledWith({})
  })
})
