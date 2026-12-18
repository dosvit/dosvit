import { describe, expect, it } from 'vitest'

import { createJobsInngestClient, jobsAppId } from './client'

describe('jobs Inngest client', () => {
  it('uses the explicitly injected Inngest environment', () => {
    const client = createJobsInngestClient('sha-test', {
      INNGEST_API_BASE_URL: 'https://api.inngest.example.test',
      INNGEST_DEV: '0',
      INNGEST_ENV: 'production',
      INNGEST_EVENT_API_BASE_URL: 'https://events.inngest.example.test',
      INNGEST_EVENT_KEY: 'event-key',
      INNGEST_SIGNING_KEY: 'signkey-test',
      INNGEST_SIGNING_KEY_FALLBACK: 'signkey-fallback',
    })

    expect(client.id).toBe(jobsAppId)
    expect(client.appVersion).toBe('sha-test')
    expect(client.mode).toBe('cloud')
    expect(client.env).toBe('production')
    expect(client.apiBaseUrl).toBe('https://api.inngest.example.test')
    expect(client.eventBaseUrl).toBe('https://events.inngest.example.test')
    expect(client.eventKey).toBe('event-key')
    expect(client.signingKey).toBe('signkey-test')
    expect(client.signingKeyFallback).toBe('signkey-fallback')
  })

  it('honors an explicitly injected local mode and endpoint', () => {
    const client = createJobsInngestClient('local-test', {
      INNGEST_DEV: 'http://127.0.0.1:9191',
    })

    expect(client.mode).toBe('dev')
    expect(client.apiBaseUrl).toBe('http://127.0.0.1:9191/')
    expect(client.eventBaseUrl).toBe('http://127.0.0.1:9191/')
  })
})
