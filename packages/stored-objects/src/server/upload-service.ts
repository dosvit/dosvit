import { createHash, randomUUID } from 'node:crypto'
import { DEFAULT_MAX_UPLOAD_BYTES } from '@dosvit/storage/config'
import { createOriginalObjectKey } from '@dosvit/storage/object-key'
import type { ObjectStorage } from '@dosvit/storage/object-storage'
import { StorageError } from '@dosvit/storage/storage-error'

import { createPendingStoredObject, type ReadyStoredObject } from '../lifecycle'
import type { StoredObjectRepository } from './repository'

const mediaTypeExtensions = {
  'application/msword': 'doc',
  'application/pdf': 'pdf',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.oasis.opendocument.spreadsheet': 'ods',
  'application/vnd.oasis.opendocument.text': 'odt',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    'docx',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'text/csv': 'csv',
  'text/plain': 'txt',
  'video/mp4': 'mp4',
} as const

export const storedObjectUploadMediaTypes = Object.freeze(
  Object.keys(mediaTypeExtensions),
)

export type StoredObjectUploadErrorCode =
  | 'FILE_INVALID'
  | 'FILE_TOO_LARGE'
  | 'MEDIA_TYPE_UNSUPPORTED'
  | 'METADATA_CONFLICT'
  | 'OBJECT_STORE_FAILED'

export class StoredObjectUploadError extends Error {
  constructor(
    readonly code: StoredObjectUploadErrorCode,
    message: string,
    override readonly cause?: unknown,
  ) {
    super(message, cause === undefined ? undefined : { cause })
    this.name = 'StoredObjectUploadError'
  }
}

export type StoredObjectUploadServiceOptions = {
  readonly idGenerator?: () => string
  readonly maxUploadBytes?: number
  readonly municipalityId: string
  readonly ownerFeature: string
  readonly repository: StoredObjectRepository
  readonly storage: Pick<ObjectStorage, 'delete' | 'exists' | 'putOriginal'>
}

export type StoredObjectUploadService = {
  readonly upload: (file: File, occurredAt: Date) => Promise<ReadyStoredObject>
}

const containsControlCharacter = (value: string): boolean => {
  for (const character of value) {
    const codePoint = character.codePointAt(0)
    if (codePoint !== undefined && (codePoint <= 31 || codePoint === 127)) {
      return true
    }
  }
  return false
}

const normalizeOriginalName = (value: string): string => {
  const normalized = value.normalize('NFC').split(/[\\/]/u).at(-1)?.trim() ?? ''
  if (
    normalized.length === 0 ||
    normalized.length > 1_024 ||
    containsControlCharacter(normalized)
  ) {
    throw new StoredObjectUploadError(
      'FILE_INVALID',
      'File name must be a nonempty safe name of at most 1024 characters.',
    )
  }
  return normalized
}

const mediaTypeExtension = (value: string): string => {
  const mediaType = value.split(';', 1)[0]?.trim().toLowerCase() ?? ''
  const extension =
    mediaTypeExtensions[mediaType as keyof typeof mediaTypeExtensions]
  if (!extension) {
    throw new StoredObjectUploadError(
      'MEDIA_TYPE_UNSUPPORTED',
      'This file type is not supported.',
    )
  }
  return extension
}

const assertKnownFileSignature = (
  mediaType: string,
  bytes: Uint8Array,
): void => {
  if (mediaType !== 'application/pdf') return

  const pdfHeader = [0x25, 0x50, 0x44, 0x46, 0x2d] as const
  if (pdfHeader.some((expected, index) => bytes[index] !== expected)) {
    throw new StoredObjectUploadError(
      'FILE_INVALID',
      'PDF content does not have a valid PDF signature.',
    )
  }
}

const discardFailedUpload = async (
  options: StoredObjectUploadServiceOptions,
  objectKey: string,
  objectId: string,
): Promise<void> => {
  try {
    if (await options.storage.exists(options.municipalityId, objectKey)) {
      await options.storage.delete(options.municipalityId, objectKey)
    }
  } catch {
    // A pending row preserves enough metadata for later orphan reconciliation.
    return
  }

  await options.repository.discardPending(objectId)
}

export const createStoredObjectUploadService = (
  options: StoredObjectUploadServiceOptions,
): StoredObjectUploadService => {
  const maxUploadBytes = options.maxUploadBytes ?? DEFAULT_MAX_UPLOAD_BYTES
  if (!Number.isSafeInteger(maxUploadBytes) || maxUploadBytes < 1) {
    throw new Error('Stored object upload limit must be a positive integer.')
  }

  return {
    upload: async (file, occurredAt) => {
      const originalName = normalizeOriginalName(file.name)
      const extension = mediaTypeExtension(file.type)
      const mediaType = file.type.split(';', 1)[0]?.trim().toLowerCase() ?? ''
      if (file.size < 1) {
        throw new StoredObjectUploadError(
          'FILE_INVALID',
          'File must not be empty.',
        )
      }
      if (file.size > maxUploadBytes) {
        throw new StoredObjectUploadError(
          'FILE_TOO_LARGE',
          `File exceeds the ${maxUploadBytes}-byte upload limit.`,
        )
      }

      const bytes = await file.arrayBuffer()
      if (bytes.byteLength !== file.size) {
        throw new StoredObjectUploadError(
          'FILE_INVALID',
          'File size changed while the upload was being read.',
        )
      }
      assertKnownFileSignature(mediaType, new Uint8Array(bytes))

      const objectId = (options.idGenerator ?? randomUUID)()
      const objectKey = createOriginalObjectKey({
        municipalityId: options.municipalityId,
        featureKey: options.ownerFeature,
        objectId,
        extension,
      })
      const pending = createPendingStoredObject({
        id: objectId,
        municipalityId: options.municipalityId,
        ownerFeature: options.ownerFeature,
        objectKey,
        originalName,
        mediaType,
        sizeBytes: bytes.byteLength,
        sha256: createHash('sha256')
          .update(new Uint8Array(bytes))
          .digest('hex'),
        createdAt: occurredAt,
      })

      try {
        await options.repository.createPending(pending)
      } catch (error) {
        throw new StoredObjectUploadError(
          'METADATA_CONFLICT',
          'Stored object metadata could not be reserved.',
          error,
        )
      }

      try {
        const stat = await options.storage.putOriginal(
          options.municipalityId,
          objectKey,
          new Blob([bytes], { type: mediaType }),
          mediaType,
        )
        if (
          stat.size !== pending.sizeBytes ||
          stat.mediaType.toLowerCase() !== pending.mediaType
        ) {
          throw new StorageError(
            'OBJECT_STORE_REQUEST_FAILED',
            'Stored object metadata does not match the uploaded file.',
          )
        }
      } catch (error) {
        if (
          error instanceof StorageError &&
          error.code === 'OBJECT_ALREADY_EXISTS'
        ) {
          await options.repository.discardPending(objectId)
        } else {
          await discardFailedUpload(options, objectKey, objectId)
        }
        throw new StoredObjectUploadError(
          'OBJECT_STORE_FAILED',
          'The private original could not be stored.',
          error,
        )
      }

      const ready = await options.repository.markReady(objectId, occurredAt)
      if (!ready) {
        const current = await options.repository.find(objectId)
        if (current?.state === 'ready') {
          return current
        }
        throw new StoredObjectUploadError(
          'METADATA_CONFLICT',
          'The uploaded object could not be finalized.',
        )
      }
      return ready
    },
  }
}
