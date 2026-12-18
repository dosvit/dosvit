import { describe, expect, it } from 'vitest'

import { createPhotonClient } from './index'

const featureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [30.5234, 50.4501],
      },
      properties: {
        name: 'Хрещатик, 1',
        street: 'Хрещатик',
        housenumber: '1',
        postcode: '01001',
        city: 'Київ',
        state: 'Київ',
        country: 'Україна',
        countrycode: 'ua',
        osm_type: 'W',
        osm_id: 123,
      },
    },
  ],
}

describe('Photon client', () => {
  it('sends a bounded Ukrainian search with municipality bias', async () => {
    let requestedUrl: URL | undefined
    let requestedHeaders: Headers | undefined
    const client = createPhotonClient({
      baseUrl: 'http://photon:2322/',
      fetch: async (input, init) => {
        requestedUrl = new URL(String(input))
        requestedHeaders = new Headers(init?.headers)
        return Response.json(featureCollection)
      },
    })

    const result = await client.search({
      query: '  Хрещатик 1 ',
      limit: 5,
      bias: {
        latitude: 50.45,
        longitude: 30.52,
        zoom: 13,
        prominenceScale: 0.15,
        boundingBox: {
          minimumLongitude: 30.2,
          minimumLatitude: 50.2,
          maximumLongitude: 30.8,
          maximumLatitude: 50.7,
        },
      },
    })

    expect(requestedUrl?.pathname).toBe('/api')
    expect(Object.fromEntries(requestedUrl?.searchParams ?? [])).toMatchObject({
      q: 'Хрещатик 1',
      limit: '5',
      lang: 'uk',
      countrycode: 'UA',
      lat: '50.45',
      lon: '30.52',
      zoom: '13',
      location_bias_scale: '0.15',
      bbox: '30.2,50.2,30.8,50.7',
    })
    expect(requestedHeaders?.get('accept-language')).toBe('uk')
    expect(result).toEqual({
      status: 'ok',
      value: [
        {
          provider: 'photon',
          providerReference: 'osm:W:123',
          label: 'Хрещатик, 1, 01001, Київ, Україна',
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
        },
      ],
    })
  })

  it('supports reverse lookup and keeps an empty match non-authoritative', async () => {
    let requestedUrl: URL | undefined
    const client = createPhotonClient({
      baseUrl: 'http://photon:2322/geocoder',
      fetch: async (input) => {
        requestedUrl = new URL(String(input))
        return Response.json({ type: 'FeatureCollection', features: [] })
      },
    })

    await expect(
      client.reverse({
        latitude: 49.84,
        longitude: 24.03,
        radiusKilometers: 3,
      }),
    ).resolves.toEqual({ status: 'ok', value: null })
    expect(requestedUrl?.pathname).toBe('/geocoder/reverse')
    expect(Object.fromEntries(requestedUrl?.searchParams ?? [])).toMatchObject({
      lat: '49.84',
      lon: '24.03',
      radius: '3',
      limit: '1',
      lang: 'uk',
    })
  })

  it.each([
    {
      name: 'upstream status',
      fetch: async () => new Response('unavailable', { status: 503 }),
      reason: 'upstream',
    },
    {
      name: 'invalid JSON',
      fetch: async () =>
        new Response('{', {
          headers: { 'content-type': 'application/json' },
        }),
      reason: 'invalid-response',
    },
    {
      name: 'invalid GeoJSON',
      fetch: async () => Response.json({ features: [{ type: 'Feature' }] }),
      reason: 'invalid-response',
    },
    {
      name: 'network failure',
      fetch: async () => {
        throw new Error('connection refused')
      },
      reason: 'network',
    },
  ])(
    'returns a manual-entry-safe result for $name',
    async ({ fetch, reason }) => {
      const client = createPhotonClient({
        baseUrl: 'http://photon:2322',
        fetch,
      })

      await expect(client.search({ query: 'Київ' })).resolves.toEqual({
        status: 'unavailable',
        reason,
      })
    },
  )

  it('bounds concurrency instead of building an unbounded request queue', async () => {
    let releaseFirst!: () => void
    const firstResponse = new Promise<Response>((resolve) => {
      releaseFirst = () => resolve(Response.json(featureCollection))
    })
    const client = createPhotonClient({
      baseUrl: 'http://photon:2322',
      maxConcurrentRequests: 1,
      fetch: async () => firstResponse,
    })

    const first = client.search({ query: 'Київ' })
    await expect(client.search({ query: 'Львів' })).resolves.toEqual({
      status: 'unavailable',
      reason: 'busy',
    })
    releaseFirst()
    await expect(first).resolves.toMatchObject({ status: 'ok' })
  })

  it('turns an elapsed timeout into an explicit unavailable result', async () => {
    const client = createPhotonClient({
      baseUrl: 'http://photon:2322',
      timeoutMs: 100,
      fetch: async (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          })
        }),
    })

    await expect(client.search({ query: 'Одеса' })).resolves.toEqual({
      status: 'unavailable',
      reason: 'timeout',
    })
  })

  it('reads status without depending on undocumented extra fields', async () => {
    const client = createPhotonClient({
      baseUrl: 'http://photon:2322',
      fetch: async () =>
        Response.json({
          status: 'OK',
          last_updated: '2026-07-30T00:00:00Z',
          extra: true,
        }),
    })

    await expect(client.health()).resolves.toEqual({
      status: 'ok',
      value: { dataUpdatedAt: '2026-07-30T00:00:00Z' },
    })
  })

  it('rejects invalid caller input before making a request', async () => {
    let calls = 0
    const client = createPhotonClient({
      baseUrl: 'http://photon:2322',
      fetch: async () => {
        calls += 1
        return Response.json(featureCollection)
      },
    })

    await expect(client.search({ query: 'x' })).rejects.toThrow(/2 to 200/)
    await expect(
      client.search({
        query: 'Київ',
        bias: {
          latitude: 50,
          longitude: 30,
          boundingBox: {
            minimumLongitude: 31,
            minimumLatitude: 50,
            maximumLongitude: 30,
            maximumLatitude: 51,
          },
        },
      }),
    ).rejects.toThrow(/minimums/)
    expect(calls).toBe(0)
  })
})
