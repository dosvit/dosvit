import type { ObjectStorageConfig } from './config'
import { createDownloadContentDisposition } from './download-filename'
import { assertMunicipalityOriginalObjectKey } from './object-key'
import {
  type ObjectStorageObserver,
  runObjectStorageOperation,
} from './object-storage-observer'
import { S3Client } from './s3-client'
import { StorageError } from './storage-error'

export type ObjectBody = ArrayBuffer | Blob

export type StoredObjectStat = {
  readonly etag: string
  readonly lastModified: Date
  readonly mediaType: string
  readonly size: number
}

export type ObjectStorageOptions = {
  readonly observer?: ObjectStorageObserver
}

function bodySize(body: ObjectBody): number {
  if (body instanceof Blob) {
    return body.size
  }

  return body.byteLength
}

function assertMediaType(mediaType: string): void {
  if (!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/iu.test(mediaType)) {
    throw new StorageError(
      'MEDIA_TYPE_INVALID',
      'Object media type must be a valid base MIME type.',
    )
  }
}

export class ObjectStorage {
  readonly #client: S3Client
  /**
   * Signs the URLs handed to browsers. Identical to `#client` unless the
   * store answers to a different name outside the deployment.
   */
  readonly #downloadClient: S3Client
  readonly #maxUploadBytes: number
  readonly #observer: ObjectStorageObserver | undefined

  constructor(config: ObjectStorageConfig, options: ObjectStorageOptions = {}) {
    const credentials = {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      region: config.region,
      bucket: config.bucket,
    }
    this.#client = new S3Client({ ...credentials, endpoint: config.endpoint })
    this.#downloadClient =
      config.publicEndpoint === config.endpoint
        ? this.#client
        : new S3Client({ ...credentials, endpoint: config.publicEndpoint })
    this.#maxUploadBytes = config.maxUploadBytes
    this.#observer = options.observer
  }

  async putOriginal(
    municipalityId: string,
    key: string,
    body: ObjectBody,
    mediaType: string,
  ): Promise<StoredObjectStat> {
    return this.#put(municipalityId, key, body, mediaType, this.#maxUploadBytes)
  }

  // Archive entries have already passed the transfer size and SHA-256 checks.
  async putArchiveFile(
    municipalityId: string,
    key: string,
    file: Blob,
    mediaType: string,
  ) {
    return this.#put(
      municipalityId,
      key,
      file,
      mediaType,
      512 * 1024 ** 2,
      true,
    )
  }

  async #put(
    municipalityId: string,
    key: string,
    body: ObjectBody,
    mediaType: string,
    limit: number,
    archive = false,
  ) {
    return runObjectStorageOperation(
      this.#observer,
      'object-storage.put-original',
      async () => {
        assertMunicipalityOriginalObjectKey(municipalityId, key)
        assertMediaType(mediaType)

        if (bodySize(body) > limit) {
          throw new StorageError(
            'OBJECT_TOO_LARGE',
            `Object exceeds the ${limit}-byte upload limit.`,
          )
        }

        if (await this.#client.exists(key)) {
          throw new StorageError(
            'OBJECT_ALREADY_EXISTS',
            'Original object already exists and cannot be overwritten.',
          )
        }

        /*
         * The media type travels as a request header rather than a signed
         * parameter. The URL never leaves this method, so binding it to the
         * signature would only add a way for the upload below to fail on a
         * header the gateway normalized.
         */
        const uploadUrl = this.#client.presign(key, {
          method: 'PUT',
          expiresIn: 60,
        })
        const response = await fetch(uploadUrl, {
          method: 'PUT',
          headers: {
            'content-type': mediaType,
          },
          body,
          // Bun can reuse a closed HTTP socket during consecutive disk-backed
          // PUTs. Avoid EPIPE without buffering the attachment in memory.
          ...(archive ? { keepalive: false } : {}),
        })
        if (!response.ok) {
          await response.body?.cancel()
          throw new StorageError(
            'OBJECT_STORE_REQUEST_FAILED',
            `Object storage rejected the upload with HTTP ${response.status}.`,
          )
        }

        assertMunicipalityOriginalObjectKey(municipalityId, key)
        const stat = await this.#client.stat(key)
        return {
          size: stat.size,
          lastModified: stat.lastModified,
          etag: stat.etag,
          mediaType: stat.type,
        }
      },
    )
  }

  async exists(municipalityId: string, key: string): Promise<boolean> {
    return runObjectStorageOperation(
      this.#observer,
      'object-storage.exists',
      async () => {
        assertMunicipalityOriginalObjectKey(municipalityId, key)
        return this.#client.exists(key)
      },
    )
  }

  async stat(municipalityId: string, key: string): Promise<StoredObjectStat> {
    return runObjectStorageOperation(
      this.#observer,
      'object-storage.stat',
      async () => {
        assertMunicipalityOriginalObjectKey(municipalityId, key)
        const stat = await this.#client.stat(key)
        return {
          size: stat.size,
          lastModified: stat.lastModified,
          etag: stat.etag,
          mediaType: stat.type,
        }
      },
    )
  }

  createDownloadUrl(
    municipalityId: string,
    key: string,
    expiresInSeconds: number,
    filename?: string,
  ): string {
    assertMunicipalityOriginalObjectKey(municipalityId, key)
    if (
      !Number.isInteger(expiresInSeconds) ||
      expiresInSeconds < 1 ||
      expiresInSeconds > 86_400
    ) {
      throw new StorageError(
        'DOWNLOAD_EXPIRY_INVALID',
        'Download URL lifetime must be between one second and one day.',
      )
    }

    return this.#downloadClient.presign(key, {
      method: 'GET',
      expiresIn: expiresInSeconds,
      ...(filename
        ? { contentDisposition: createDownloadContentDisposition(filename) }
        : {}),
    })
  }

  async delete(municipalityId: string, key: string): Promise<void> {
    return runObjectStorageOperation(
      this.#observer,
      'object-storage.delete',
      async () => {
        assertMunicipalityOriginalObjectKey(municipalityId, key)
        const deleteUrl = this.#client.presign(key, {
          method: 'DELETE',
          expiresIn: 60,
        })
        const response = await fetch(deleteUrl, {
          method: 'DELETE',
        })
        if (!response.ok && response.status !== 404) {
          await response.body?.cancel()
          throw new StorageError(
            'OBJECT_STORE_REQUEST_FAILED',
            `Object storage rejected the delete with HTTP ${response.status}.`,
          )
        }
      },
    )
  }
}
