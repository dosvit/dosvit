import { readFileSync } from 'node:fs'

export type RepresentativeFixtureImageAsset = {
  readonly body: Uint8Array
  readonly height: number
  readonly mediaType: 'image/jpeg' | 'image/png' | 'image/webp'
  readonly sourcePath: string
  readonly width: number
}

const assetDirectory = '../assets/fictional-municipality/'

/*
 * The bitmap is read on first use, not on import.
 *
 * Feature servers re-export their test fixtures, so this module is in the
 * import graph of anything that serves a feature — including the API. Reading
 * eight images off disk while the module is being evaluated made that graph
 * depend on the repository's own directory layout at startup, which is a
 * dependency an API bundled for a serverless host cannot satisfy and never
 * needed: it holds the fixtures without ever asking one for its bytes.
 */
const readAsset = (
  filename: string,
  metadata: Omit<RepresentativeFixtureImageAsset, 'body' | 'sourcePath'>,
): RepresentativeFixtureImageAsset => {
  let body: Uint8Array | undefined

  return {
    ...metadata,
    get body(): Uint8Array {
      body ??= readFileSync(
        new URL(`${assetDirectory}${filename}`, import.meta.url),
      )
      return body
    },
    sourcePath: `packages/stored-objects/assets/fictional-municipality/${filename}`,
  }
}

/**
 * Deterministic, repository-owned imagery for the fictional municipality
 * fleet. The civic scenes and portrait were generated specifically for test
 * data and contain no real municipality, person, document, partner, or
 * location. Keeping the final bitmaps beside this module makes storage seeds
 * repeatable and reviewable without copying personal legacy demo media.
 */
export const representativeFixtureImageAssets = {
  municipalityBrand: readAsset('brand.png', {
    height: 512,
    mediaType: 'image/png',
    width: 512,
  }),
  partnerLogo: readAsset('partner.png', {
    height: 150,
    mediaType: 'image/png',
    width: 300,
  }),
  landscapePng: readAsset('hero.png', {
    height: 540,
    mediaType: 'image/png',
    width: 960,
  }),
  investmentPng: readAsset('investment.png', {
    height: 426,
    mediaType: 'image/png',
    width: 640,
  }),
  newsJpeg: readAsset('news.jpg', {
    height: 426,
    mediaType: 'image/jpeg',
    width: 640,
  }),
  portraitJpeg: readAsset('head.jpg', {
    height: 600,
    mediaType: 'image/jpeg',
    width: 480,
  }),
  landscapeWebp: readAsset('hero.webp', {
    height: 541,
    mediaType: 'image/webp',
    width: 960,
  }),
  newsWebp: readAsset('news.webp', {
    height: 427,
    mediaType: 'image/webp',
    width: 640,
  }),
  investmentWebp: readAsset('investment.webp', {
    height: 427,
    mediaType: 'image/webp',
    width: 640,
  }),
} as const satisfies Readonly<Record<string, RepresentativeFixtureImageAsset>>
