import { verifyLocalObjectBackupRestore } from '@dosvit/storage/backup-restore'
import type { Client } from 'pg'

import { runLocalDatabaseBackupRestore } from './database-backup-restore'
import { loadLocalDatabaseConfig } from './local-database-config'
import { testMunicipality } from './test-municipality'
import { localMunicipalityRestoreTarget } from './verify-local-backup-restore'

type StoredObjectRow = {
  readonly mediaType: string
  readonly objectKey: string
  readonly sha256: string
  readonly sizeBytes: string
  readonly state: 'deleted' | 'pending' | 'ready' | 'retired'
}

type MetadataReconciliation = {
  readonly absentLifecycleCount: number
  readonly materializedObjectCount: number
  readonly metadataCount: number
}

const reconcileRestoredObjectMetadata = async (
  restoredDatabase: Client,
  objectEvidence: Awaited<ReturnType<typeof verifyLocalObjectBackupRestore>>,
): Promise<MetadataReconciliation> => {
  const result = await restoredDatabase.query<StoredObjectRow>(`
    select
      object_key as "objectKey",
      media_type as "mediaType",
      size_bytes::text as "sizeBytes",
      sha256,
      state
    from stored_objects
    order by object_key
  `)
  const restoredObjects = new Map(
    objectEvidence.objects.map((object) => [object.key, object]),
  )
  const metadataKeys = new Set(result.rows.map((row) => row.objectKey))
  let absentLifecycleCount = 0
  let materializedObjectCount = 0

  for (const row of result.rows) {
    const object = restoredObjects.get(row.objectKey)
    if (row.state === 'pending' || row.state === 'deleted') {
      if (object) {
        throw new Error(
          `Restored object ${row.objectKey} exists despite ${row.state} metadata.`,
        )
      }
      absentLifecycleCount += 1
      continue
    }
    const sizeBytes = Number(row.sizeBytes)
    if (
      !object ||
      !Number.isSafeInteger(sizeBytes) ||
      sizeBytes < 0 ||
      object.size !== sizeBytes ||
      object.sha256 !== row.sha256 ||
      object.mediaType !== row.mediaType
    ) {
      throw new Error(
        `Restored database and object bytes diverged for ${row.objectKey}.`,
      )
    }
    materializedObjectCount += 1
  }

  const municipalityObjectPrefix = `originals/${testMunicipality.id}/`
  const unexpectedObjects = objectEvidence.objects.filter(
    (object) =>
      object.key.startsWith(municipalityObjectPrefix) &&
      !metadataKeys.has(object.key),
  )
  if (unexpectedObjects.length > 0) {
    throw new Error(
      'The restored object store contains municipality originals without restored metadata.',
    )
  }

  return {
    absentLifecycleCount,
    materializedObjectCount,
    metadataCount: result.rows.length,
  }
}

export const verifyLocalCombinedRecovery = async (): Promise<void> => {
  const config = loadLocalDatabaseConfig()
  const objectEvidence = await verifyLocalObjectBackupRestore()
  const reconciliations: MetadataReconciliation[] = []
  const databaseEvidence = await runLocalDatabaseBackupRestore(
    config,
    localMunicipalityRestoreTarget(config),
    async (restoredDatabase) => {
      reconciliations.push(
        await reconcileRestoredObjectMetadata(restoredDatabase, objectEvidence),
      )
    },
  )
  const reconciliation = reconciliations[0]
  if (!reconciliation || reconciliations.length !== 1) {
    throw new Error('Combined recovery omitted object metadata reconciliation.')
  }

  console.info(
    JSON.stringify({
      check: 'combined-municipality-database-object-recovery',
      databaseBackupSha256: databaseEvidence.backupSha256,
      databaseMigrationCount: databaseEvidence.migrationCount,
      databaseTableCount: databaseEvidence.tableCount,
      databaseRowCount: databaseEvidence.rowCount,
      objectManifestSha256: objectEvidence.manifestSha256,
      objectCount: objectEvidence.objectCount,
      ...reconciliation,
    }),
  )
}

if (import.meta.main) await verifyLocalCombinedRecovery()
