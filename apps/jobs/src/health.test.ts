import { describe, expect, it } from 'vitest'

import { createJobsHealthHandler } from './health'

describe('jobs worker health endpoints', () => {
  it('stays live while refusing readiness before Connect is active', async () => {
    const handler = createJobsHealthHandler({ isReady: () => false })

    expect(
      (await handler(new Request('http://jobs.test/health/live'))).status,
    ).toBe(200)
    const readiness = await handler(new Request('http://jobs.test/ready'))
    expect(readiness.status).toBe(503)
    await expect(readiness.json()).resolves.toEqual({
      service: 'dosvit-jobs',
      state: 'not-ready',
    })
  })

  it('reports readiness only when every live dependency is ready', async () => {
    const handler = createJobsHealthHandler({ isReady: () => true })

    expect(
      (await handler(new Request('http://jobs.test/health/ready'))).status,
    ).toBe(200)
    expect(
      (await handler(new Request('http://jobs.test/unknown'))).status,
    ).toBe(404)
  })

  it('fails closed when a live dependency check rejects', async () => {
    const handler = createJobsHealthHandler({
      isReady: async () => Promise.reject(new Error('database unavailable')),
    })

    expect(
      (await handler(new Request('http://jobs.test/health/ready'))).status,
    ).toBe(503)
  })
})
