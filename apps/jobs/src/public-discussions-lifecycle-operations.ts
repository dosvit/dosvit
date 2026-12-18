import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import type * as tenantSchema from '@dosvit/database/tenant-schema'
import {
  publicDiscussionActLifecycleIntents,
  publicDiscussionActReactions,
  publicDiscussionCommentReactions,
  publicDiscussionComments,
  publicDiscussionConsultationLifecycleIntents,
  publicDiscussionNotificationIntents,
  publicDiscussionSectionReactions,
  publicDiscussionSections,
} from '@dosvit/database/tenant-schema'
import { publicDiscussionsLifecycleNotificationSourceKey } from '@dosvit/public-discussions/server'
import { and, asc, eq, gt, isNull, lte, or, type SQL } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import type {
  MunicipalityNotificationAudience,
  MunicipalityNotificationAudienceResolver,
} from './organization-notification-audience'

const featureKey = 'public-discussions'
const pageSize = 200
const acknowledgementBatchSize = 100

export type PublicDiscussionActLifecycleBoundary =
  typeof publicDiscussionActLifecycleIntents.$inferSelect.boundary

export type PublicDiscussionActLifecycleCursor = {
  readonly dueAt: Date
  readonly actId: string
  readonly boundary: PublicDiscussionActLifecycleBoundary
  readonly revision: number
}

export type PublicDiscussionConsultationLifecycleCursor = {
  readonly dueAt: Date
  readonly consultationId: string
  readonly revision: number
}

export type PublicDiscussionActLifecycleCandidate =
  PublicDiscussionActLifecycleCursor
export type PublicDiscussionConsultationLifecycleCandidate =
  PublicDiscussionConsultationLifecycleCursor

export type PublicDiscussionActLifecycleCandidatePage = {
  readonly candidates: readonly PublicDiscussionActLifecycleCandidate[]
  readonly nextCursor: PublicDiscussionActLifecycleCursor | null
}

export type PublicDiscussionConsultationLifecycleCandidatePage = {
  readonly candidates: readonly PublicDiscussionConsultationLifecycleCandidate[]
  readonly nextCursor: PublicDiscussionConsultationLifecycleCursor | null
}

export type PublicDiscussionsLifecycleNotificationMaterialization = {
  readonly createdNotificationIntents: number
  /** Optional consultation reminder policies not represented by the feature. */
  readonly unsupportedRecipientPolicies: number
}

/** Privacy-safe routing and idempotency material persisted in Inngest steps. */
type PublicDiscussionsLifecycleTargetBase = {
  readonly municipalityId: string
  readonly recordId: string
  readonly dueAt: string
  readonly revision: number
}

export type PublicDiscussionsLifecycleTarget =
  PublicDiscussionsLifecycleTargetBase &
    (
      | {
          readonly kind: 'act'
          readonly boundary: PublicDiscussionActLifecycleBoundary
        }
      | { readonly kind: 'consultation'; readonly boundary: 'start' }
    )

export type PublicDiscussionsLifecycleIntentSource = {
  listDueActs(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
    readonly now: Date
    readonly after: PublicDiscussionActLifecycleCursor | null
    readonly limit: number
  }): Promise<PublicDiscussionActLifecycleCandidatePage>
  listDueConsultations(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
    readonly now: Date
    readonly after: PublicDiscussionConsultationLifecycleCursor | null
    readonly limit: number
  }): Promise<PublicDiscussionConsultationLifecycleCandidatePage>
  materializeNotifications(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
    readonly acts: readonly PublicDiscussionActLifecycleCandidate[]
    readonly consultations: readonly PublicDiscussionConsultationLifecycleCandidate[]
    readonly audience: MunicipalityNotificationAudience
  }): Promise<PublicDiscussionsLifecycleNotificationMaterialization>
  markActsProcessed(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
    readonly candidates: readonly PublicDiscussionActLifecycleCandidate[]
    readonly processedAt: Date
  }): Promise<number>
  markConsultationsProcessed(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
    readonly candidates: readonly PublicDiscussionConsultationLifecycleCandidate[]
    readonly processedAt: Date
  }): Promise<number>
}

export type PublicDiscussionsLifecycleMunicipalityReconciliation = {
  readonly kind: 'missing' | 'feature-disabled' | 'reconciled'
  readonly municipalityId: string
  readonly inspectedIntents: number
  readonly createdNotificationIntents: number
  readonly unsupportedRecipientPolicies: number
  readonly targets: readonly PublicDiscussionsLifecycleTarget[]
}

export type PublicDiscussionsLifecycleFleetReconciliation = {
  readonly municipalitiesInspected: number
  readonly enabledMunicipalities: number
  readonly disabledMunicipalities: number
  readonly missingMunicipalities: number
  readonly inspectedIntents: number
  readonly createdNotificationIntents: number
  readonly unsupportedRecipientPolicies: number
  readonly targets: readonly PublicDiscussionsLifecycleTarget[]
}

export type PublicDiscussionsLifecycleAcknowledgement = {
  readonly requestedIntents: number
  readonly acknowledgedIntents: number
  readonly skippedIntents: number
  readonly skippedMunicipalities: number
  readonly staleIntents: number
}

export type PublicDiscussionsLifecycleOperations = {
  reconcileMunicipality(input: {
    readonly municipalityId: string
    readonly now: Date
  }): Promise<PublicDiscussionsLifecycleMunicipalityReconciliation>
  reconcileFleet(input: {
    readonly now: Date
  }): Promise<PublicDiscussionsLifecycleFleetReconciliation>
  acknowledge(input: {
    readonly targets: readonly PublicDiscussionsLifecycleTarget[]
    readonly processedAt: Date
  }): Promise<PublicDiscussionsLifecycleAcknowledgement>
}

export const selectPublicDiscussionsLifecycleRecipientActorIds = (input: {
  readonly boundary: PublicDiscussionActLifecycleBoundary
  readonly participantActorIds: readonly string[]
  readonly audience: MunicipalityNotificationAudience
}): readonly string[] =>
  [
    ...new Set(
      input.boundary === 'open'
        ? input.audience.activeMemberActorIds
        : [...input.participantActorIds, ...input.audience.moderatorActorIds],
    ),
  ].sort((left, right) => left.localeCompare(right))

export const createDrizzlePublicDiscussionsLifecycleIntentSource = (options?: {
  readonly generateId?: () => string
}): PublicDiscussionsLifecycleIntentSource => {
  const generateId = options?.generateId ?? (() => crypto.randomUUID())
  return {
    async listDueActs(input) {
      const conditions: SQL<unknown>[] = [
        isNull(publicDiscussionActLifecycleIntents.processedAt),
        lte(publicDiscussionActLifecycleIntents.dueAt, input.now),
      ]
      if (input.after) {
        conditions.push(
          or(
            gt(publicDiscussionActLifecycleIntents.dueAt, input.after.dueAt),
            and(
              eq(publicDiscussionActLifecycleIntents.dueAt, input.after.dueAt),
              gt(publicDiscussionActLifecycleIntents.actId, input.after.actId),
            ),
            and(
              eq(publicDiscussionActLifecycleIntents.dueAt, input.after.dueAt),
              eq(publicDiscussionActLifecycleIntents.actId, input.after.actId),
              gt(
                publicDiscussionActLifecycleIntents.boundary,
                input.after.boundary,
              ),
            ),
            and(
              eq(publicDiscussionActLifecycleIntents.dueAt, input.after.dueAt),
              eq(publicDiscussionActLifecycleIntents.actId, input.after.actId),
              eq(
                publicDiscussionActLifecycleIntents.boundary,
                input.after.boundary,
              ),
              gt(
                publicDiscussionActLifecycleIntents.revision,
                input.after.revision,
              ),
            ),
          ) as SQL<unknown>,
        )
      }

      const rows = await input.database
        .select({
          dueAt: publicDiscussionActLifecycleIntents.dueAt,
          actId: publicDiscussionActLifecycleIntents.actId,
          boundary: publicDiscussionActLifecycleIntents.boundary,
          revision: publicDiscussionActLifecycleIntents.revision,
        })
        .from(publicDiscussionActLifecycleIntents)
        .where(and(...conditions))
        .orderBy(
          asc(publicDiscussionActLifecycleIntents.dueAt),
          asc(publicDiscussionActLifecycleIntents.actId),
          asc(publicDiscussionActLifecycleIntents.boundary),
          asc(publicDiscussionActLifecycleIntents.revision),
        )
        .limit(input.limit)

      const last = rows.at(-1)
      return {
        candidates: rows,
        nextCursor:
          rows.length === input.limit && last
            ? {
                dueAt: last.dueAt,
                actId: last.actId,
                boundary: last.boundary,
                revision: last.revision,
              }
            : null,
      }
    },

    async listDueConsultations(input) {
      const conditions: SQL<unknown>[] = [
        isNull(publicDiscussionConsultationLifecycleIntents.processedAt),
        lte(publicDiscussionConsultationLifecycleIntents.dueAt, input.now),
      ]
      if (input.after) {
        conditions.push(
          or(
            gt(
              publicDiscussionConsultationLifecycleIntents.dueAt,
              input.after.dueAt,
            ),
            and(
              eq(
                publicDiscussionConsultationLifecycleIntents.dueAt,
                input.after.dueAt,
              ),
              gt(
                publicDiscussionConsultationLifecycleIntents.consultationId,
                input.after.consultationId,
              ),
            ),
            and(
              eq(
                publicDiscussionConsultationLifecycleIntents.dueAt,
                input.after.dueAt,
              ),
              eq(
                publicDiscussionConsultationLifecycleIntents.consultationId,
                input.after.consultationId,
              ),
              gt(
                publicDiscussionConsultationLifecycleIntents.revision,
                input.after.revision,
              ),
            ),
          ) as SQL<unknown>,
        )
      }

      const rows = await input.database
        .select({
          dueAt: publicDiscussionConsultationLifecycleIntents.dueAt,
          consultationId:
            publicDiscussionConsultationLifecycleIntents.consultationId,
          revision: publicDiscussionConsultationLifecycleIntents.revision,
        })
        .from(publicDiscussionConsultationLifecycleIntents)
        .where(and(...conditions))
        .orderBy(
          asc(publicDiscussionConsultationLifecycleIntents.dueAt),
          asc(publicDiscussionConsultationLifecycleIntents.consultationId),
          asc(publicDiscussionConsultationLifecycleIntents.revision),
        )
        .limit(input.limit)

      const last = rows.at(-1)
      return {
        candidates: rows,
        nextCursor:
          rows.length === input.limit && last
            ? {
                dueAt: last.dueAt,
                consultationId: last.consultationId,
                revision: last.revision,
              }
            : null,
      }
    },

    async materializeNotifications(input) {
      return input.database.transaction(async (transaction) => {
        let createdNotificationIntents = 0
        let unsupportedRecipientPolicies = 0

        for (const candidate of input.acts) {
          const [current] = await transaction
            .select({ actId: publicDiscussionActLifecycleIntents.actId })
            .from(publicDiscussionActLifecycleIntents)
            .where(
              and(
                eq(publicDiscussionActLifecycleIntents.actId, candidate.actId),
                eq(
                  publicDiscussionActLifecycleIntents.boundary,
                  candidate.boundary,
                ),
                eq(publicDiscussionActLifecycleIntents.dueAt, candidate.dueAt),
                eq(
                  publicDiscussionActLifecycleIntents.revision,
                  candidate.revision,
                ),
                isNull(publicDiscussionActLifecycleIntents.processedAt),
              ),
            )
            .limit(1)
            .for('update')
          if (!current) continue

          let participantActorIds: readonly string[] = []
          if (candidate.boundary === 'close') {
            // A node-postgres transaction owns one client, so keep its queries
            // sequential instead of creating misleading parallel work.
            const comments = await transaction
              .selectDistinct({ actorId: publicDiscussionComments.actorId })
              .from(publicDiscussionComments)
              .leftJoin(
                publicDiscussionSections,
                eq(
                  publicDiscussionSections.id,
                  publicDiscussionComments.sectionId,
                ),
              )
              .where(
                or(
                  eq(publicDiscussionComments.actId, candidate.actId),
                  eq(publicDiscussionSections.actId, candidate.actId),
                ),
              )
            const actReactions = await transaction
              .selectDistinct({ actorId: publicDiscussionActReactions.actorId })
              .from(publicDiscussionActReactions)
              .where(eq(publicDiscussionActReactions.actId, candidate.actId))
            const sectionReactions = await transaction
              .selectDistinct({
                actorId: publicDiscussionSectionReactions.actorId,
              })
              .from(publicDiscussionSectionReactions)
              .innerJoin(
                publicDiscussionSections,
                eq(
                  publicDiscussionSections.id,
                  publicDiscussionSectionReactions.sectionId,
                ),
              )
              .where(eq(publicDiscussionSections.actId, candidate.actId))
            const commentReactions = await transaction
              .selectDistinct({
                actorId: publicDiscussionCommentReactions.actorId,
              })
              .from(publicDiscussionCommentReactions)
              .innerJoin(
                publicDiscussionComments,
                eq(
                  publicDiscussionComments.id,
                  publicDiscussionCommentReactions.commentId,
                ),
              )
              .leftJoin(
                publicDiscussionSections,
                eq(
                  publicDiscussionSections.id,
                  publicDiscussionComments.sectionId,
                ),
              )
              .where(
                or(
                  eq(publicDiscussionComments.actId, candidate.actId),
                  eq(publicDiscussionSections.actId, candidate.actId),
                ),
              )
            participantActorIds = [
              ...comments,
              ...actReactions,
              ...sectionReactions,
              ...commentReactions,
            ].map(({ actorId }) => actorId)
          }
          const recipientActorIds =
            selectPublicDiscussionsLifecycleRecipientActorIds({
              boundary: candidate.boundary,
              participantActorIds,
              audience: input.audience,
            })
          if (recipientActorIds.length === 0) continue

          const inserted = await transaction
            .insert(publicDiscussionNotificationIntents)
            .values(
              recipientActorIds.map((recipientActorId) => ({
                id: generateId(),
                sourceKey: publicDiscussionsLifecycleNotificationSourceKey({
                  actId: candidate.actId,
                  boundary: candidate.boundary,
                  revision: candidate.revision,
                  recipientActorId,
                }),
                kind:
                  candidate.boundary === 'open'
                    ? ('opened' as const)
                    : ('closed' as const),
                actId: candidate.actId,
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
              target: publicDiscussionNotificationIntents.sourceKey,
            })
            .returning({ id: publicDiscussionNotificationIntents.id })
          createdNotificationIntents += inserted.length
        }

        for (const candidate of input.consultations) {
          const [current] = await transaction
            .select({
              consultationId:
                publicDiscussionConsultationLifecycleIntents.consultationId,
            })
            .from(publicDiscussionConsultationLifecycleIntents)
            .where(
              and(
                eq(
                  publicDiscussionConsultationLifecycleIntents.consultationId,
                  candidate.consultationId,
                ),
                eq(
                  publicDiscussionConsultationLifecycleIntents.dueAt,
                  candidate.dueAt,
                ),
                eq(
                  publicDiscussionConsultationLifecycleIntents.revision,
                  candidate.revision,
                ),
                isNull(
                  publicDiscussionConsultationLifecycleIntents.processedAt,
                ),
              ),
            )
            .limit(1)
            .for('update')
          if (current) {
            // Retained code only changed consultation status. An optional
            // reminder still needs approved enablement, lead time, audience,
            // and template policy before it becomes delivery work.
            unsupportedRecipientPolicies += 1
          }
        }

        return {
          createdNotificationIntents,
          unsupportedRecipientPolicies,
        }
      })
    },

    async markActsProcessed(input) {
      if (input.candidates.length === 0) return 0
      const identityConditions = input.candidates.map((candidate) =>
        and(
          eq(publicDiscussionActLifecycleIntents.actId, candidate.actId),
          eq(publicDiscussionActLifecycleIntents.boundary, candidate.boundary),
          eq(publicDiscussionActLifecycleIntents.dueAt, candidate.dueAt),
          eq(publicDiscussionActLifecycleIntents.revision, candidate.revision),
        ),
      )
      const rows = await input.database
        .update(publicDiscussionActLifecycleIntents)
        .set({ processedAt: input.processedAt, updatedAt: input.processedAt })
        .where(
          and(
            isNull(publicDiscussionActLifecycleIntents.processedAt),
            or(...identityConditions),
          ),
        )
        .returning({ actId: publicDiscussionActLifecycleIntents.actId })
      return rows.length
    },

    async markConsultationsProcessed(input) {
      if (input.candidates.length === 0) return 0
      const identityConditions = input.candidates.map((candidate) =>
        and(
          eq(
            publicDiscussionConsultationLifecycleIntents.consultationId,
            candidate.consultationId,
          ),
          eq(
            publicDiscussionConsultationLifecycleIntents.dueAt,
            candidate.dueAt,
          ),
          eq(
            publicDiscussionConsultationLifecycleIntents.revision,
            candidate.revision,
          ),
        ),
      )
      const rows = await input.database
        .update(publicDiscussionConsultationLifecycleIntents)
        .set({ processedAt: input.processedAt, updatedAt: input.processedAt })
        .where(
          and(
            isNull(publicDiscussionConsultationLifecycleIntents.processedAt),
            or(...identityConditions),
          ),
        )
        .returning({
          consultationId:
            publicDiscussionConsultationLifecycleIntents.consultationId,
        })
      return rows.length
    },
  }
}

const emptyMunicipalityResult = (
  kind: 'missing' | 'feature-disabled',
  municipalityId: string,
): PublicDiscussionsLifecycleMunicipalityReconciliation => ({
  kind,
  municipalityId,
  inspectedIntents: 0,
  createdNotificationIntents: 0,
  unsupportedRecipientPolicies: 0,
  targets: [],
})

const hasFeature = (municipality: ReadyMunicipality): boolean =>
  municipality.enabledFeatures.some(({ key }) => key === featureKey)

const sameActCursor = (
  left: PublicDiscussionActLifecycleCursor,
  right: PublicDiscussionActLifecycleCursor,
): boolean =>
  left.dueAt.getTime() === right.dueAt.getTime() &&
  left.actId === right.actId &&
  left.boundary === right.boundary &&
  left.revision === right.revision

const sameConsultationCursor = (
  left: PublicDiscussionConsultationLifecycleCursor,
  right: PublicDiscussionConsultationLifecycleCursor,
): boolean =>
  left.dueAt.getTime() === right.dueAt.getTime() &&
  left.consultationId === right.consultationId &&
  left.revision === right.revision

export const createRuntimePublicDiscussionsLifecycleOperations = (input: {
  readonly runtime: MunicipalityDatabaseRuntime
  readonly source?: PublicDiscussionsLifecycleIntentSource
  readonly audienceResolver?: MunicipalityNotificationAudienceResolver
}): PublicDiscussionsLifecycleOperations => {
  const source =
    input.source ?? createDrizzlePublicDiscussionsLifecycleIntentSource()

  const reconcileMunicipality: PublicDiscussionsLifecycleOperations['reconcileMunicipality'] =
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
          const targets: PublicDiscussionsLifecycleTarget[] = []
          const dueActs: PublicDiscussionActLifecycleCandidate[] = []
          const dueConsultations: PublicDiscussionConsultationLifecycleCandidate[] =
            []
          let actAfter: PublicDiscussionActLifecycleCursor | null = null
          do {
            const page = await source.listDueActs({
              database,
              now,
              after: actAfter,
              limit: pageSize,
            })
            dueActs.push(...page.candidates)
            targets.push(
              ...page.candidates.map((candidate) => ({
                municipalityId: municipality.id,
                kind: 'act' as const,
                recordId: candidate.actId,
                boundary: candidate.boundary,
                dueAt: candidate.dueAt.toISOString(),
                revision: candidate.revision,
              })),
            )
            if (
              actAfter &&
              page.nextCursor &&
              sameActCursor(actAfter, page.nextCursor)
            ) {
              throw new Error(
                'Public Discussions Act lifecycle cursor did not advance.',
              )
            }
            actAfter = page.nextCursor
          } while (actAfter)

          let consultationAfter: PublicDiscussionConsultationLifecycleCursor | null =
            null
          do {
            const page = await source.listDueConsultations({
              database,
              now,
              after: consultationAfter,
              limit: pageSize,
            })
            dueConsultations.push(...page.candidates)
            targets.push(
              ...page.candidates.map((candidate) => ({
                municipalityId: municipality.id,
                kind: 'consultation' as const,
                recordId: candidate.consultationId,
                boundary: 'start' as const,
                dueAt: candidate.dueAt.toISOString(),
                revision: candidate.revision,
              })),
            )
            if (
              consultationAfter &&
              page.nextCursor &&
              sameConsultationCursor(consultationAfter, page.nextCursor)
            ) {
              throw new Error(
                'Public Discussions Consultation lifecycle cursor did not advance.',
              )
            }
            consultationAfter = page.nextCursor
          } while (consultationAfter)

          let audience: MunicipalityNotificationAudience = {
            activeMemberActorIds: [],
            moderatorActorIds: [],
          }
          if (dueActs.length > 0) {
            if (!input.audienceResolver) {
              throw new Error(
                'Public Discussions lifecycle notifications require the Logto organization audience resolver.',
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
            acts: dueActs,
            consultations: dueConsultations,
            audience,
          })

          return {
            kind: 'reconciled',
            municipalityId: municipality.id,
            inspectedIntents: targets.length,
            createdNotificationIntents:
              notifications.createdNotificationIntents,
            unsupportedRecipientPolicies:
              notifications.unsupportedRecipientPolicies,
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
      const results: PublicDiscussionsLifecycleMunicipalityReconciliation[] = []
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
      const targetsByMunicipality = new Map<
        string,
        PublicDiscussionsLifecycleTarget[]
      >()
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
            const acts = municipalityTargets.filter(
              (
                target,
              ): target is Extract<
                PublicDiscussionsLifecycleTarget,
                { readonly kind: 'act' }
              > => target.kind === 'act',
            )
            for (
              let offset = 0;
              offset < acts.length;
              offset += acknowledgementBatchSize
            ) {
              municipalityAcknowledged += await source.markActsProcessed({
                database,
                candidates: acts
                  .slice(offset, offset + acknowledgementBatchSize)
                  .map((target) => ({
                    actId: target.recordId,
                    boundary: target.boundary,
                    dueAt: new Date(target.dueAt),
                    revision: target.revision,
                  })),
                processedAt,
              })
            }

            const consultations = municipalityTargets.filter(
              (target) => target.kind === 'consultation',
            )
            for (
              let offset = 0;
              offset < consultations.length;
              offset += acknowledgementBatchSize
            ) {
              municipalityAcknowledged +=
                await source.markConsultationsProcessed({
                  database,
                  candidates: consultations
                    .slice(offset, offset + acknowledgementBatchSize)
                    .map((target) => ({
                      consultationId: target.recordId,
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
