import type { MunicipalityDatabaseRuntime } from '@dosvit/database/runtime'
import type * as tenantSchema from '@dosvit/database/tenant-schema'
import {
  deliverNotification,
  type NotificationDeliveryResult,
  type NotificationTemplateRegistry,
  type NotificationTransport,
} from '@dosvit/notification-delivery'
import type { NotificationDeliveryRepository } from '@dosvit/notification-delivery/drizzle-repository'
import { createDrizzleNotificationDeliveryRepository } from '@dosvit/notification-delivery/drizzle-repository'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

export type NotificationDeliveryOperations = {
  deliver(input: {
    readonly municipalityId: string
    readonly requestId: string
    readonly now: Date
  }): Promise<NotificationDeliveryResult>
}

export const createRuntimeNotificationDeliveryOperations = (input: {
  readonly runtime: MunicipalityDatabaseRuntime
  readonly templates: NotificationTemplateRegistry
  readonly transport: NotificationTransport
  readonly messageIdDomain: string
  readonly publicScheme: 'http' | 'https'
  readonly publicPort: number | null
  readonly createRepository?: (
    database: NodePgDatabase<typeof tenantSchema>,
    municipalityId: string,
  ) => NotificationDeliveryRepository
}): NotificationDeliveryOperations => ({
  deliver: async ({ municipalityId, requestId, now }) => {
    const municipality =
      await input.runtime.resolveReadyMunicipalityById(municipalityId)
    if (!municipality) return { kind: 'missing', requestId }

    const publicOrigin = new URL(
      `${input.publicScheme}://${municipality.hostname}${input.publicPort === null ? '' : `:${input.publicPort}`}`,
    )
    return input.runtime.withTenantDatabase(municipality, async (database) => {
      const repository = input.createRepository
        ? input.createRepository(database, municipalityId)
        : createDrizzleNotificationDeliveryRepository(database, {
            municipalityId,
          })
      const request = await repository.find(requestId)
      if (!request) return { kind: 'missing', requestId }

      const featureEnabled = municipality.enabledFeatures.some(
        ({ key }) => key === request.featureKey,
      )
      if (!featureEnabled && (await repository.cancel(requestId, now))) {
        return { kind: 'cancelled', requestId }
      }

      return deliverNotification({
        requestId,
        now,
        municipality: {
          id: municipality.id,
          title: municipality.shortName || municipality.name,
          canonicalBaseUrl: publicOrigin.toString(),
        },
        messageIdDomain: input.messageIdDomain,
        store: repository,
        templates: input.templates,
        transport: input.transport,
      })
    })
  },
})
