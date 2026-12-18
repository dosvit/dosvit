import { describe, expect, it } from 'vitest'

import { resolveMapTileRuntimeConfig } from './runtime-config'

describe('map tile runtime config', () => {
  it('uses the public OpenStreetMap tile endpoint by default', () => {
    expect(resolveMapTileRuntimeConfig({})).toEqual({
      urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      providerAttribution: '',
    })
  })

  it('accepts a credential-free custom tile endpoint', () => {
    expect(
      resolveMapTileRuntimeConfig({
        NUXT_PUBLIC_DOSVIT_MAP_TILE_URL:
          'https://maps.example.test/{z}/{x}/{y}.png',
        NUXT_PUBLIC_DOSVIT_MAP_TILE_ATTRIBUTION: 'Municipal map service',
      }),
    ).toEqual({
      urlTemplate: 'https://maps.example.test/{z}/{x}/{y}.png',
      providerAttribution: 'Municipal map service',
    })
  })

  it('rejects malformed or credential-bearing tile endpoints', () => {
    expect(() =>
      resolveMapTileRuntimeConfig({
        NUXT_PUBLIC_DOSVIT_MAP_TILE_URL: 'https://maps.example.test/static.png',
      }),
    ).toThrow('must include {z}')
    expect(() =>
      resolveMapTileRuntimeConfig({
        NUXT_PUBLIC_DOSVIT_MAP_TILE_URL:
          'https://maps.example.test/{z}/{x}/{y}.png?token=secret',
      }),
    ).toThrow('must not contain browser-visible query credentials')
  })
})
