import { assertMunicipalityOriginalObjectKey } from '@dosvit/storage/object-key'

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u
const ownerFeaturePattern = /^[a-z][a-z0-9-]{0,62}$/u
const mediaTypePattern = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/iu
const sha256Pattern = /^[0-9a-f]{64}$/u

export type StoredObjectContentMetadata = {
  readonly originalName: string
  readonly mediaType: string
  readonly sizeBytes: number
  readonly sha256: string
}

export type StoredObjectRegistration = StoredObjectContentMetadata & {
  readonly id: string
  readonly municipalityId: string
  readonly ownerFeature: string
  readonly objectKey: string
  readonly createdAt: Date
}

type StoredObjectIdentity = StoredObjectRegistration & {
  readonly state: 'pending' | 'ready' | 'retired' | 'deleted'
  readonly readyAt: Date | null
  readonly retiredAt: Date | null
  readonly deletedAt: Date | null
}

export type PendingStoredObject = StoredObjectIdentity & {
  readonly state: 'pending'
  readonly readyAt: null
  readonly retiredAt: null
  readonly deletedAt: null
}

export type ReadyStoredObject = StoredObjectIdentity & {
  readonly state: 'ready'
  readonly readyAt: Date
  readonly retiredAt: null
  readonly deletedAt: null
}

export type RetiredStoredObject = StoredObjectIdentity & {
  readonly state: 'retired'
  readonly readyAt: Date
  readonly retiredAt: Date
  readonly deletedAt: null
}

export type DeletedStoredObject = StoredObjectIdentity & {
  readonly state: 'deleted'
  readonly readyAt: Date
  readonly retiredAt: Date
  readonly deletedAt: Date
}

export type StoredObject =
  | PendingStoredObject
  | ReadyStoredObject
  | RetiredStoredObject
  | DeletedStoredObject

export type StoredObjectLifecycleErrorCode =
  | 'INVALID_METADATA'
  | 'INVALID_STATE'
  | 'INVALID_TIMESTAMP'

export class StoredObjectLifecycleError extends Error {
  constructor(
    readonly code: StoredObjectLifecycleErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'StoredObjectLifecycleError'
  }
}

const invalidMetadata = (message: string): never => {
  throw new StoredObjectLifecycleError('INVALID_METADATA', message)
}

const assertDate = (value: Date, field: string): void => {
  if (Number.isNaN(value.getTime())) {
    invalidMetadata(`${field} must be a valid timestamp.`)
  }
}

const assertContentMetadata = (metadata: StoredObjectContentMetadata): void => {
  const originalNameLength = metadata.originalName.length
  if (metadata.originalName.trim().length === 0 || originalNameLength > 1_024) {
    invalidMetadata('Original name must contain between 1 and 1024 characters.')
  }
  if (
    metadata.mediaType.length > 255 ||
    !mediaTypePattern.test(metadata.mediaType)
  ) {
    invalidMetadata('Media type must be a valid base MIME type.')
  }
  if (!Number.isSafeInteger(metadata.sizeBytes) || metadata.sizeBytes < 0) {
    invalidMetadata('Object size must be a nonnegative safe integer.')
  }
  if (!sha256Pattern.test(metadata.sha256)) {
    invalidMetadata('SHA-256 must contain 64 lowercase hexadecimal digits.')
  }
}

const assertRegistration = (registration: StoredObjectRegistration): void => {
  if (!uuidPattern.test(registration.id)) {
    invalidMetadata('Stored object ID must be a lowercase UUID.')
  }
  if (!ownerFeaturePattern.test(registration.ownerFeature)) {
    invalidMetadata(
      'Owner feature must use lowercase letters, digits, and hyphens.',
    )
  }

  try {
    assertMunicipalityOriginalObjectKey(
      registration.municipalityId,
      registration.objectKey,
    )
  } catch {
    invalidMetadata(
      'Object key must be a valid original key for the municipality.',
    )
  }

  const ownedObjectPrefix = [
    'originals',
    registration.municipalityId,
    registration.ownerFeature,
    `${registration.id}.`,
  ].join('/')
  if (!registration.objectKey.startsWith(ownedObjectPrefix)) {
    invalidMetadata(
      'Object key must encode the same feature and stored object ID.',
    )
  }

  assertContentMetadata(registration)
  assertDate(registration.createdAt, 'Created timestamp')
}

const assertTransitionTime = (occurredAt: Date, previousAt: Date): Date => {
  if (Number.isNaN(occurredAt.getTime()) || occurredAt < previousAt) {
    throw new StoredObjectLifecycleError(
      'INVALID_TIMESTAMP',
      'Lifecycle timestamps must be valid and monotonic.',
    )
  }
  return new Date(occurredAt)
}

function requireState<State extends StoredObject['state']>(
  object: StoredObject,
  expected: State,
): asserts object is Extract<StoredObject, { readonly state: State }> {
  if (object.state !== expected) {
    throw new StoredObjectLifecycleError(
      'INVALID_STATE',
      `Stored object must be ${expected}, not ${object.state}.`,
    )
  }
}

export const createPendingStoredObject = (
  registration: StoredObjectRegistration,
): PendingStoredObject => {
  assertRegistration(registration)
  return {
    ...registration,
    createdAt: new Date(registration.createdAt),
    state: 'pending',
    readyAt: null,
    retiredAt: null,
    deletedAt: null,
  }
}

export const revisePendingStoredObjectMetadata = (
  object: StoredObject,
  metadata: StoredObjectContentMetadata,
): PendingStoredObject => {
  requireState(object, 'pending')
  assertContentMetadata(metadata)
  return {
    ...object,
    ...metadata,
    state: 'pending',
    readyAt: null,
    retiredAt: null,
    deletedAt: null,
  }
}

export const markStoredObjectReady = (
  object: StoredObject,
  occurredAt: Date,
): ReadyStoredObject => {
  requireState(object, 'pending')
  return {
    ...object,
    state: 'ready',
    readyAt: assertTransitionTime(occurredAt, object.createdAt),
    retiredAt: null,
    deletedAt: null,
  }
}

export const retireStoredObject = (
  object: StoredObject,
  occurredAt: Date,
): RetiredStoredObject => {
  requireState(object, 'ready')
  return {
    ...object,
    state: 'retired',
    readyAt: object.readyAt,
    retiredAt: assertTransitionTime(occurredAt, object.readyAt),
    deletedAt: null,
  }
}

export const markStoredObjectDeleted = (
  object: StoredObject,
  occurredAt: Date,
): DeletedStoredObject => {
  requireState(object, 'retired')
  return {
    ...object,
    state: 'deleted',
    readyAt: object.readyAt,
    retiredAt: object.retiredAt,
    deletedAt: assertTransitionTime(occurredAt, object.retiredAt),
  }
}
