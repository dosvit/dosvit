import type { MunicipalityDatabaseRuntime } from '@dosvit/database/runtime'
import { inspectDrizzleNotificationQueue } from '@dosvit/notification-delivery/drizzle-repository'

export type MunicipalityNotificationQueueState = {
  readonly readyCount: number
  readonly oldestReadyAt: Date | null
}

export type NotificationQueueSnapshot = {
  readonly municipalityCount: number
  readonly readyCount: number
  readonly oldestReadyAt: string | null
  readonly observedAt: string
}

export type NotificationQueueDataSource = {
  readonly listMunicipalityIds: () => Promise<readonly string[]>
  readonly inspectMunicipality: (
    municipalityId: string,
    now: Date,
  ) => Promise<MunicipalityNotificationQueueState | null>
}

export type NotificationQueueOperations = {
  readonly inspectFleet: (input: {
    readonly now: Date
  }) => Promise<NotificationQueueSnapshot>
}

export const createNotificationQueueOperations = (
  dataSource: NotificationQueueDataSource,
): NotificationQueueOperations => ({
  async inspectFleet({ now }) {
    const municipalityIds = await dataSource.listMunicipalityIds()
    let municipalityCount = 0
    let readyCount = 0
    let oldestReadyAt: Date | null = null

    // One tenant lease at a time keeps this fleet-wide diagnostic bounded.
    for (const municipalityId of municipalityIds) {
      const state = await dataSource.inspectMunicipality(municipalityId, now)
      if (!state) continue
      municipalityCount += 1
      readyCount += state.readyCount
      if (
        state.oldestReadyAt &&
        (!oldestReadyAt || state.oldestReadyAt < oldestReadyAt)
      ) {
        oldestReadyAt = state.oldestReadyAt
      }
    }

    return {
      municipalityCount,
      readyCount,
      oldestReadyAt: oldestReadyAt?.toISOString() ?? null,
      observedAt: now.toISOString(),
    }
  },
})

export const createRuntimeNotificationQueueDataSource = (
  runtime: MunicipalityDatabaseRuntime,
): NotificationQueueDataSource => ({
  async listMunicipalityIds() {
    return (await runtime.listReadyMunicipalities()).map(({ id }) => id).sort()
  },

  async inspectMunicipality(municipalityId, now) {
    const municipality =
      await runtime.resolveReadyMunicipalityById(municipalityId)
    if (!municipality) return null
    return runtime.withTenantDatabase(municipality, (database) =>
      inspectDrizzleNotificationQueue(database, now),
    )
  },
})
