import type {
  AppealsNotificationDispatch,
  AppealsNotificationMaterializationIntent,
  AppealsNotificationRequestStore,
} from '@dosvit/appeals/server'
import {
  appealsNotificationDetailPath,
  materializeAppealsNotificationIntents,
} from '@dosvit/appeals/server'
import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import type * as tenantSchema from '@dosvit/database/tenant-schema'
import {
  appealNotificationDeliveries,
  appeals,
  notificationRequests,
} from '@dosvit/database/tenant-schema'
import { createDrizzleNotificationDeliveryRepository } from '@dosvit/notification-delivery/drizzle-repository'
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  lte,
  ne,
  or,
  type SQL,
} from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

const featureKey = 'appeals'
const pageSize = 200

export type AppealsNotificationCursor = {
  readonly availableAt: Date
  readonly id: string
}

export type AppealsNotificationIntentPage = {
  readonly intents: readonly AppealsNotificationMaterializationIntent[]
  readonly nextCursor: AppealsNotificationCursor | null
}

export type AppealsNotificationOutcomeReconciliation = {
  readonly delivered: number
  readonly failed: number
  readonly cancelled: number
}

export type AppealsNotificationIntentSource = {
  reconcileOutcomes(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
  }): Promise<AppealsNotificationOutcomeReconciliation>
  listDispatchable(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
    readonly now: Date
    readonly after: AppealsNotificationCursor | null
    readonly limit: number
  }): Promise<AppealsNotificationIntentPage>
}

export type AppealsNotificationMunicipalityReconciliation = {
  readonly kind: 'missing' | 'feature-disabled' | 'reconciled'
  readonly municipalityId: string
  readonly deliveredNotifications: number
  readonly failedNotifications: number
  readonly cancelledNotifications: number
  readonly inspectedIntents: number
  readonly deferredIntents: number
  readonly unresolvedRecipients: number
  readonly unsupportedTemplates: number
  readonly retriedRequests: number
  readonly dispatches: readonly AppealsNotificationDispatch[]
}

export type AppealsNotificationFleetReconciliation = {
  readonly municipalitiesInspected: number
  readonly enabledMunicipalities: number
  readonly disabledMunicipalities: number
  readonly deliveredNotifications: number
  readonly failedNotifications: number
  readonly cancelledNotifications: number
  readonly inspectedIntents: number
  readonly deferredIntents: number
  readonly unresolvedRecipients: number
  readonly unsupportedTemplates: number
  readonly retriedRequests: number
  readonly dispatches: readonly AppealsNotificationDispatch[]
}

export type AppealsNotificationOperations = {
  reconcileMunicipality(input: {
    readonly municipalityId: string
    readonly now: Date
  }): Promise<AppealsNotificationMunicipalityReconciliation>
  reconcileFleet(input: {
    readonly now: Date
  }): Promise<AppealsNotificationFleetReconciliation>
}

export const createDrizzleAppealsNotificationIntentSource =
  (): AppealsNotificationIntentSource => ({
    async reconcileOutcomes(input) {
      return input.database.transaction(async (transaction) => {
        const rows = await transaction
          .select({
            deliveryId: appealNotificationDeliveries.id,
            deliveryState: appealNotificationDeliveries.state,
            deliveryUpdatedAt: appealNotificationDeliveries.updatedAt,
            requestState: notificationRequests.state,
            requestAttemptCount: notificationRequests.attemptCount,
            requestDeliveredAt: notificationRequests.deliveredAt,
            requestLastErrorCode: notificationRequests.lastErrorCode,
            requestUpdatedAt: notificationRequests.updatedAt,
          })
          .from(appealNotificationDeliveries)
          .innerJoin(
            notificationRequests,
            and(
              eq(notificationRequests.id, appealNotificationDeliveries.id),
              eq(notificationRequests.featureKey, featureKey),
            ),
          )
          .where(
            or(
              and(
                eq(notificationRequests.state, 'delivered'),
                or(
                  ne(appealNotificationDeliveries.state, 'delivered'),
                  lt(
                    appealNotificationDeliveries.updatedAt,
                    notificationRequests.updatedAt,
                  ),
                ),
              ),
              and(
                inArray(notificationRequests.state, ['failed', 'suppressed']),
                or(
                  ne(appealNotificationDeliveries.state, 'failed'),
                  lt(
                    appealNotificationDeliveries.updatedAt,
                    notificationRequests.updatedAt,
                  ),
                ),
              ),
              and(
                eq(notificationRequests.state, 'cancelled'),
                or(
                  ne(appealNotificationDeliveries.state, 'cancelled'),
                  lt(
                    appealNotificationDeliveries.updatedAt,
                    notificationRequests.updatedAt,
                  ),
                ),
              ),
            ),
          )
          .orderBy(asc(appealNotificationDeliveries.id))
          .limit(500)

        let delivered = 0
        let failed = 0
        let cancelled = 0
        for (const row of rows) {
          const targetState =
            row.requestState === 'delivered'
              ? 'delivered'
              : row.requestState === 'cancelled'
                ? 'cancelled'
                : 'failed'
          if (targetState === 'delivered' && !row.requestDeliveredAt) {
            throw new Error(
              `Delivered notification request ${row.deliveryId} has no receipt timestamp.`,
            )
          }
          const lastErrorCode =
            targetState === 'delivered'
              ? null
              : (row.requestLastErrorCode ??
                (row.requestState === 'suppressed'
                  ? 'recipient-suppressed'
                  : row.requestState === 'cancelled'
                    ? null
                    : 'notification-delivery-failed'))
          const [updated] = await transaction
            .update(appealNotificationDeliveries)
            .set({
              state: targetState,
              attemptCount: row.requestAttemptCount,
              nextAttemptAt: null,
              deliveredAt:
                targetState === 'delivered' ? row.requestDeliveredAt : null,
              lastErrorCode,
              updatedAt: row.requestUpdatedAt,
            })
            .where(
              and(
                eq(appealNotificationDeliveries.id, row.deliveryId),
                lte(
                  appealNotificationDeliveries.updatedAt,
                  row.requestUpdatedAt,
                ),
              ),
            )
            .returning({ id: appealNotificationDeliveries.id })
          if (!updated) continue
          if (targetState === 'delivered') delivered += 1
          else if (targetState === 'cancelled') cancelled += 1
          else failed += 1
        }

        return { delivered, failed, cancelled }
      })
    },

    async listDispatchable(input) {
      const conditions: SQL<unknown>[] = [
        eq(appealNotificationDeliveries.state, 'pending'),
        lte(appealNotificationDeliveries.nextAttemptAt, input.now),
        or(
          isNull(notificationRequests.id),
          inArray(notificationRequests.state, ['pending', 'processing']),
          and(
            inArray(notificationRequests.state, [
              'failed',
              'cancelled',
              'suppressed',
            ]),
            gt(
              appealNotificationDeliveries.updatedAt,
              notificationRequests.updatedAt,
            ),
          ),
        ) as SQL<unknown>,
      ]
      if (input.after) {
        conditions.push(
          or(
            gt(
              appealNotificationDeliveries.nextAttemptAt,
              input.after.availableAt,
            ),
            and(
              eq(
                appealNotificationDeliveries.nextAttemptAt,
                input.after.availableAt,
              ),
              gt(appealNotificationDeliveries.id, input.after.id),
            ),
          ) as SQL<unknown>,
        )
      }

      const rows = await input.database
        .select({
          id: appealNotificationDeliveries.id,
          appealId: appeals.id,
          appealNumber: appeals.number,
          templateKey: appealNotificationDeliveries.templateKey,
          existingRequestId: notificationRequests.id,
          existingRequestState: notificationRequests.state,
          recipientEmail: appeals.authorEmail,
          recipientDisplayName: appeals.authorDisplayName,
          availableAt: appealNotificationDeliveries.nextAttemptAt,
          createdAt: appealNotificationDeliveries.createdAt,
        })
        .from(appealNotificationDeliveries)
        .innerJoin(
          appeals,
          eq(appeals.id, appealNotificationDeliveries.appealId),
        )
        .leftJoin(
          notificationRequests,
          and(
            eq(notificationRequests.id, appealNotificationDeliveries.id),
            eq(notificationRequests.featureKey, featureKey),
          ),
        )
        .where(and(...conditions))
        .orderBy(
          asc(appealNotificationDeliveries.nextAttemptAt),
          asc(appealNotificationDeliveries.id),
        )
        .limit(input.limit)

      const intents = rows.map((row) => {
        if (!row.availableAt) {
          throw new Error(
            `Pending Appeal notification ${row.id} has no next attempt timestamp.`,
          )
        }
        return {
          id: row.id,
          appealId: row.appealId,
          appealNumber: row.appealNumber,
          templateKey: row.templateKey,
          existingRequestId: row.existingRequestId,
          existingRequestState: row.existingRequestState,
          recipient:
            row.existingRequestId || !row.recipientEmail
              ? null
              : {
                  email: row.recipientEmail,
                  displayName: row.recipientDisplayName,
                },
          detailPath: appealsNotificationDetailPath(row.appealId),
          availableAt: row.availableAt,
          createdAt: row.createdAt,
        } satisfies AppealsNotificationMaterializationIntent
      })
      const last = intents.at(-1)
      return {
        intents,
        nextCursor:
          intents.length === input.limit && last
            ? { availableAt: last.availableAt, id: last.id }
            : null,
      }
    },
  })

const emptyMunicipalityResult = (
  kind: 'missing' | 'feature-disabled',
  municipalityId: string,
): AppealsNotificationMunicipalityReconciliation => ({
  kind,
  municipalityId,
  deliveredNotifications: 0,
  failedNotifications: 0,
  cancelledNotifications: 0,
  inspectedIntents: 0,
  deferredIntents: 0,
  unresolvedRecipients: 0,
  unsupportedTemplates: 0,
  retriedRequests: 0,
  dispatches: [],
})

export const createRuntimeAppealsNotificationOperations = (input: {
  readonly runtime: MunicipalityDatabaseRuntime
  readonly source?: AppealsNotificationIntentSource
  readonly createStore?: (
    database: NodePgDatabase<typeof tenantSchema>,
    municipalityId: string,
  ) => AppealsNotificationRequestStore
}): AppealsNotificationOperations => {
  const source = input.source ?? createDrizzleAppealsNotificationIntentSource()

  const reconcileReadyMunicipality = async (
    municipality: ReadyMunicipality,
    now: Date,
  ): Promise<AppealsNotificationMunicipalityReconciliation> => {
    const enabled = municipality.enabledFeatures.some(
      ({ key }) => key === featureKey,
    )
    if (!enabled) {
      return emptyMunicipalityResult('feature-disabled', municipality.id)
    }

    return input.runtime.withTenantDatabase(municipality, async (database) => {
      const outcomes = await source.reconcileOutcomes({ database })
      const store = input.createStore
        ? input.createStore(database, municipality.id)
        : createDrizzleNotificationDeliveryRepository(database, {
            municipalityId: municipality.id,
          })
      const dispatches: AppealsNotificationDispatch[] = []
      let after: AppealsNotificationCursor | null = null
      let inspectedIntents = 0
      let deferredIntents = 0
      let unresolvedRecipients = 0
      let unsupportedTemplates = 0
      let retriedRequests = 0

      do {
        const page = await source.listDispatchable({
          database,
          now,
          after,
          limit: pageSize,
        })
        const result = await materializeAppealsNotificationIntents({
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
        retriedRequests += result.retriedRequests
        if (
          after &&
          page.nextCursor &&
          after.id === page.nextCursor.id &&
          after.availableAt.getTime() === page.nextCursor.availableAt.getTime()
        ) {
          throw new Error('Appeals notification cursor did not advance.')
        }
        after = page.nextCursor
      } while (after)

      return {
        kind: 'reconciled',
        municipalityId: municipality.id,
        deliveredNotifications: outcomes.delivered,
        failedNotifications: outcomes.failed,
        cancelledNotifications: outcomes.cancelled,
        inspectedIntents,
        deferredIntents,
        unresolvedRecipients,
        unsupportedTemplates,
        retriedRequests,
        dispatches,
      }
    })
  }

  const reconcileMunicipality: AppealsNotificationOperations['reconcileMunicipality'] =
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
      const results: AppealsNotificationMunicipalityReconciliation[] = []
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
        deliveredNotifications: results.reduce(
          (total, result) => total + result.deliveredNotifications,
          0,
        ),
        failedNotifications: results.reduce(
          (total, result) => total + result.failedNotifications,
          0,
        ),
        cancelledNotifications: results.reduce(
          (total, result) => total + result.cancelledNotifications,
          0,
        ),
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
        retriedRequests: results.reduce(
          (total, result) => total + result.retriedRequests,
          0,
        ),
        dispatches: results.flatMap(({ dispatches }) => dispatches),
      }
    },
  }
}
