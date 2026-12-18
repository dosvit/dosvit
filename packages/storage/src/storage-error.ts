export type StorageErrorCode =
  | 'CONFIGURATION_INVALID'
  | 'DOWNLOAD_EXPIRY_INVALID'
  | 'IMAGE_VARIANT_INVALID'
  | 'MEDIA_TYPE_INVALID'
  | 'OBJECT_ALREADY_EXISTS'
  | 'OBJECT_TOO_LARGE'
  | 'OBJECT_KEY_INVALID'
  | 'OBJECT_STORE_REQUEST_FAILED'

export class StorageError extends Error {
  readonly code: StorageErrorCode

  constructor(code: StorageErrorCode, message: string) {
    super(message)
    this.name = 'StorageError'
    this.code = code
  }
}
