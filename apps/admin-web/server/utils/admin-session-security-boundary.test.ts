import { describe, expect, it, vi } from 'vitest'

const nuxt = vi.hoisted(() => ({
  requestEvent: undefined as
    | {
        context: Record<string, unknown>
        node: { req: { rawHeaders: string[] } }
      }
    | undefined,
}))

vi.mock('nuxt/app', () => ({
  useRequestEvent: () => nuxt.requestEvent,
  useRuntimeConfig: () => ({ public: { dosvitAdminAuthEnabled: true } }),
  useState: <T>(_key: string, initialize: () => T) => ({ value: initialize() }),
}))

import { useAdminSession } from '../../app/auth/use-admin-session'
import { requireTrustedAdminProxyAssertion } from './trusted-admin-proxy'

describe('admin client session security boundary', () => {
  it('hydrates presentation identity without exposing the trusted bearer', () => {
    const event = {
      context: {},
      node: {
        req: {
          rawHeaders: [
            'Authorization',
            'Bearer signed.admin.id.token',
            'X-Forwarded-Preferred-Username',
            'Олена Коваль',
            'X-Forwarded-Email',
            'olena@example.test',
          ],
        },
      },
    }
    nuxt.requestEvent = event

    expect(requireTrustedAdminProxyAssertion(event as never).bearerToken).toBe(
      'signed.admin.id.token',
    )

    const payload = useAdminSession().session.value
    expect(payload).toEqual({
      status: 'authenticated',
      identity: {
        displayName: 'Олена Коваль',
        email: 'olena@example.test',
      },
    })
    expect(event.context).not.toHaveProperty('bearerToken')
    expect(JSON.stringify(payload)).not.toContain('signed.admin.id.token')
  })
})
