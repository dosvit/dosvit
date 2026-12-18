import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { representativeFixtureImageAssets } from './representative-fixture-images'
import { deterministicTestObjectMinimumSize } from './test-fixture-content'

const workspaceRoot = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../..',
)

const readJpegDimensions = (body: Uint8Array) => {
  for (let offset = 2; offset + 8 < body.byteLength; ) {
    if (body[offset] !== 0xff) break
    const marker = body[offset + 1]
    const segmentLength =
      ((body[offset + 2] ?? 0) << 8) | (body[offset + 3] ?? 0)
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return {
        height: ((body[offset + 5] ?? 0) << 8) | (body[offset + 6] ?? 0),
        width: ((body[offset + 7] ?? 0) << 8) | (body[offset + 8] ?? 0),
      }
    }
    offset += segmentLength + 2
  }
  throw new Error('Representative JPEG has no supported start-of-frame marker')
}

const readDimensions = (mediaType: string, body: Uint8Array) => {
  const view = new DataView(body.buffer, body.byteOffset, body.byteLength)
  if (mediaType === 'image/png') {
    return { height: view.getUint32(20), width: view.getUint32(16) }
  }
  if (mediaType === 'image/jpeg') return readJpegDimensions(body)
  if (mediaType === 'image/webp') {
    expect(Buffer.from(body.subarray(12, 16)).toString('ascii')).toBe('VP8 ')
    return {
      height: view.getUint16(28, true) & 0x3fff,
      width: view.getUint16(26, true) & 0x3fff,
    }
  }
  throw new Error(`Unsupported fixture image type ${mediaType}`)
}

describe('representative fixture image assets', () => {
  it('contains distinct, non-placeholder bitmaps with auditable fictional-fixture provenance', () => {
    const checksums = new Set<string>()

    for (const asset of Object.values(representativeFixtureImageAssets)) {
      expect(asset.sourcePath).toMatch(
        /^packages\/stored-objects\/assets\/fictional-municipality\//u,
      )
      expect(existsSync(resolve(workspaceRoot, asset.sourcePath))).toBe(true)
      expect(asset.width).toBeGreaterThan(1)
      expect(asset.height).toBeGreaterThan(1)
      expect(readDimensions(asset.mediaType, asset.body)).toEqual({
        height: asset.height,
        width: asset.width,
      })
      checksums.add(createHash('sha256').update(asset.body).digest('hex'))
    }

    expect(checksums.size).toBe(
      Object.keys(representativeFixtureImageAssets).length,
    )
  })

  it('selects branding, content, and feature-specific media before padding', () => {
    const minimum = (
      ownerFeature: string,
      originalName: string,
      mediaType: string,
    ) =>
      deterministicTestObjectMinimumSize({
        objectId: '40000000-0000-4000-8000-000000000001',
        ownerFeature,
        originalName,
        mediaType,
      })

    expect(
      minimum('municipality-profile', 'fictional-brand.png', 'image/png'),
    ).toBe(representativeFixtureImageAssets.municipalityBrand.body.length + 32)
    expect(minimum('landing', 'fictional-partner.png', 'image/png')).toBe(
      representativeFixtureImageAssets.partnerLogo.body.length + 32,
    )
    expect(minimum('invest-projects', 'fictional-cover.png', 'image/png')).toBe(
      representativeFixtureImageAssets.investmentPng.body.length + 32,
    )
    expect(minimum('news', 'fictional-cover.webp', 'image/webp')).toBe(
      representativeFixtureImageAssets.newsWebp.body.length + 32,
    )
    expect(
      minimum('community-structure', 'fictional-head.jpg', 'image/jpeg'),
    ).toBe(representativeFixtureImageAssets.portraitJpeg.body.length + 32)
  })
})
