import { describe, expect, it } from 'vitest'

import { resolveMapTileRuntimeConfig } from './map-runtime-config'

describe('map tile runtime configuration', () => {
  it('uses the credential-free OpenStreetMap development default', () => {
    expect(resolveMapTileRuntimeConfig({})).toEqual({
      urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      providerAttribution: '',
    })
  })

  it('accepts a self-hosted tile template and plain-text attribution', () => {
    expect(
      resolveMapTileRuntimeConfig({
        NUXT_PUBLIC_DOSVIT_MAP_TILE_URL:
          ' http://tiles.dosvit.local/{z}/{x}/{y}.png ',
        NUXT_PUBLIC_DOSVIT_MAP_TILE_ATTRIBUTION: ' Мапа громади ',
      }),
    ).toEqual({
      urlTemplate: 'http://tiles.dosvit.local/{z}/{x}/{y}.png',
      providerAttribution: 'Мапа громади',
    })
  })

  it.each([
    'javascript:alert(1)',
    'https://user:secret@tiles.example.test/{z}/{x}/{y}.png',
    'https://tiles.example.test/{z}/{x}/{y}.png?token=secret',
    'https://tiles.example.test/{z}/{x}/{y}.png#fragment',
    'https://tiles.example.test/{z}/{x}.png',
  ])('rejects unsafe or incomplete public templates: %s', (urlTemplate) => {
    expect(() =>
      resolveMapTileRuntimeConfig({
        NUXT_PUBLIC_DOSVIT_MAP_TILE_URL: urlTemplate,
      }),
    ).toThrow()
  })
})
