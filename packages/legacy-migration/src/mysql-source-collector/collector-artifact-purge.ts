import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { link, open, rename, unlink } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join } from 'node:path'
import {
  authenticateStoredCollectorArtifact,
  collectorArtifactHandleStillIdentifies,
} from './collector-artifact-store'
import { LegacySourceCollectorError } from './collector-error'

export type CollectorArtifactPurgeReport = {
  readonly mode: 'dry-run' | 'apply'
  readonly status: 'retained' | 'eligible' | 'purged'
  readonly artifactId: string
  readonly contentKind: 'catalog-candidate' | 'source-candidate'
  readonly featureKey: string
  readonly sourceVersion: string
  readonly createdAt: string
  readonly deleteAfter: string
  readonly retentionPolicyId: string
  readonly ciphertextSha256: string
  readonly requiredConfirmation: string
}

export type PurgeCollectorArtifactInput = {
  readonly artifactPath: string
  readonly keyPath: string
  readonly apply: boolean
  readonly confirmation?: string | undefined
  readonly now?: Date | undefined
}

const requiredConfirmationFor = (input: {
  readonly artifactId: string
  readonly ciphertextSha256: string
}): string => `PURGE:${input.artifactId}:${input.ciphertextSha256}`

const syncDirectory = async (directory: string): Promise<void> => {
  const handle = await open(directory, 'r')
  try {
    await handle.sync()
  } finally {
    await handle.close()
  }
}

const restoreChangedQuarantine = async (
  quarantinePath: string,
  artifactPath: string,
): Promise<void> => {
  try {
    // Link/unlink restores without replacing a path recreated concurrently.
    await link(quarantinePath, artifactPath)
    await unlink(quarantinePath)
    await syncDirectory(dirname(artifactPath))
  } catch {
    // Preserve the quarantined file rather than deleting an unverified inode.
  }
}

export const purgeCollectorArtifact = async (
  input: PurgeCollectorArtifactInput,
): Promise<CollectorArtifactPurgeReport> => {
  if (!isAbsolute(input.artifactPath)) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_PURGE_PATH_INVALID',
      'Collector purge artifact path must be absolute',
    )
  }
  const now = input.now ?? new Date()
  if (Number.isNaN(now.getTime())) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_PURGE_TIME_INVALID',
      'Collector purge evaluation time is invalid',
    )
  }

  const stored = await authenticateStoredCollectorArtifact(input)
  const { artifact } = stored
  const schedule = artifact.metadata.deletionSchedule
  const due = now.getTime() >= Date.parse(schedule.deleteAfter)
  const requiredConfirmation = requiredConfirmationFor({
    artifactId: artifact.metadata.artifactId,
    ciphertextSha256: artifact.ciphertextSha256,
  })
  const report = {
    mode: input.apply ? ('apply' as const) : ('dry-run' as const),
    status: due ? ('eligible' as const) : ('retained' as const),
    artifactId: artifact.metadata.artifactId,
    contentKind: artifact.metadata.contentKind,
    featureKey: artifact.metadata.featureKey,
    sourceVersion: artifact.metadata.sourceVersion,
    createdAt: artifact.metadata.createdAt,
    deleteAfter: schedule.deleteAfter,
    retentionPolicyId: schedule.retentionPolicyId,
    ciphertextSha256: artifact.ciphertextSha256,
    requiredConfirmation,
  }
  if (!input.apply) return report
  if (!due) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_PURGE_NOT_DUE',
      'Collector artifact deletion schedule has not elapsed',
    )
  }
  if (input.confirmation !== requiredConfirmation) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_PURGE_CONFIRMATION_INVALID',
      'Collector artifact purge confirmation does not match the authenticated artifact',
    )
  }
  const directory = dirname(input.artifactPath)
  const quarantinePath = join(
    directory,
    `.${basename(input.artifactPath)}.purge-${process.pid}-${randomUUID()}`,
  )
  let quarantined = false
  let handle: Awaited<ReturnType<typeof open>> | undefined
  try {
    await rename(input.artifactPath, quarantinePath)
    quarantined = true
    handle = await open(
      quarantinePath,
      constants.O_RDONLY | constants.O_NOFOLLOW,
    )
    if (
      !(await collectorArtifactHandleStillIdentifies(handle, stored.identity))
    ) {
      await handle.close()
      handle = undefined
      await restoreChangedQuarantine(quarantinePath, input.artifactPath)
      quarantined = false
      throw new LegacySourceCollectorError(
        'MYSQL_COLLECTOR_PURGE_ARTIFACT_CHANGED',
        'Collector artifact changed after authenticated inspection',
      )
    }
    await unlink(quarantinePath)
    quarantined = false
    const afterUnlink = await handle.stat({ bigint: true })
    if (afterUnlink.nlink !== 0n) {
      throw new LegacySourceCollectorError(
        'MYSQL_COLLECTOR_PURGE_FAILED',
        'Collector artifact still has another filesystem link',
      )
    }
    await syncDirectory(directory)
  } catch (error) {
    if (quarantined) {
      await restoreChangedQuarantine(quarantinePath, input.artifactPath)
    }
    if (error instanceof LegacySourceCollectorError) throw error
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_PURGE_FAILED',
      'Collector artifact could not be durably deleted',
    )
  } finally {
    await handle?.close().catch(() => undefined)
  }
  return { ...report, status: 'purged' }
}
