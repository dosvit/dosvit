import { describe, expect, it } from 'vitest'

import { readJobsWorkerConfig } from './worker-config'

describe('jobs worker configuration', () => {
  it('uses bounded local defaults', () => {
    expect(readJobsWorkerConfig({})).toEqual({
      appVersion: 'local-dev',
      gatewayUrl: 'ws://127.0.0.1:8289/v0/connect',
      healthHost: '127.0.0.1',
      healthPort: 8091,
      instanceId: 'dosvit-jobs-local',
      maxWorkerConcurrency: 8,
    })
  })

  it('accepts an explicit production worker identity and secure gateway', () => {
    expect(
      readJobsWorkerConfig({
        DOSVIT_INNGEST_GATEWAY_URL:
          'wss://inngest-connect.example.test/v0/connect',
        DOSVIT_JOBS_APP_VERSION: 'sha-1a2b3c',
        DOSVIT_JOBS_INSTANCE_ID: 'dosvit-jobs-7f8bc',
        DOSVIT_JOBS_MAX_CONCURRENCY: '12',
      }),
    ).toMatchObject({
      appVersion: 'sha-1a2b3c',
      gatewayUrl: 'wss://inngest-connect.example.test/v0/connect',
      instanceId: 'dosvit-jobs-7f8bc',
      maxWorkerConcurrency: 12,
    })
  })

  it.each([
    'https://inngest.example.test/v0/connect',
    'ws://user:secret@inngest.example.test/v0/connect',
    'ws://inngest.example.test/v0/connect?token=secret',
  ])('rejects unsafe gateway URL %s', (gatewayUrl) => {
    expect(() =>
      readJobsWorkerConfig({
        DOSVIT_INNGEST_GATEWAY_URL: gatewayUrl,
      }),
    ).toThrow()
  })
})
