import { randomUUID } from 'node:crypto'

import type { ObjectStorageConfig } from './config'
import { assertBucketName, assertLocalStorageEndpoint } from './local-bucket'
import { StorageError } from './storage-error'

const localInstallationIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu

export const localObjectInstallationMarkerKey =
  '.dosvit-local-installation-v1.json' as const
export const localObjectRestoreInvocationMarkerKey =
  '.dosvit-local-restore-invocation-v1.json' as const

export type LocalObjectRestoreTarget = {
  readonly installationId: string
  readonly invocationId: string
  readonly scratchBucket: string
}

export const readLocalInstallationId = (
  environment: Readonly<Record<string, string | undefined>>,
): string | null => {
  const installationId = environment.DOSVIT_LOCAL_INSTALLATION_ID?.trim()
  if (!installationId) return null
  if (!localInstallationIdPattern.test(installationId)) {
    throw new StorageError(
      'CONFIGURATION_INVALID',
      'DOSVIT_LOCAL_INSTALLATION_ID must be an unpredictable UUIDv4.',
    )
  }
  return installationId
}

export const localObjectRestoreScratchBucket = (invocationId: string): string =>
  `dosvit-local-restore-${invocationId.replaceAll('-', '')}`

export const createLocalObjectRestoreTarget = (
  environment: Readonly<Record<string, string | undefined>> = process.env,
): LocalObjectRestoreTarget => {
  const installationId = readLocalInstallationId(environment)
  if (!installationId) {
    throw new StorageError(
      'CONFIGURATION_INVALID',
      'Object restore proof requires DOSVIT_LOCAL_INSTALLATION_ID.',
    )
  }
  const invocationId = randomUUID()
  return {
    installationId,
    invocationId,
    scratchBucket: localObjectRestoreScratchBucket(invocationId),
  }
}

export const localObjectInstallationMarker = (
  installationId: string,
  sourceBucket: string,
): string =>
  JSON.stringify({
    kind: 'dosvit-local-object-storage',
    version: 1,
    installationId,
    sourceBucket,
  })

export const localObjectRestoreInvocationMarker = (
  target: LocalObjectRestoreTarget,
): string =>
  JSON.stringify({
    kind: 'dosvit-local-object-restore',
    version: 1,
    installationId: target.installationId,
    invocationId: target.invocationId,
    scratchBucket: target.scratchBucket,
  })

export const assertLocalObjectRestoreTarget = (
  config: ObjectStorageConfig,
  target: LocalObjectRestoreTarget,
): void => {
  assertLocalStorageEndpoint(config.endpoint)
  assertBucketName(config.bucket)
  assertBucketName(target.scratchBucket)
  if (
    !localInstallationIdPattern.test(target.installationId) ||
    !localInstallationIdPattern.test(target.invocationId) ||
    !config.bucket.startsWith('dosvit-local-') ||
    target.scratchBucket !==
      localObjectRestoreScratchBucket(target.invocationId) ||
    config.bucket === target.scratchBucket
  ) {
    throw new StorageError(
      'CONFIGURATION_INVALID',
      'Object restore proof requires an installation-owned source and invocation-owned scratch bucket.',
    )
  }
}
