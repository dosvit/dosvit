import { describe, expect, it, vi } from 'vitest'

import { withRpcSuccessSignal } from './rpc-success-signal'

const call = async (url: string, status: number): Promise<string[]> => {
  const signalled: string[] = []
  const fetch = withRpcSuccessSignal(
    vi.fn(async () => new Response(null, { status })),
    (procedure) => signalled.push(procedure),
  )
  await fetch(new Request(url, { method: 'POST' }), {})
  return signalled
}

describe('RPC success signal', () => {
  it('names the procedure of a call that succeeded', async () => {
    await expect(
      call('https://admin.example.test/rpc/news/admin/update', 200),
    ).resolves.toEqual(['news/admin/update'])
  })

  it.each([400, 401, 403, 409, 500])(
    'stays silent when the call failed with %i',
    async (status) => {
      await expect(
        call('https://admin.example.test/rpc/news/admin/update', status),
      ).resolves.toEqual([])
    },
  )

  it('ignores anything that is not an RPC call', async () => {
    await expect(
      call('https://admin.example.test/health/ready', 200),
    ).resolves.toEqual([])
  })
})
