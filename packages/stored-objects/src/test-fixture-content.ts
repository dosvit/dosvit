import { createHash } from 'node:crypto'

import {
  type RepresentativeFixtureImageAsset,
  representativeFixtureImageAssets,
} from './representative-fixture-images'

export type DeterministicTestObjectIdentity = {
  readonly objectId: string
  readonly ownerFeature: string
  readonly originalName: string
  readonly mediaType: string
  readonly sizeBytes: number
}

const pdfHeader = new TextEncoder().encode(
  '%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n',
)

const stableIdentity = (identity: DeterministicTestObjectIdentity): string =>
  [
    identity.ownerFeature,
    identity.objectId,
    identity.originalName,
    identity.mediaType,
    String(identity.sizeBytes),
  ].join('\u0000')

const selectRepresentativeImage = (
  identity: DeterministicTestObjectIdentity,
): RepresentativeFixtureImageAsset | undefined => {
  if (identity.mediaType === 'image/png') {
    if (identity.ownerFeature === 'municipality-profile') {
      return representativeFixtureImageAssets.municipalityBrand
    }
    if (
      identity.ownerFeature === 'landing' &&
      identity.originalName.includes('partner')
    ) {
      return representativeFixtureImageAssets.partnerLogo
    }
    if (identity.ownerFeature === 'invest-projects') {
      return representativeFixtureImageAssets.investmentPng
    }
    return representativeFixtureImageAssets.landscapePng
  }

  if (identity.mediaType === 'image/jpeg') {
    if (
      identity.ownerFeature === 'municipality-profile' ||
      identity.ownerFeature === 'community-structure'
    ) {
      return representativeFixtureImageAssets.portraitJpeg
    }
    return representativeFixtureImageAssets.newsJpeg
  }

  if (identity.mediaType === 'image/webp') {
    if (identity.ownerFeature === 'news') {
      return representativeFixtureImageAssets.newsWebp
    }
    if (identity.ownerFeature === 'economic-profile') {
      return representativeFixtureImageAssets.investmentWebp
    }
    return representativeFixtureImageAssets.landscapeWebp
  }

  return undefined
}

export const deterministicTestObjectMinimumSize = (
  identity: Omit<DeterministicTestObjectIdentity, 'sizeBytes'>,
): number => {
  const template =
    selectRepresentativeImage({ ...identity, sizeBytes: 1 })?.body ??
    (identity.mediaType === 'application/pdf' ? pdfHeader : undefined)
  return template ? template.byteLength + 32 : 1
}

/**
 * Preserves a fixture's requested size when possible, but grows it enough to
 * contain the selected representative asset plus identity-specific bytes.
 */
export const normalizeDeterministicTestObjectIdentity = <
  const Identity extends DeterministicTestObjectIdentity,
>(
  identity: Identity,
): Omit<Identity, 'sizeBytes'> & { readonly sizeBytes: number } => {
  if (!Number.isSafeInteger(identity.sizeBytes) || identity.sizeBytes < 1) {
    throw new Error('Deterministic test object size must be a positive integer')
  }

  return {
    ...identity,
    sizeBytes: Math.max(
      identity.sizeBytes,
      deterministicTestObjectMinimumSize(identity),
    ),
  }
}

/**
 * Creates deterministic bytes for local test fixtures. Image bodies begin
 * with representative repository-owned DOSVIT artwork and remain decodable
 * after identity-specific trailing bytes are added.
 */
export const createDeterministicTestObjectBody = (
  identity: DeterministicTestObjectIdentity,
): Uint8Array => {
  if (!Number.isSafeInteger(identity.sizeBytes) || identity.sizeBytes < 1) {
    throw new Error('Deterministic test object size must be a positive integer')
  }

  const imageTemplate = selectRepresentativeImage(identity)?.body
  const template =
    imageTemplate ??
    (identity.mediaType === 'application/pdf' ? pdfHeader : undefined)
  const minimumSize = deterministicTestObjectMinimumSize(identity)
  if (identity.sizeBytes < minimumSize) {
    throw new Error(
      `Deterministic ${identity.mediaType} fixture must be at least ${minimumSize} bytes`,
    )
  }

  const seed = createHash('sha256').update(stableIdentity(identity)).digest()
  const body = new Uint8Array(identity.sizeBytes)
  for (let index = 0; index < body.length; index += 1) {
    body[index] = seed[index % seed.length] as number
  }
  if (template) {
    body.set(template)
  }
  return body
}

export const deterministicTestObjectSha256 = (
  identity: DeterministicTestObjectIdentity,
): string =>
  createHash('sha256')
    .update(createDeterministicTestObjectBody(identity))
    .digest('hex')
