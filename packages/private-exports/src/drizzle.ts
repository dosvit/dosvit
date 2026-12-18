import type { ObjectStorage } from '@dosvit/storage/object-storage'
import { storedObjects } from '@dosvit/stored-objects/schema'
import {
  createDrizzleStoredObjectRepository,
  createStoredObjectUploadService,
} from '@dosvit/stored-objects/server'
import { and, eq, inArray, lte, or } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import {
  encodePrivateTabularExport,
  PRIVATE_EXPORT_MAX_BYTES,
  PRIVATE_EXPORT_MAX_ROWS,
} from './tabular-export'
import type { PrivateExportWriter } from './types'

export const PRIVATE_EXPORT_DOWNLOAD_SECONDS = 5 * 60
export const PRIVATE_EXPORT_RETENTION_MILLISECONDS = 24 * 60 * 60 * 1_000
export const PRIVATE_EXPORT_PENDING_RETENTION_MILLISECONDS = 60 * 60 * 1_000
const defaultCleanupBatchSize = 200

type PrivateExportStorage = Pick<
  ObjectStorage,
  'createDownloadUrl' | 'delete' | 'exists' | 'putOriginal'
>

export type PrivateExportCleanupResult = {
  readonly deleted: number
  readonly failed: number
  readonly failures: readonly PrivateExportCleanupFailure[]
  readonly inspected: number
}

export type PrivateExportCleanupFailure = {
  readonly errorCode: string
  readonly objectId: string
  readonly stage: 'metadata-update' | 'storage-delete'
}

const cleanupErrorCode = (error: unknown): string => {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code.slice(0, 120)
  }
  return error instanceof Error ? error.name.slice(0, 120) : 'UnknownError'
}

const assertOwnerFeatures = (ownerFeatures: readonly string[]): void => {
  if (
    ownerFeatures.length === 0 ||
    ownerFeatures.some((value) => !/^[a-z][a-z0-9-]{0,55}-export$/u.test(value))
  ) {
    throw new Error(
      'Private export owner features must be explicit *-export identifiers.',
    )
  }
}

export const cleanupDrizzlePrivateExports = async <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  input: {
    readonly batchSize?: number
    readonly municipalityId: string
    readonly now: Date
    readonly onFailure?: (error: unknown) => void
    readonly ownerFeatures: readonly string[]
    readonly storage: Pick<ObjectStorage, 'delete'>
  },
): Promise<PrivateExportCleanupResult> => {
  assertOwnerFeatures(input.ownerFeatures)
  const batchSize = input.batchSize ?? defaultCleanupBatchSize
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 1_000) {
    throw new Error('Private export cleanup batch must be between 1 and 1000.')
  }
  const pendingCutoff = new Date(
    input.now.getTime() - PRIVATE_EXPORT_PENDING_RETENTION_MILLISECONDS,
  )
  const readyCutoff = new Date(
    input.now.getTime() - PRIVATE_EXPORT_RETENTION_MILLISECONDS,
  )
  const candidates = await database
    .select()
    .from(storedObjects)
    .where(
      and(
        eq(storedObjects.municipalityId, input.municipalityId),
        inArray(storedObjects.ownerFeature, [...input.ownerFeatures]),
        or(
          and(
            eq(storedObjects.state, 'pending'),
            lte(storedObjects.createdAt, pendingCutoff),
          ),
          and(
            inArray(storedObjects.state, ['ready', 'retired']),
            lte(storedObjects.createdAt, readyCutoff),
          ),
        ),
      ),
    )
    .orderBy(storedObjects.createdAt, storedObjects.id)
    .limit(batchSize)

  let deleted = 0
  const failures: PrivateExportCleanupFailure[] = []
  for (const object of candidates) {
    try {
      await input.storage.delete(input.municipalityId, object.objectKey)
    } catch (error) {
      input.onFailure?.(error)
      failures.push({
        errorCode: cleanupErrorCode(error),
        objectId: object.id,
        stage: 'storage-delete',
      })
      continue
    }
    try {
      if (object.state === 'pending') {
        const rows = await database
          .delete(storedObjects)
          .where(
            and(
              eq(storedObjects.id, object.id),
              eq(storedObjects.municipalityId, input.municipalityId),
              eq(storedObjects.ownerFeature, object.ownerFeature),
              eq(storedObjects.state, 'pending'),
            ),
          )
          .returning({ id: storedObjects.id })
        deleted += rows.length
        continue
      }
      if (object.state === 'ready') {
        const retired = await database
          .update(storedObjects)
          .set({ state: 'retired', retiredAt: input.now })
          .where(
            and(
              eq(storedObjects.id, object.id),
              eq(storedObjects.municipalityId, input.municipalityId),
              eq(storedObjects.ownerFeature, object.ownerFeature),
              eq(storedObjects.state, 'ready'),
            ),
          )
          .returning({ id: storedObjects.id })
        if (retired.length === 0) continue
      }
      const rows = await database
        .update(storedObjects)
        .set({
          state: 'deleted',
          deletedAt: input.now,
        })
        .where(
          and(
            eq(storedObjects.id, object.id),
            eq(storedObjects.municipalityId, input.municipalityId),
            eq(storedObjects.ownerFeature, object.ownerFeature),
            eq(storedObjects.state, 'retired'),
          ),
        )
        .returning({ id: storedObjects.id })
      deleted += rows.length
    } catch (error) {
      // Metadata remains discoverable so the next cleanup run can retry.
      input.onFailure?.(error)
      failures.push({
        errorCode: cleanupErrorCode(error),
        objectId: object.id,
        stage: 'metadata-update',
      })
    }
  }
  return {
    deleted,
    failed: failures.length,
    failures,
    inspected: candidates.length,
  }
}

export const createDrizzlePrivateExportWriter = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  options: {
    readonly cleanupBatchSize?: number
    readonly downloadSeconds?: number
    readonly idGenerator?: () => string
    readonly maxBytes?: number
    readonly maxRows?: number
    readonly municipalityId: string
    readonly ownerFeature: string
    readonly storage: PrivateExportStorage
  },
): PrivateExportWriter => {
  assertOwnerFeatures([options.ownerFeature])
  const downloadSeconds =
    options.downloadSeconds ?? PRIVATE_EXPORT_DOWNLOAD_SECONDS
  if (
    !Number.isInteger(downloadSeconds) ||
    downloadSeconds < 60 ||
    downloadSeconds > 15 * 60
  ) {
    throw new Error(
      'Private export download lifetime must be between 60 and 900 seconds.',
    )
  }
  const maxBytes = options.maxBytes ?? PRIVATE_EXPORT_MAX_BYTES
  const maxRows = options.maxRows ?? PRIVATE_EXPORT_MAX_ROWS
  const repository = createDrizzleStoredObjectRepository(
    database,
    options.municipalityId,
    options.ownerFeature,
  )

  return {
    async create(input) {
      const encoded = await encodePrivateTabularExport(input, {
        maxBytes,
        maxRows,
      })
      await cleanupDrizzlePrivateExports(database, {
        batchSize: options.cleanupBatchSize ?? 20,
        municipalityId: options.municipalityId,
        now: input.generatedAt,
        ownerFeatures: [options.ownerFeature],
        storage: options.storage,
      })
      const bytes = encoded.bytes.buffer.slice(
        encoded.bytes.byteOffset,
        encoded.bytes.byteOffset + encoded.bytes.byteLength,
      ) as ArrayBuffer
      const uploaded = await createStoredObjectUploadService({
        ...(options.idGenerator ? { idGenerator: options.idGenerator } : {}),
        maxUploadBytes: maxBytes,
        municipalityId: options.municipalityId,
        ownerFeature: options.ownerFeature,
        repository,
        storage: options.storage,
      }).upload(
        new File([bytes], encoded.filename, { type: encoded.mediaType }),
        input.generatedAt,
      )
      const expiresAt = new Date(
        input.generatedAt.getTime() + downloadSeconds * 1_000,
      )
      return {
        objectId: uploaded.id,
        url: options.storage.createDownloadUrl(
          options.municipalityId,
          uploaded.objectKey,
          downloadSeconds,
          encoded.filename,
        ),
        filename: encoded.filename,
        mediaType: encoded.mediaType,
        expiresAt: expiresAt.toISOString(),
        sizeBytes: uploaded.sizeBytes,
      }
    },
  }
}
