import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'

import { S3Client } from 'bun'

import { type ObjectStorageConfig, readObjectStorageConfig } from './config'
import { requestLocalBucket } from './local-bucket'
import { localStorageEnvironment } from './local-environment'
import {
  assertLocalObjectRestoreTarget,
  createLocalObjectRestoreTarget,
  type LocalObjectRestoreTarget,
  localObjectInstallationMarker,
  localObjectInstallationMarkerKey,
  localObjectRestoreInvocationMarker,
  localObjectRestoreInvocationMarkerKey,
} from './local-object-restore-target'
import { StorageError } from './storage-error'

const maximumObjectCount = 10_000
const maximumBackupBytes = 512 * 1024 * 1024

type ObjectBackup = {
  readonly body: Uint8Array<ArrayBuffer>
  readonly key: string
  readonly mediaType: string
  readonly sha256: string
  readonly size: number
}

export type ObjectFingerprint = Omit<ObjectBackup, 'body'>

export type LocalObjectBackupRestoreEvidence = {
  readonly backupBytes: number
  readonly check: 'object-storage-backup-restore'
  readonly manifestSha256: string
  readonly objectCount: number
  readonly objects: readonly ObjectFingerprint[]
}

const createClient = (config: ObjectStorageConfig, bucket: string): S3Client =>
  new S3Client({
    endpoint: config.endpoint,
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    region: config.region,
    bucket,
    virtualHostedStyle: false,
  })

const listKeys = async (client: S3Client): Promise<readonly string[]> => {
  const keys: string[] = []
  let continuationToken: string | undefined
  do {
    const response = await client.list({
      maxKeys: 1_000,
      ...(continuationToken ? { continuationToken } : {}),
    })
    keys.push(...(response.contents ?? []).map(({ key }) => key))
    if (!response.isTruncated) break
    if (!response.nextContinuationToken) {
      throw new StorageError(
        'OBJECT_STORE_REQUEST_FAILED',
        'Truncated object listing omitted its continuation token.',
      )
    }
    continuationToken = response.nextContinuationToken
  } while (keys.length <= maximumObjectCount)

  if (keys.length > maximumObjectCount) {
    throw new StorageError(
      'OBJECT_TOO_LARGE',
      `Object backup proof exceeds its ${maximumObjectCount}-object safety limit.`,
    )
  }
  return keys.sort((left, right) => left.localeCompare(right))
}

const backupObjects = async (
  client: S3Client,
  excludedKeys: ReadonlySet<string> = new Set(),
): Promise<readonly ObjectBackup[]> => {
  const backups: ObjectBackup[] = []
  let totalBytes = 0
  for (const key of await listKeys(client)) {
    if (excludedKeys.has(key)) continue
    const stat = await client.stat(key)
    const response = await fetch(
      client.presign(key, { method: 'GET', expiresIn: 60 }),
    )
    if (!response.ok) {
      await response.body?.cancel()
      throw new StorageError(
        'OBJECT_STORE_REQUEST_FAILED',
        `Object backup download returned HTTP ${response.status}.`,
      )
    }
    const body = new Uint8Array(await response.arrayBuffer())
    if (stat.size !== body.byteLength) {
      throw new StorageError(
        'OBJECT_STORE_REQUEST_FAILED',
        'Object listing and downloaded byte length diverged.',
      )
    }
    totalBytes += body.byteLength
    if (totalBytes > maximumBackupBytes) {
      throw new StorageError(
        'OBJECT_TOO_LARGE',
        `Object backup proof exceeds its ${maximumBackupBytes}-byte safety limit.`,
      )
    }
    backups.push({
      body,
      key,
      mediaType: stat.type || 'application/octet-stream',
      sha256: createHash('sha256').update(body).digest('hex'),
      size: body.byteLength,
    })
  }
  if (backups.length === 0) {
    throw new StorageError(
      'OBJECT_STORE_REQUEST_FAILED',
      'Object backup proof requires a non-empty seeded source bucket.',
    )
  }
  return backups
}

const readTextObject = async (
  client: S3Client,
  key: string,
): Promise<string | null> => {
  if (!(await client.exists(key))) return null
  const response = await fetch(
    client.presign(key, { method: 'GET', expiresIn: 60 }),
  )
  if (!response.ok) {
    await response.body?.cancel()
    throw new StorageError(
      'OBJECT_STORE_REQUEST_FAILED',
      `Local marker download returned HTTP ${response.status}.`,
    )
  }
  return response.text()
}

const putTextObject = async (
  client: S3Client,
  key: string,
  body: string,
): Promise<void> => {
  const response = await fetch(
    client.presign(key, {
      method: 'PUT',
      expiresIn: 60,
      type: 'application/json',
    }),
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body,
    },
  )
  if (!response.ok) {
    await response.body?.cancel()
    throw new StorageError(
      'OBJECT_STORE_REQUEST_FAILED',
      `Local marker upload returned HTTP ${response.status}.`,
    )
  }
}

const fingerprints = (
  backups: readonly ObjectBackup[],
): readonly ObjectFingerprint[] =>
  backups.map(({ body: _body, ...fingerprint }) => fingerprint)

const emptyBucket = async (client: S3Client): Promise<void> => {
  for (const key of await listKeys(client)) {
    const response = await fetch(
      client.presign(key, { method: 'DELETE', expiresIn: 60 }),
      { method: 'DELETE' },
    )
    if (!response.ok && response.status !== 404) {
      await response.body?.cancel()
      throw new StorageError(
        'OBJECT_STORE_REQUEST_FAILED',
        `Scratch object deletion returned HTTP ${response.status}.`,
      )
    }
  }
}

const deleteScratchBucket = async (
  config: ObjectStorageConfig,
  client: S3Client,
  target: LocalObjectRestoreTarget,
): Promise<void> => {
  if (
    (await readTextObject(client, localObjectRestoreInvocationMarkerKey)) !==
    localObjectRestoreInvocationMarker(target)
  ) {
    throw new StorageError(
      'CONFIGURATION_INVALID',
      'Scratch bucket ownership marker changed; refusing destructive cleanup.',
    )
  }
  await emptyBucket(client)
  const status = await requestLocalBucket(
    'DELETE',
    target.scratchBucket,
    config,
  )
  if (status !== 200 && status !== 204 && status !== 404) {
    throw new StorageError(
      'OBJECT_STORE_REQUEST_FAILED',
      `Scratch bucket deletion returned HTTP ${status}.`,
    )
  }
}

export const verifyLocalObjectBackupRestore =
  async (): Promise<LocalObjectBackupRestoreEvidence> => {
    const config = readObjectStorageConfig(localStorageEnvironment(process.env))
    const target = createLocalObjectRestoreTarget(process.env)
    assertLocalObjectRestoreTarget(config, target)
    const source = createClient(config, config.bucket)
    const restored = createClient(config, target.scratchBucket)
    if (
      (await readTextObject(source, localObjectInstallationMarkerKey)) !==
      localObjectInstallationMarker(target.installationId, config.bucket)
    ) {
      throw new StorageError(
        'CONFIGURATION_INVALID',
        'Object restore source is missing the configured DOSVIT installation marker.',
      )
    }
    const existingStatus = await requestLocalBucket(
      'HEAD',
      target.scratchBucket,
      config,
    )
    if (existingStatus === 200) {
      throw new StorageError(
        'CONFIGURATION_INVALID',
        'Invocation-owned scratch bucket already exists; refusing to delete or reuse it.',
      )
    }
    if (existingStatus !== 404) {
      throw new StorageError(
        'OBJECT_STORE_REQUEST_FAILED',
        `Scratch bucket inspection returned HTTP ${existingStatus}.`,
      )
    }

    const backup = await backupObjects(
      source,
      new Set([localObjectInstallationMarkerKey]),
    )
    const createStatus = await requestLocalBucket(
      'PUT',
      target.scratchBucket,
      config,
    )
    if (createStatus !== 200) {
      throw new StorageError(
        'OBJECT_STORE_REQUEST_FAILED',
        `Scratch bucket creation returned HTTP ${createStatus}.`,
      )
    }
    try {
      await putTextObject(
        restored,
        localObjectRestoreInvocationMarkerKey,
        localObjectRestoreInvocationMarker(target),
      )
      for (const object of backup) {
        const response = await fetch(
          restored.presign(object.key, {
            method: 'PUT',
            expiresIn: 60,
            type: object.mediaType,
          }),
          {
            method: 'PUT',
            headers: { 'content-type': object.mediaType },
            body: object.body,
          },
        )
        if (!response.ok) {
          await response.body?.cancel()
          throw new StorageError(
            'OBJECT_STORE_REQUEST_FAILED',
            `Object restore upload returned HTTP ${response.status}.`,
          )
        }
      }
      const restoredBackup = await backupObjects(
        restored,
        new Set([localObjectRestoreInvocationMarkerKey]),
      )
      const expected = fingerprints(backup)
      const actual = fingerprints(restoredBackup)
      if (!isDeepStrictEqual(actual, expected)) {
        throw new StorageError(
          'OBJECT_STORE_REQUEST_FAILED',
          'Restored object keys, bytes, media types, or checksums diverged.',
        )
      }

      const totalBytes = expected.reduce((sum, object) => sum + object.size, 0)
      const evidence = {
        backupBytes: totalBytes,
        check: 'object-storage-backup-restore' as const,
        manifestSha256: createHash('sha256')
          .update(JSON.stringify(expected))
          .digest('hex'),
        objectCount: expected.length,
        objects: expected,
      }
      console.info(
        JSON.stringify({
          backupBytes: evidence.backupBytes,
          check: evidence.check,
          manifestSha256: evidence.manifestSha256,
          objectCount: evidence.objectCount,
        }),
      )
      return evidence
    } finally {
      await deleteScratchBucket(config, restored, target)
    }
  }

if (import.meta.main) await verifyLocalObjectBackupRestore()
