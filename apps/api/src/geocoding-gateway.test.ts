import type { PhotonSuggestion } from '@dosvit/geocoding-photon'
import { describe, expect, it, vi } from 'vitest'

import {
  createGeocodingGateway,
  createOptionalGeocodingGateway,
} from './geocoding-gateway'

const suggestion: PhotonSuggestion = {
  provider: 'photon',
  providerReference: 'osm:W:123',
  label: 'вул. Хрещатик, 1, Київ, Україна',
  latitude: 50.4501,
  longitude: 30.5234,
  address: {
    name: 'Хрещатик, 1',
    street: 'Хрещатик',
    houseNumber: '1',
    postcode: '01001',
    district: null,
    city: 'Київ',
    county: null,
    region: 'Київ',
    country: 'Україна',
    countryCode: 'UA',
  },
}

const searchInput = (scope: string) => ({
  scope,
  query: 'вулиця Шевченка 7',
  limit: 5,
  bias: { latitude: 49.84, longitude: 24.03 },
})

const reverseInput = (scope: string) => ({
  scope,
  latitude: 49.84,
  longitude: 24.03,
})

describe('geocoding gateway', () => {
  it('shares a bounded rate budget within each municipality scope', async () => {
    let timestamp = 1_000
    const search = vi.fn(async () => ({
      status: 'ok' as const,
      value: [suggestion],
    }))
    const reverse = vi.fn(async () => ({
      status: 'ok' as const,
      value: suggestion,
    }))
    const gateway = createGeocodingGateway({
      client: { search, reverse },
      requestsPerMinute: 2,
      now: () => timestamp,
    })

    await expect(
      gateway.search(searchInput('municipality-a')),
    ).resolves.toMatchObject({ status: 'ok' })
    await expect(
      gateway.reverse(reverseInput('municipality-a')),
    ).resolves.toMatchObject({ status: 'ok' })
    await expect(
      gateway.search(searchInput('municipality-a')),
    ).resolves.toEqual({ status: 'unavailable', reason: 'rate-limit' })
    await expect(
      gateway.reverse(reverseInput('municipality-b')),
    ).resolves.toMatchObject({ status: 'ok' })

    timestamp += 59_999
    await expect(
      gateway.search(searchInput('municipality-a')),
    ).resolves.toEqual({ status: 'unavailable', reason: 'rate-limit' })

    timestamp += 1
    await expect(
      gateway.search(searchInput('municipality-a')),
    ).resolves.toMatchObject({ status: 'ok' })
    expect(search).toHaveBeenCalledTimes(2)
    expect(reverse).toHaveBeenCalledTimes(2)
  })

  it('requires a complete server-only configuration when any setting is present', () => {
    expect(createOptionalGeocodingGateway({})).toBeUndefined()
    expect(() =>
      createOptionalGeocodingGateway({
        DOSVIT_PHOTON_TIMEOUT_MS: '1000',
      }),
    ).toThrow(/DOSVIT_PHOTON_URL/)
    expect(() =>
      createOptionalGeocodingGateway({
        DOSVIT_PHOTON_URL: 'http://photon:2322',
        DOSVIT_GEOCODING_REQUESTS_PER_MINUTE: '0',
      }),
    ).toThrow(/1 to 10000/)
  })

  it('propagates the Photon timeout as an unavailable server result', async () => {
    const gateway = createOptionalGeocodingGateway(
      {
        DOSVIT_PHOTON_URL: 'http://photon:2322',
        DOSVIT_PHOTON_TIMEOUT_MS: '100',
      },
      {
        fetch: async (_input, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'))
            })
          }),
      },
    )

    await expect(
      gateway?.search(searchInput('municipality-a')),
    ).resolves.toEqual({ status: 'unavailable', reason: 'timeout' })
  })

  it('honors the configured global Photon concurrency cap', async () => {
    let release!: () => void
    const pending = new Promise<Response>((resolve) => {
      release = () =>
        resolve(
          Response.json({
            type: 'FeatureCollection',
            features: [],
          }),
        )
    })
    const gateway = createOptionalGeocodingGateway(
      {
        DOSVIT_PHOTON_URL: 'http://photon:2322',
        DOSVIT_PHOTON_MAX_CONCURRENT_REQUESTS: '1',
      },
      { fetch: async () => pending },
    )

    const first = gateway?.search(searchInput('municipality-a'))
    await expect(
      gateway?.search(searchInput('municipality-b')),
    ).resolves.toEqual({ status: 'unavailable', reason: 'busy' })
    release()
    await expect(first).resolves.toMatchObject({ status: 'ok' })
  })
})
