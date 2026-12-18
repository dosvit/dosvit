import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import type * as tenantSchema from '@dosvit/database/tenant-schema'
import {
  memberProfiles,
  notificationRequests,
  petitionOutboxIntents,
  petitions,
  tenantActors,
} from '@dosvit/database/tenant-schema'
import { createDrizzleNotificationDeliveryRepository } from '@dosvit/notification-delivery/drizzle-repository'
import type {
  PetitionNotificationDispatch,
  PetitionNotificationMaterializationIntent,
  PetitionNotificationRequestStore,
} from '@dosvit/petitions/server'
import {
  materializePetitionNotificationIntents,
  petitionNotificationPublicPath,
} from '@dosvit/petitions/server'
import {
  and,
  asc,
  eq,
  gt,
  isNotNull,
  isNull,
  lte,
  or,
  type SQL,
} from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

const featureKey = 'petitions'
const pageSize = 200

export type PetitionNotificationCursor = {
  readonly availableAt: Date
  readonly id: string
}

export type PetitionNotificationIntentPage = {
  readonly intents: readonly PetitionNotificationMaterializationIntent[]
  readonly nextCursor: PetitionNotificationCursor | null
}

export type PetitionNotificationIntentSource = {
  listDispatchable(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
    readonly municipalityId: string
    readonly now: Date
    readonly after: PetitionNotificationCursor | null
    readonly limit: number
  }): Promise<PetitionNotificationIntentPage>
}

export type PetitionNotificationMunicipalityReconciliation = {
  readonly kind: 'missing' | 'feature-disabled' | 'reconciled'
  readonly municipalityId: string
  readonly inspectedIntents: number
  readonly deferredIntents: number
  readonly unresolvedRecipients: number
  readonly unsupportedTemplates: number
  readonly dispatches: readonly PetitionNotificationDispatch[]
}

export type PetitionNotificationFleetReconciliation = {
  readonly municipalitiesInspected: number
  readonly enabledMunicipalities: number
  readonly disabledMunicipalities: number
  readonly inspectedIntents: number
  readonly deferredIntents: number
  readonly unresolvedRecipients: number
  readonly unsupportedTemplates: number
  readonly dispatches: readonly PetitionNotificationDispatch[]
}

export type PetitionNotificationOperations = {
  reconcileMunicipality(input: {
    readonly municipalityId: string
    readonly now: Date
  }): Promise<PetitionNotificationMunicipalityReconciliation>
  reconcileFleet(input: {
    readonly now: Date
  }): Promise<PetitionNotificationFleetReconciliation>
}

export const createDrizzlePetitionNotificationIntentSource =
  (): PetitionNotificationIntentSource => ({
    async listDispatchable(input) {
      const conditions: SQL<unknown>[] = [
        eq(petitionOutboxIntents.kind, 'notification'),
        lte(petitionOutboxIntents.availableAt, input.now),
        or(
          and(
            isNotNull(notificationRequests.id),
            or(
              eq(notificationRequests.state, 'pending'),
              eq(notificationRequests.state, 'processing'),
            ),
          ),
          and(
            isNull(notificationRequests.id),
            isNotNull(memberProfiles.id),
            isNotNull(tenantActors.email),
          ),
        ) as SQL<unknown>,
      ]
      if (input.after) {
        conditions.push(
          or(
            gt(petitionOutboxIntents.availableAt, input.after.availableAt),
            and(
              eq(petitionOutboxIntents.availableAt, input.after.availableAt),
              gt(petitionOutboxIntents.id, input.after.id),
            ),
          ) as SQL<unknown>,
        )
      }

      const rows = await input.database
        .select({
          id: petitionOutboxIntents.id,
          petitionId: petitions.id,
          petitionNumber: petitions.number,
          templateKey: petitionOutboxIntents.templateKey,
          existingRequestId: notificationRequests.id,
          recipientEmail: tenantActors.email,
          recipientDisplayName: tenantActors.displayName,
          availableAt: petitionOutboxIntents.availableAt,
          createdAt: petitionOutboxIntents.createdAt,
        })
        .from(petitionOutboxIntents)
        .innerJoin(
          petitions,
          eq(petitions.id, petitionOutboxIntents.petitionId),
        )
        .leftJoin(
          tenantActors,
          and(
            eq(tenantActors.id, petitionOutboxIntents.recipientActorId),
            eq(tenantActors.municipalityId, input.municipalityId),
          ),
        )
        .leftJoin(memberProfiles, eq(memberProfiles.actorId, tenantActors.id))
        .leftJoin(
          notificationRequests,
          eq(notificationRequests.id, petitionOutboxIntents.id),
        )
        .where(and(...conditions))
        .orderBy(
          asc(petitionOutboxIntents.availableAt),
          asc(petitionOutboxIntents.id),
        )
        .limit(input.limit)

      const last = rows.at(-1)
      return {
        intents: rows.map((row) => ({
          id: row.id,
          petitionId: row.petitionId,
          petitionNumber: row.petitionNumber,
          templateKey: row.templateKey,
          existingRequestId: row.existingRequestId,
          recipient:
            row.recipientEmail === null
              ? null
              : {
                  email: row.recipientEmail,
                  displayName: row.recipientDisplayName,
                },
          publicPath: petitionNotificationPublicPath(
            row.templateKey,
            row.petitionId,
          ),
          availableAt: row.availableAt,
          createdAt: row.createdAt,
        })),
        nextCursor:
          rows.length === input.limit && last
            ? { availableAt: last.availableAt, id: last.id }
            : null,
      }
    },
  })

const emptyMunicipalityResult = (
  kind: 'missing' | 'feature-disabled',
  municipalityId: string,
): PetitionNotificationMunicipalityReconciliation => ({
  kind,
  municipalityId,
  inspectedIntents: 0,
  deferredIntents: 0,
  unresolvedRecipients: 0,
  unsupportedTemplates: 0,
  dispatches: [],
})

export const createRuntimePetitionNotificationOperations = (input: {
  readonly runtime: MunicipalityDatabaseRuntime
  readonly source?: PetitionNotificationIntentSource
  readonly createStore?: (
    database: NodePgDatabase<typeof tenantSchema>,
    municipalityId: string,
  ) => PetitionNotificationRequestStore
}): PetitionNotificationOperations => {
  const source = input.source ?? createDrizzlePetitionNotificationIntentSource()

  const reconcileReadyMunicipality = async (
    municipality: ReadyMunicipality,
    now: Date,
  ): Promise<PetitionNotificationMunicipalityReconciliation> => {
    const enabled = municipality.enabledFeatures.some(
      ({ key }) => key === featureKey,
    )
    if (!enabled) {
      return emptyMunicipalityResult('feature-disabled', municipality.id)
    }

    return input.runtime.withTenantDatabase(municipality, async (database) => {
      const store = input.createStore
        ? input.createStore(database, municipality.id)
        : createDrizzleNotificationDeliveryRepository(database, {
            municipalityId: municipality.id,
          })
      const dispatches: PetitionNotificationDispatch[] = []
      let after: PetitionNotificationCursor | null = null
      let inspectedIntents = 0
      let deferredIntents = 0
      let unresolvedRecipients = 0
      let unsupportedTemplates = 0

      do {
        const page = await source.listDispatchable({
          database,
          municipalityId: municipality.id,
          now,
          after,
          limit: pageSize,
        })
        const result = await materializePetitionNotificationIntents({
          municipalityId: municipality.id,
          featureEnabled: true,
          intents: page.intents,
          now,
          store,
        })
        dispatches.push(...result.dispatches)
        inspectedIntents += result.inspectedIntents
        deferredIntents += result.deferredIntents
        unresolvedRecipients += result.unresolvedRecipients
        unsupportedTemplates += result.unsupportedTemplates
        if (
          after &&
          page.nextCursor &&
          after.id === page.nextCursor.id &&
          after.availableAt.getTime() === page.nextCursor.availableAt.getTime()
        ) {
          throw new Error('Petitions notification cursor did not advance.')
        }
        after = page.nextCursor
      } while (after)

      return {
        kind: 'reconciled',
        municipalityId: municipality.id,
        inspectedIntents,
        deferredIntents,
        unresolvedRecipients,
        unsupportedTemplates,
        dispatches,
      }
    })
  }

  const reconcileMunicipality: PetitionNotificationOperations['reconcileMunicipality'] =
    async ({ municipalityId, now }) => {
      const municipality =
        await input.runtime.resolveReadyMunicipalityById(municipalityId)
      return municipality
        ? reconcileReadyMunicipality(municipality, now)
        : emptyMunicipalityResult('missing', municipalityId)
    }

  return {
    reconcileMunicipality,
    reconcileFleet: async ({ now }) => {
      const results: PetitionNotificationMunicipalityReconciliation[] = []
      for (const municipality of await input.runtime.listReadyMunicipalities()) {
        results.push(await reconcileReadyMunicipality(municipality, now))
      }
      return {
        municipalitiesInspected: results.length,
        enabledMunicipalities: results.filter(
          ({ kind }) => kind === 'reconciled',
        ).length,
        disabledMunicipalities: results.filter(
          ({ kind }) => kind === 'feature-disabled',
        ).length,
        inspectedIntents: results.reduce(
          (total, result) => total + result.inspectedIntents,
          0,
        ),
        deferredIntents: results.reduce(
          (total, result) => total + result.deferredIntents,
          0,
        ),
        unresolvedRecipients: results.reduce(
          (total, result) => total + result.unresolvedRecipients,
          0,
        ),
        unsupportedTemplates: results.reduce(
          (total, result) => total + result.unsupportedTemplates,
          0,
        ),
        dispatches: results.flatMap(({ dispatches }) => dispatches),
      }
    },
  }
}
