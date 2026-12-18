import type { MunicipalityDatabaseRuntime } from '@dosvit/database/runtime'
import {
  cleanupDrizzlePrivateExports,
  type PrivateExportCleanupResult,
} from '@dosvit/private-exports/drizzle'
import type { ObjectStorage } from '@dosvit/storage'

export const privateExportOwnerFeatures = [
  'appeals-export',
  'petitions-export',
] as const

export type PrivateExportCleanupDataSource = {
  readonly listMunicipalityIds: () => Promise<readonly string[]>
  readonly cleanupMunicipality: (input: {
    readonly municipalityId: string
    readonly now: Date
  }) => Promise<PrivateExportCleanupResult>
}

export type PrivateExportCleanupSummary = PrivateExportCleanupResult & {
  readonly municipalities: number
}

export type PrivateExportOperations = {
  readonly cleanupFleet: (input: {
    readonly now: Date
  }) => Promise<PrivateExportCleanupSummary>
}

export const createPrivateExportOperations = (input: {
  readonly dataSource: PrivateExportCleanupDataSource
}): PrivateExportOperations => ({
  async cleanupFleet({ now }) {
    const municipalityIds = [
      ...(await input.dataSource.listMunicipalityIds()),
    ].sort()
    let deleted = 0
    let failed = 0
    const failures: PrivateExportCleanupResult['failures'][number][] = []
    let inspected = 0
    for (const municipalityId of municipalityIds) {
      const result = await input.dataSource.cleanupMunicipality({
        municipalityId,
        now,
      })
      deleted += result.deleted
      failed += result.failed
      failures.push(...result.failures)
      inspected += result.inspected
    }
    return {
      municipalities: municipalityIds.length,
      deleted,
      failed,
      failures,
      inspected,
    }
  },
})

export const createRuntimePrivateExportDataSource = (
  runtime: MunicipalityDatabaseRuntime,
  storage: Pick<ObjectStorage, 'delete'>,
): PrivateExportCleanupDataSource => ({
  async listMunicipalityIds() {
    return (await runtime.listReadyMunicipalities()).map(({ id }) => id)
  },
  async cleanupMunicipality({ municipalityId, now }) {
    const municipality =
      await runtime.resolveReadyMunicipalityById(municipalityId)
    if (!municipality) {
      return { deleted: 0, failed: 0, failures: [], inspected: 0 }
    }
    return runtime.withTenantDatabase(municipality, (database) =>
      cleanupDrizzlePrivateExports(database, {
        municipalityId,
        now,
        ownerFeatures: privateExportOwnerFeatures,
        storage,
      }),
    )
  },
})
