import { describe, expect, it, vi } from 'vitest'

import { createVueSafeClientFacade } from './vue-safe-client'

describe('createVueSafeClientFacade', () => {
  it('keeps serialization probes away from oRPC callable proxies', async () => {
    const procedure = vi.fn(
      async (
        input: { readonly id: string },
        options?: { readonly context: { readonly traceId: string } },
      ) => ({ input, options }),
    )
    const serializationProbe = vi.fn(() => null)
    const proxy = new Proxy(procedure, {
      get(target, property, receiver) {
        if (property === 'toJSON') {
          return serializationProbe
        }

        return Reflect.get(target, property, receiver)
      },
    })
    const facade = createVueSafeClientFacade({
      records: {
        get: proxy,
      },
    })

    expect(JSON.stringify(facade)).toBe('{"records":{}}')
    expect(serializationProbe).not.toHaveBeenCalled()
    const options = { context: { traceId: 'trace-1' } }
    await expect(
      facade.records.get({ id: 'record-1' }, options),
    ).resolves.toEqual({
      input: { id: 'record-1' },
      options,
    })
    expect(procedure).toHaveBeenCalledWith({ id: 'record-1' }, options)
    expect(facade.records.get).not.toBe(proxy)
  })
})
