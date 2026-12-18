import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import type * as tenantSchema from '@dosvit/database/tenant-schema'
import {
  notificationRequests,
  surveyNotificationIntents,
  surveys,
  tenantActors,
} from '@dosvit/database/tenant-schema'
import { createDrizzleNotificationDeliveryRepository } from '@dosvit/notification-delivery/drizzle-repository'
import {
  materializeSurveyNotificationIntents,
  type SurveyNotificationAcknowledgementTarget,
  type SurveyNotificationDispatch,
  type SurveyNotificationMaterializationIntent,
  type SurveyNotificationRequestStore,
} from '@dosvit/survey/server'
import { and, asc, eq, gt, isNull, lte, or, type SQL } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

const featureKey = 'survey'
const pageSize = 200
const acknowledgementBatchSize = 100

export type SurveyNotificationCursor = {
  readonly availableAt: Date
  readonly id: string
}

export type SurveyNotificationIntentPage = {
  readonly intents: readonly SurveyNotificationMaterializationIntent[]
  readonly nextCursor: SurveyNotificationCursor | null
}

export type SurveyNotificationIntentSource = {
  listDispatchable(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
    readonly now: Date
    readonly after: SurveyNotificationCursor | null
    readonly limit: number
  }): Promise<SurveyNotificationIntentPage>
  markProcessed(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
    readonly targets: readonly SurveyNotificationAcknowledgementTarget[]
    readonly processedAt: Date
  }): Promise<number>
}

export type SurveyNotificationTarget =
  SurveyNotificationAcknowledgementTarget & {
    readonly municipalityId: string
  }

export type SurveyNotificationMunicipalityReconciliation = {
  readonly kind: 'missing' | 'feature-disabled' | 'reconciled'
  readonly municipalityId: string
  readonly inspectedIntents: number
  readonly deferredIntents: number
  readonly unresolvedRecipients: number
  readonly unsupportedTemplates: number
  readonly terminalRequests: number
  readonly dispatches: readonly SurveyNotificationDispatch[]
  readonly targets: readonly SurveyNotificationTarget[]
}

export type SurveyNotificationFleetReconciliation = {
  readonly municipalitiesInspected: number
  readonly enabledMunicipalities: number
  readonly disabledMunicipalities: number
  readonly missingMunicipalities: number
  readonly inspectedIntents: number
  readonly deferredIntents: number
  readonly unresolvedRecipients: number
  readonly unsupportedTemplates: number
  readonly terminalRequests: number
  readonly dispatches: readonly SurveyNotificationDispatch[]
  readonly targets: readonly SurveyNotificationTarget[]
}

export type SurveyNotificationAcknowledgement = {
  readonly requestedIntents: number
  readonly acknowledgedIntents: number
  readonly skippedIntents: number
  readonly skippedMunicipalities: number
  readonly staleIntents: number
}

export type SurveyNotificationOperations = {
  reconcileMunicipality(input: {
    readonly municipalityId: string
    readonly now: Date
  }): Promise<SurveyNotificationMunicipalityReconciliation>
  reconcileFleet(input: {
    readonly now: Date
  }): Promise<SurveyNotificationFleetReconciliation>
  acknowledge(input: {
    readonly targets: readonly SurveyNotificationTarget[]
    readonly processedAt: Date
  }): Promise<SurveyNotificationAcknowledgement>
}

export const createDrizzleSurveyNotificationIntentSource =
  (): SurveyNotificationIntentSource => ({
    async listDispatchable(input) {
      const conditions: SQL<unknown>[] = [
        isNull(surveyNotificationIntents.processedAt),
        lte(surveyNotificationIntents.availableAt, input.now),
      ]
      if (input.after) {
        conditions.push(
          or(
            gt(surveyNotificationIntents.availableAt, input.after.availableAt),
            and(
              eq(
                surveyNotificationIntents.availableAt,
                input.after.availableAt,
              ),
              gt(surveyNotificationIntents.id, input.after.id),
            ),
          ) as SQL<unknown>,
        )
      }

      const rows = await input.database
        .select({
          id: surveyNotificationIntents.id,
          revision: surveyNotificationIntents.revision,
          kind: surveyNotificationIntents.kind,
          surveyId: surveyNotificationIntents.surveyId,
          surveyTitle: surveys.title,
          recipientEmail: tenantActors.email,
          recipientDisplayName: tenantActors.displayName,
          existingRequestState: notificationRequests.state,
          availableAt: surveyNotificationIntents.availableAt,
          createdAt: surveyNotificationIntents.createdAt,
        })
        .from(surveyNotificationIntents)
        .innerJoin(surveys, eq(surveys.id, surveyNotificationIntents.surveyId))
        .leftJoin(
          tenantActors,
          eq(tenantActors.id, surveyNotificationIntents.recipientActorId),
        )
        .leftJoin(
          notificationRequests,
          and(
            eq(notificationRequests.id, surveyNotificationIntents.id),
            eq(notificationRequests.featureKey, featureKey),
          ),
        )
        .where(and(...conditions))
        .orderBy(
          asc(surveyNotificationIntents.availableAt),
          asc(surveyNotificationIntents.id),
        )
        .limit(input.limit)

      const last = rows.at(-1)
      return {
        intents: rows.map((row) => ({
          id: row.id,
          revision: row.revision,
          kind: row.kind,
          surveyId: row.surveyId,
          surveyTitle: row.surveyTitle,
          recipient:
            row.recipientEmail === null
              ? null
              : {
                  email: row.recipientEmail,
                  displayName: row.recipientDisplayName,
                },
          existingRequestState: row.existingRequestState,
          availableAt: row.availableAt,
          createdAt: row.createdAt,
        })),
        nextCursor:
          rows.length === input.limit && last
            ? { availableAt: last.availableAt, id: last.id }
            : null,
      }
    },

    async markProcessed(input) {
      if (input.targets.length === 0) return 0
      const identities = input.targets.map((target) =>
        and(
          eq(surveyNotificationIntents.id, target.id),
          eq(surveyNotificationIntents.revision, target.revision),
        ),
      )
      const rows = await input.database
        .update(surveyNotificationIntents)
        .set({ processedAt: input.processedAt, updatedAt: input.processedAt })
        .where(
          and(isNull(surveyNotificationIntents.processedAt), or(...identities)),
        )
        .returning({ id: surveyNotificationIntents.id })
      return rows.length
    },
  })

const hasFeature = (municipality: ReadyMunicipality): boolean =>
  municipality.enabledFeatures.some(({ key }) => key === featureKey)

const emptyMunicipalityResult = (
  kind: 'missing' | 'feature-disabled',
  municipalityId: string,
): SurveyNotificationMunicipalityReconciliation => ({
  kind,
  municipalityId,
  inspectedIntents: 0,
  deferredIntents: 0,
  unresolvedRecipients: 0,
  unsupportedTemplates: 0,
  terminalRequests: 0,
  dispatches: [],
  targets: [],
})

const sameCursor = (
  left: SurveyNotificationCursor,
  right: SurveyNotificationCursor,
): boolean =>
  left.availableAt.getTime() === right.availableAt.getTime() &&
  left.id === right.id

export const createRuntimeSurveyNotificationOperations = (input: {
  readonly runtime: MunicipalityDatabaseRuntime
  readonly source?: SurveyNotificationIntentSource
  readonly createStore?: (
    database: NodePgDatabase<typeof tenantSchema>,
    municipalityId: string,
  ) => SurveyNotificationRequestStore
}): SurveyNotificationOperations => {
  const source = input.source ?? createDrizzleSurveyNotificationIntentSource()

  const reconcileMunicipality: SurveyNotificationOperations['reconcileMunicipality'] =
    async ({ municipalityId, now }) => {
      const municipality =
        await input.runtime.resolveReadyMunicipalityById(municipalityId)
      if (!municipality)
        return emptyMunicipalityResult('missing', municipalityId)
      if (!hasFeature(municipality)) {
        return emptyMunicipalityResult('feature-disabled', municipality.id)
      }

      return input.runtime.withTenantDatabase(
        municipality,
        async (database) => {
          const store = input.createStore
            ? input.createStore(database, municipality.id)
            : createDrizzleNotificationDeliveryRepository(database, {
                municipalityId: municipality.id,
              })
          const dispatches: SurveyNotificationDispatch[] = []
          const targets: SurveyNotificationTarget[] = []
          let after: SurveyNotificationCursor | null = null
          let inspectedIntents = 0
          let deferredIntents = 0
          let unresolvedRecipients = 0
          let unsupportedTemplates = 0
          let terminalRequests = 0

          do {
            const page = await source.listDispatchable({
              database,
              now,
              after,
              limit: pageSize,
            })
            const result = await materializeSurveyNotificationIntents({
              municipalityId: municipality.id,
              featureEnabled: true,
              intents: page.intents,
              now,
              store,
            })
            dispatches.push(...result.dispatches)
            targets.push(
              ...result.acknowledgementTargets.map((target) => ({
                ...target,
                municipalityId: municipality.id,
              })),
            )
            inspectedIntents += result.inspectedIntents
            deferredIntents += result.deferredIntents
            unresolvedRecipients += result.unresolvedRecipients
            unsupportedTemplates += result.unsupportedTemplates
            terminalRequests += result.terminalRequests
            if (
              after &&
              page.nextCursor &&
              sameCursor(after, page.nextCursor)
            ) {
              throw new Error('Survey notification cursor did not advance.')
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
            terminalRequests,
            dispatches,
            targets,
          }
        },
      )
    }

  return {
    reconcileMunicipality,

    async reconcileFleet({ now }) {
      const municipalityIds = (await input.runtime.listReadyMunicipalities())
        .map(({ id }) => id)
        .sort((left, right) => left.localeCompare(right))
      const results: SurveyNotificationMunicipalityReconciliation[] = []
      for (const municipalityId of municipalityIds) {
        results.push(await reconcileMunicipality({ municipalityId, now }))
      }

      return {
        municipalitiesInspected: results.length,
        enabledMunicipalities: results.filter(
          ({ kind }) => kind === 'reconciled',
        ).length,
        disabledMunicipalities: results.filter(
          ({ kind }) => kind === 'feature-disabled',
        ).length,
        missingMunicipalities: results.filter(({ kind }) => kind === 'missing')
          .length,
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
        terminalRequests: results.reduce(
          (total, result) => total + result.terminalRequests,
          0,
        ),
        dispatches: results.flatMap(({ dispatches }) => dispatches),
        targets: results.flatMap(({ targets }) => targets),
      }
    },

    async acknowledge({ targets, processedAt }) {
      const grouped = new Map<string, SurveyNotificationTarget[]>()
      for (const target of targets) {
        const values = grouped.get(target.municipalityId) ?? []
        values.push(target)
        grouped.set(target.municipalityId, values)
      }

      let acknowledgedIntents = 0
      let attemptedIntents = 0
      let skippedIntents = 0
      let skippedMunicipalities = 0
      for (const [municipalityId, municipalityTargets] of [...grouped].sort(
        ([left], [right]) => left.localeCompare(right),
      )) {
        const municipality =
          await input.runtime.resolveReadyMunicipalityById(municipalityId)
        if (!municipality || !hasFeature(municipality)) {
          skippedIntents += municipalityTargets.length
          skippedMunicipalities += 1
          continue
        }
        attemptedIntents += municipalityTargets.length
        acknowledgedIntents += await input.runtime.withTenantDatabase(
          municipality,
          async (database) => {
            let acknowledged = 0
            for (
              let offset = 0;
              offset < municipalityTargets.length;
              offset += acknowledgementBatchSize
            ) {
              acknowledged += await source.markProcessed({
                database,
                targets: municipalityTargets
                  .slice(offset, offset + acknowledgementBatchSize)
                  .map(({ id, revision }) => ({ id, revision })),
                processedAt,
              })
            }
            return acknowledged
          },
        )
      }

      return {
        requestedIntents: targets.length,
        acknowledgedIntents,
        skippedIntents,
        skippedMunicipalities,
        staleIntents: attemptedIntents - acknowledgedIntents,
      }
    },
  }
}
