import { StorageError } from './storage-error'

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const featureKeyPattern = /^[a-z][a-z0-9-]{0,62}$/u
const extensionPattern = /^[a-z0-9]{1,10}$/u

export type OriginalObjectIdentity = {
  readonly extension: string
  readonly featureKey: string
  readonly municipalityId: string
  readonly objectId: string
}

function assertUuid(value: string, field: string): void {
  if (!uuidPattern.test(value)) {
    throw new StorageError(
      'OBJECT_KEY_INVALID',
      `${field} must be a lowercase UUID.`,
    )
  }
}

function assertFeatureKey(value: string): void {
  if (!featureKeyPattern.test(value)) {
    throw new StorageError(
      'OBJECT_KEY_INVALID',
      'Feature key must use lowercase letters, digits, and hyphens.',
    )
  }
}

function normalizeExtension(value: string): string {
  const extension = value.replace(/^\./u, '').toLowerCase()
  if (!extensionPattern.test(extension)) {
    throw new StorageError(
      'OBJECT_KEY_INVALID',
      'File extension must contain one to ten lowercase letters or digits.',
    )
  }

  return extension
}

export function createOriginalObjectKey(
  identity: OriginalObjectIdentity,
): string {
  assertUuid(identity.municipalityId, 'Municipality ID')
  assertUuid(identity.objectId, 'Object ID')
  assertFeatureKey(identity.featureKey)

  return [
    'originals',
    identity.municipalityId,
    identity.featureKey,
    `${identity.objectId}.${normalizeExtension(identity.extension)}`,
  ].join('/')
}

export function assertMunicipalityOriginalObjectKey(
  municipalityId: string,
  key: string,
): void {
  assertUuid(municipalityId, 'Municipality ID')

  const segments = key.split('/')
  if (
    segments.length !== 4 ||
    segments[0] !== 'originals' ||
    segments[1] !== municipalityId
  ) {
    throw new StorageError(
      'OBJECT_KEY_INVALID',
      'Object key is not an original owned by this municipality.',
    )
  }

  const featureKey = segments[2]
  const filename = segments[3]
  if (!featureKey || !filename) {
    throw new StorageError('OBJECT_KEY_INVALID', 'Object key is incomplete.')
  }

  assertFeatureKey(featureKey)

  const dotIndex = filename.lastIndexOf('.')
  if (dotIndex <= 0) {
    throw new StorageError(
      'OBJECT_KEY_INVALID',
      'Object filename must contain an ID and extension.',
    )
  }

  assertUuid(filename.slice(0, dotIndex), 'Object ID')
  normalizeExtension(filename.slice(dotIndex + 1))
}

export function toImagorSourcePath(
  municipalityId: string,
  key: string,
): string {
  assertMunicipalityOriginalObjectKey(municipalityId, key)
  return key.slice('originals/'.length)
}
