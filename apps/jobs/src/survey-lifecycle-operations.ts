import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import type * as tenantSchema from '@dosvit/database/tenant-schema'
import {
  surveyLifecycleIntents,
  surveyNotificationIntents,
  surveySubmissions,
} from '@dosvit/database/tenant-schema'
import { surveyLifecycleNotificationSourceKey } from '@dosvit/survey/server'
import { and, asc, eq, gt, isNull, lte, or, type SQL } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import type {
  MunicipalityNotificationAudience,
  MunicipalityNotificationAudienceResolver,
} from './organization-notification-audience'

const featureKey = 'survey'
const pageSize = 200
const acknowledgementBatchSize = 100

export type SurveyLifecycleBoundary =
  typeof surveyLifecycleIntents.$inferSelect.boundary

export type SurveyLifecycleCursor = {
  readonly dueAt: Date
  readonly surveyId: string
  readonly boundary: SurveyLifecycleBoundary
  readonly revision: number
}

export type SurveyLifecycleCandidate = SurveyLifecycleCursor

export type SurveyLifecycleCandidatePage = {
  readonly candidates: readonly SurveyLifecycleCandidate[]
  readonly nextCursor: SurveyLifecycleCursor | null
}

export type SurveyLifecycleNotificationMaterialization = {
  readonly createdNotificationIntents: number
  /** Reserved for lifecycle policies that cannot be grounded locally. */
  readonly unsupportedRecipientPolicies: number
}

/**
 * The scheduler intentionally returns only routing and idempotency material.
 * Editorial Survey content must never enter Inngest step state or events.
 */
export type SurveyLifecycleTarget = {
  readonly municipalityId: string
  readonly recordId: string
  readonly boundary: SurveyLifecycleBoundary
  readonly dueAt: string
  readonly revision: number
}

export type SurveyLifecycleIntentSource = {
  listDue(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
    readonly now: Date
    readonly after: SurveyLifecycleCursor | null
    readonly limit: number
  }): Promise<SurveyLifecycleCandidatePage>
  materializeNotifications(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
    readonly candidates: readonly SurveyLifecycleCandidate[]
    readonly audience: MunicipalityNotificationAudience
  }): Promise<SurveyLifecycleNotificationMaterialization>
  markProcessed(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
    readonly candidates: readonly SurveyLifecycleCandidate[]
    readonly processedAt: Date
  }): Promise<number>
}

export type SurveyLifecycleMunicipalityReconciliation = {
  readonly kind: 'missing' | 'feature-disabled' | 'reconciled'
  readonly municipalityId: string
  readonly inspectedIntents: number
  readonly createdNotificationIntents: number
  readonly unsupportedRecipientPolicies: number
  readonly targets: readonly SurveyLifecycleTarget[]
}

export type SurveyLifecycleFleetReconciliation = {
  readonly municipalitiesInspected: number
  readonly enabledMunicipalities: number
  readonly disabledMunicipalities: number
  readonly missingMunicipalities: number
  readonly inspectedIntents: number
  readonly createdNotificationIntents: number
  readonly unsupportedRecipientPolicies: number
  readonly targets: readonly SurveyLifecycleTarget[]
}

export type SurveyLifecycleAcknowledgement = {
  readonly requestedIntents: number
  readonly acknowledgedIntents: number
  /** Intents skipped because their municipality disappeared or was disabled. */
  readonly skippedIntents: number
  readonly skippedMunicipalities: number
  /** Intents already processed or replaced by a newer intent revision. */
  readonly staleIntents: number
}

export type SurveyLifecycleOperations = {
  reconcileMunicipality(input: {
    readonly municipalityId: string
    readonly now: Date
  }): Promise<SurveyLifecycleMunicipalityReconciliation>
  reconcileFleet(input: {
    readonly now: Date
  }): Promise<SurveyLifecycleFleetReconciliation>
  acknowledge(input: {
    readonly targets: readonly SurveyLifecycleTarget[]
    readonly processedAt: Date
  }): Promise<SurveyLifecycleAcknowledgement>
}

export const selectSurveyLifecycleRecipientActorIds = (input: {
  readonly boundary: SurveyLifecycleBoundary
  readonly participantActorIds: readonly string[]
  readonly audience: MunicipalityNotificationAudience
}): readonly string[] =>
  [
    ...new Set(
      input.boundary === 'start'
        ? input.audience.activeMemberActorIds
        : [...input.participantActorIds, ...input.audience.moderatorActorIds],
    ),
  ].sort((left, right) => left.localeCompare(right))

export const createDrizzleSurveyLifecycleIntentSource = (options?: {
  readonly generateId?: () => string
}): SurveyLifecycleIntentSource => {
  const generateId = options?.generateId ?? (() => crypto.randomUUID())
  return {
    async listDue(input) {
      const conditions: SQL<unknown>[] = [
        isNull(surveyLifecycleIntents.processedAt),
        lte(surveyLifecycleIntents.dueAt, input.now),
      ]
      if (input.after) {
        conditions.push(
          or(
            gt(surveyLifecycleIntents.dueAt, input.after.dueAt),
            and(
              eq(surveyLifecycleIntents.dueAt, input.after.dueAt),
              gt(surveyLifecycleIntents.surveyId, input.after.surveyId),
            ),
            and(
              eq(surveyLifecycleIntents.dueAt, input.after.dueAt),
              eq(surveyLifecycleIntents.surveyId, input.after.surveyId),
              gt(surveyLifecycleIntents.boundary, input.after.boundary),
            ),
            and(
              eq(surveyLifecycleIntents.dueAt, input.after.dueAt),
              eq(surveyLifecycleIntents.surveyId, input.after.surveyId),
              eq(surveyLifecycleIntents.boundary, input.after.boundary),
              gt(surveyLifecycleIntents.revision, input.after.revision),
            ),
          ) as SQL<unknown>,
        )
      }

      const rows = await input.database
        .select({
          dueAt: surveyLifecycleIntents.dueAt,
          surveyId: surveyLifecycleIntents.surveyId,
          boundary: surveyLifecycleIntents.boundary,
          revision: surveyLifecycleIntents.revision,
        })
        .from(surveyLifecycleIntents)
        .where(and(...conditions))
        .orderBy(
          asc(surveyLifecycleIntents.dueAt),
          asc(surveyLifecycleIntents.surveyId),
          asc(surveyLifecycleIntents.boundary),
          asc(surveyLifecycleIntents.revision),
        )
        .limit(input.limit)

      const last = rows.at(-1)
      return {
        candidates: rows,
        nextCursor:
          rows.length === input.limit && last
            ? {
                dueAt: last.dueAt,
                surveyId: last.surveyId,
                boundary: last.boundary,
                revision: last.revision,
              }
            : null,
      }
    },

    async materializeNotifications(input) {
      return input.database.transaction(async (transaction) => {
        let createdNotificationIntents = 0
        const unsupportedRecipientPolicies = 0

        for (const candidate of input.candidates) {
          const [current] = await transaction
            .select({ surveyId: surveyLifecycleIntents.surveyId })
            .from(surveyLifecycleIntents)
            .where(
              and(
                eq(surveyLifecycleIntents.surveyId, candidate.surveyId),
                eq(surveyLifecycleIntents.boundary, candidate.boundary),
                eq(surveyLifecycleIntents.dueAt, candidate.dueAt),
                eq(surveyLifecycleIntents.revision, candidate.revision),
                isNull(surveyLifecycleIntents.processedAt),
              ),
            )
            .limit(1)
            .for('update')
          if (!current) continue

          const participantActorIds =
            candidate.boundary === 'finish'
              ? (
                  await transaction
                    .selectDistinct({ actorId: surveySubmissions.actorId })
                    .from(surveySubmissions)
                    .where(eq(surveySubmissions.surveyId, candidate.surveyId))
                    .orderBy(asc(surveySubmissions.actorId))
                ).map(({ actorId }) => actorId)
              : []
          const recipientActorIds = selectSurveyLifecycleRecipientActorIds({
            boundary: candidate.boundary,
            participantActorIds,
            audience: input.audience,
          })
          if (recipientActorIds.length === 0) continue

          const inserted = await transaction
            .insert(surveyNotificationIntents)
            .values(
              recipientActorIds.map((recipientActorId) => ({
                id: generateId(),
                sourceKey: surveyLifecycleNotificationSourceKey({
                  surveyId: candidate.surveyId,
                  boundary: candidate.boundary,
                  revision: candidate.revision,
                  recipientActorId,
                }),
                kind:
                  candidate.boundary === 'start'
                    ? ('opened' as const)
                    : ('finished' as const),
                surveyId: candidate.surveyId,
                commentId: null,
                recipientActorId,
                revision: candidate.revision,
                availableAt: candidate.dueAt,
                processedAt: null,
                createdAt: candidate.dueAt,
                updatedAt: candidate.dueAt,
              })),
            )
            .onConflictDoNothing({
              target: surveyNotificationIntents.sourceKey,
            })
            .returning({ id: surveyNotificationIntents.id })
          createdNotificationIntents += inserted.length
        }

        return {
          createdNotificationIntents,
          unsupportedRecipientPolicies,
        }
      })
    },

    async markProcessed(input) {
      if (input.candidates.length === 0) return 0
      const identityConditions = input.candidates.map((candidate) =>
        and(
          eq(surveyLifecycleIntents.surveyId, candidate.surveyId),
          eq(surveyLifecycleIntents.boundary, candidate.boundary),
          eq(surveyLifecycleIntents.dueAt, candidate.dueAt),
          eq(surveyLifecycleIntents.revision, candidate.revision),
        ),
      )
      const rows = await input.database
        .update(surveyLifecycleIntents)
        .set({
          processedAt: input.processedAt,
          updatedAt: input.processedAt,
        })
        .where(
          and(
            isNull(surveyLifecycleIntents.processedAt),
            or(...identityConditions),
          ),
        )
        .returning({ surveyId: surveyLifecycleIntents.surveyId })
      return rows.length
    },
  }
}

const emptyMunicipalityResult = (
  kind: 'missing' | 'feature-disabled',
  municipalityId: string,
): SurveyLifecycleMunicipalityReconciliation => ({
  kind,
  municipalityId,
  inspectedIntents: 0,
  createdNotificationIntents: 0,
  unsupportedRecipientPolicies: 0,
  targets: [],
})

const hasFeature = (municipality: ReadyMunicipality): boolean =>
  municipality.enabledFeatures.some(({ key }) => key === featureKey)

const sameCursor = (
  left: SurveyLifecycleCursor,
  right: SurveyLifecycleCursor,
): boolean =>
  left.dueAt.getTime() === right.dueAt.getTime() &&
  left.surveyId === right.surveyId &&
  left.boundary === right.boundary &&
  left.revision === right.revision

export const createRuntimeSurveyLifecycleOperations = (input: {
  readonly runtime: MunicipalityDatabaseRuntime
  readonly source?: SurveyLifecycleIntentSource
  readonly audienceResolver?: MunicipalityNotificationAudienceResolver
}): SurveyLifecycleOperations => {
  const source = input.source ?? createDrizzleSurveyLifecycleIntentSource()

  const reconcileMunicipality: SurveyLifecycleOperations['reconcileMunicipality'] =
    async ({ municipalityId, now }) => {
      // A fleet snapshot is only a hint. Resolve immediately before opening the
      // tenant database so removed municipalities and disabled features are safe.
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
          const targets: SurveyLifecycleTarget[] = []
          let createdNotificationIntents = 0
          let unsupportedRecipientPolicies = 0
          let after: SurveyLifecycleCursor | null = null
          let audience: MunicipalityNotificationAudience | undefined

          do {
            const page = await source.listDue({
              database,
              now,
              after,
              limit: pageSize,
            })
            if (page.candidates.length > 0 && !audience) {
              if (!input.audienceResolver) {
                throw new Error(
                  'Survey lifecycle notifications require the Logto organization audience resolver.',
                )
              }
              audience = await input.audienceResolver.resolve({
                database,
                municipality,
                observedAt: now,
              })
            }
            const notifications = await source.materializeNotifications({
              database,
              candidates: page.candidates,
              audience: audience ?? {
                activeMemberActorIds: [],
                moderatorActorIds: [],
              },
            })
            createdNotificationIntents +=
              notifications.createdNotificationIntents
            unsupportedRecipientPolicies +=
              notifications.unsupportedRecipientPolicies
            targets.push(
              ...page.candidates.map((candidate) => ({
                municipalityId: municipality.id,
                recordId: candidate.surveyId,
                boundary: candidate.boundary,
                dueAt: candidate.dueAt.toISOString(),
                revision: candidate.revision,
              })),
            )
            if (
              after &&
              page.nextCursor &&
              sameCursor(after, page.nextCursor)
            ) {
              throw new Error('Survey lifecycle cursor did not advance.')
            }
            after = page.nextCursor
          } while (after)

          return {
            kind: 'reconciled',
            municipalityId: municipality.id,
            inspectedIntents: targets.length,
            createdNotificationIntents,
            unsupportedRecipientPolicies,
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
      const results: SurveyLifecycleMunicipalityReconciliation[] = []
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
        createdNotificationIntents: results.reduce(
          (total, result) => total + result.createdNotificationIntents,
          0,
        ),
        unsupportedRecipientPolicies: results.reduce(
          (total, result) => total + result.unsupportedRecipientPolicies,
          0,
        ),
        targets: results.flatMap(({ targets }) => targets),
      }
    },

    async acknowledge({ targets, processedAt }) {
      const targetsByMunicipality = new Map<string, SurveyLifecycleTarget[]>()
      for (const target of targets) {
        const municipalityTargets =
          targetsByMunicipality.get(target.municipalityId) ?? []
        municipalityTargets.push(target)
        targetsByMunicipality.set(target.municipalityId, municipalityTargets)
      }

      let acknowledged = 0
      let attempted = 0
      let skippedIntents = 0
      let skippedMunicipalities = 0
      for (const [municipalityId, municipalityTargets] of [
        ...targetsByMunicipality,
      ].sort(([left], [right]) => left.localeCompare(right))) {
        // Re-resolve and recheck again after event publication. A disabled
        // feature keeps its intent pending for a later repair run.
        const municipality =
          await input.runtime.resolveReadyMunicipalityById(municipalityId)
        if (!municipality || !hasFeature(municipality)) {
          skippedIntents += municipalityTargets.length
          skippedMunicipalities += 1
          continue
        }
        attempted += municipalityTargets.length

        acknowledged += await input.runtime.withTenantDatabase(
          municipality,
          async (database) => {
            let municipalityAcknowledged = 0
            for (
              let offset = 0;
              offset < municipalityTargets.length;
              offset += acknowledgementBatchSize
            ) {
              municipalityAcknowledged += await source.markProcessed({
                database,
                candidates: municipalityTargets
                  .slice(offset, offset + acknowledgementBatchSize)
                  .map((target) => ({
                    surveyId: target.recordId,
                    boundary: target.boundary,
                    dueAt: new Date(target.dueAt),
                    revision: target.revision,
                  })),
                processedAt,
              })
            }
            return municipalityAcknowledged
          },
        )
      }
      return {
        requestedIntents: targets.length,
        acknowledgedIntents: acknowledged,
        skippedIntents,
        skippedMunicipalities,
        staleIntents: attempted - acknowledged,
      }
    },
  }
}
