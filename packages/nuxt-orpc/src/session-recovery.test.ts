import { describe, expect, it, vi } from 'vitest'

import { withAdminSessionRecovery } from './session-recovery'

const request = new Request('https://admin.example.test/rpc/platform/bootstrap')

const respond = (status: number) =>
  vi.fn(async () => new Response(null, { status }))

const memoryStorage = () => {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
  }
}

describe('admin session recovery', () => {
  it('leaves every answer but 401 alone', async () => {
    for (const status of [200, 400, 403, 500, 502]) {
      const reload = vi.fn()
      const fetch = withAdminSessionRecovery(respond(status), {
        now: () => 1_000_000,
        reload,
        storage: memoryStorage(),
      })

      expect((await fetch(request, {})).status).toBe(status)
      expect(reload).not.toHaveBeenCalled()
    }
  })

  it('sends the page back through the proxy when the session has lapsed', async () => {
    const reload = vi.fn()
    const fetch = withAdminSessionRecovery(respond(401), {
      now: () => 1_000_000,
      reload,
      storage: memoryStorage(),
    })

    expect((await fetch(request, {})).status).toBe(401)
    expect(reload).toHaveBeenCalledOnce()
  })

  it('reloads at most once a minute, so a lasting refusal ends in an error', async () => {
    let now = 1_000_000
    const reload = vi.fn()
    const fetch = withAdminSessionRecovery(respond(401), {
      now: () => now,
      reload,
      storage: memoryStorage(),
    })

    await fetch(request, {})
    now += 59_000
    await fetch(request, {})
    expect(reload).toHaveBeenCalledOnce()

    now += 2_000
    await fetch(request, {})
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('does not reload when it cannot remember having reloaded', async () => {
    const reload = vi.fn()
    const throwing = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }

    await withAdminSessionRecovery(respond(401), {
      now: () => 1_000_000,
      reload,
      storage: null,
    })(request, {})
    await withAdminSessionRecovery(respond(401), {
      now: () => 1_000_000,
      reload,
      storage: throwing,
    })(request, {})

    expect(reload).not.toHaveBeenCalled()
  })
})
