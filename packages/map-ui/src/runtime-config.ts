export type MapTileRuntimeConfig = {
  readonly urlTemplate: string
  readonly providerAttribution: string
}

type Environment = Readonly<Record<string, string | undefined>>

const defaultTileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

const validateTileUrlTemplate = (rawValue: string): string => {
  const value = rawValue.trim()
  for (const placeholder of ['{z}', '{x}', '{y}']) {
    if (!value.includes(placeholder)) {
      throw new Error(
        `NUXT_PUBLIC_DOSVIT_MAP_TILE_URL must include ${placeholder}.`,
      )
    }
  }

  const probe = value
    .replaceAll('{z}', '0')
    .replaceAll('{x}', '0')
    .replaceAll('{y}', '0')
    .replaceAll('{s}', 'a')
    .replaceAll('{r}', '')
  const parsed = new URL(probe)
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('NUXT_PUBLIC_DOSVIT_MAP_TILE_URL must use HTTP or HTTPS.')
  }
  if (parsed.username || parsed.password) {
    throw new Error(
      'NUXT_PUBLIC_DOSVIT_MAP_TILE_URL must not contain credentials.',
    )
  }
  if (parsed.search) {
    throw new Error(
      'NUXT_PUBLIC_DOSVIT_MAP_TILE_URL must not contain browser-visible query credentials.',
    )
  }
  if (parsed.hash) {
    throw new Error(
      'NUXT_PUBLIC_DOSVIT_MAP_TILE_URL must not contain a fragment.',
    )
  }
  return value
}

export const resolveMapTileRuntimeConfig = (
  environment: Environment,
): MapTileRuntimeConfig => {
  const providerAttribution =
    environment.NUXT_PUBLIC_DOSVIT_MAP_TILE_ATTRIBUTION?.trim() ?? ''
  if (providerAttribution.length > 200) {
    throw new Error(
      'NUXT_PUBLIC_DOSVIT_MAP_TILE_ATTRIBUTION must not exceed 200 characters.',
    )
  }

  return {
    urlTemplate: validateTileUrlTemplate(
      environment.NUXT_PUBLIC_DOSVIT_MAP_TILE_URL ?? defaultTileUrl,
    ),
    providerAttribution,
  }
}
