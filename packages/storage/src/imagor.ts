import { createHmac } from 'node:crypto'

import type { ImagorConfig } from './config'
import { toImagorSourcePath } from './object-key'
import { StorageError } from './storage-error'

const maximumDimension = 4_096

export type ImageFormat = 'avif' | 'jpeg' | 'png' | 'webp'

export type ImageVariant = {
  readonly format?: ImageFormat
  readonly height: number
  readonly mode?: 'crop' | 'fit-in'
  readonly quality?: number
  readonly smart?: boolean
  readonly width: number
}

function assertDimension(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 0 || value > maximumDimension) {
    throw new StorageError(
      'IMAGE_VARIANT_INVALID',
      `${name} must be an integer between zero and ${maximumDimension}.`,
    )
  }
}

function buildVariantPath(
  municipalityId: string,
  key: string,
  variant: ImageVariant,
): string {
  assertDimension(variant.width, 'Image width')
  assertDimension(variant.height, 'Image height')
  if (variant.width === 0 && variant.height === 0) {
    throw new StorageError(
      'IMAGE_VARIANT_INVALID',
      'At least one image dimension must be greater than zero.',
    )
  }

  if (
    variant.quality !== undefined &&
    (!Number.isInteger(variant.quality) ||
      variant.quality < 1 ||
      variant.quality > 100)
  ) {
    throw new StorageError(
      'IMAGE_VARIANT_INVALID',
      'Image quality must be an integer between one and one hundred.',
    )
  }

  const segments = [
    ...(variant.mode === 'fit-in' ? ['fit-in'] : []),
    `${variant.width}x${variant.height}`,
    ...(variant.smart ? ['smart'] : []),
  ]
  const filters = [
    ...(variant.format ? [`format(${variant.format})`] : []),
    ...(variant.quality ? [`quality(${variant.quality})`] : []),
  ]

  if (filters.length > 0) {
    segments.push(`filters:${filters.join(':')}`)
  }

  segments.push(toImagorSourcePath(municipalityId, key))
  return segments.join('/')
}

/** @internal Exported to keep the Imagor compatibility vector testable. */
export function signImagorPath(path: string, secret: string): string {
  return createHmac('sha256', secret)
    .update(path)
    .digest('base64')
    .slice(0, 40)
    .replace(/\+/gu, '-')
    .replace(/\//gu, '_')
}

export function createImagorUrl(
  config: ImagorConfig,
  municipalityId: string,
  key: string,
  variant: ImageVariant,
): string {
  const path = buildVariantPath(municipalityId, key, variant)
  const authorization =
    config.mode === 'signed' ? signImagorPath(path, config.secret) : 'unsafe'

  return `${config.baseUrl}/${authorization}/${path}`
}
