import type {
  MunicipalityDatabaseRuntime,
  ReadyMunicipality,
} from '@dosvit/database/runtime'
import type * as tenantSchema from '@dosvit/database/tenant-schema'
import {
  communityStructureUnits,
  enterprises,
  jobApplications,
  jobOutboxIntents,
  jobReminders,
  jobVacancies,
  notificationRequests,
} from '@dosvit/database/tenant-schema'
import {
  type JobsNotificationDispatch,
  type JobsNotificationMaterializationIntent,
  type JobsNotificationRecipientCandidate,
  type JobsNotificationRequestStore,
  jobsNotificationPublicPath,
  materializeJobsNotificationIntents,
  scheduleDrizzleDueJobReminders,
} from '@dosvit/jobs-feature/server'
import { createDrizzleNotificationDeliveryRepository } from '@dosvit/notification-delivery/drizzle-repository'
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  type SQL,
} from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

const featureKey = 'jobs'
const pageSize = 200

export type JobsNotificationCursor = {
  readonly availableAt: Date
  readonly id: string
}

export type JobsNotificationIntentPage = {
  readonly intents: readonly JobsNotificationMaterializationIntent[]
  readonly nextCursor: JobsNotificationCursor | null
}

export type JobsReminderOutcomeReconciliation = {
  readonly delivered: number
  readonly failed: number
}

export type JobsNotificationIntentSource = {
  scheduleDueReminders(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
    readonly municipalityId: string
    readonly now: Date
  }): Promise<number>
  reconcileReminderOutcomes(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
  }): Promise<JobsReminderOutcomeReconciliation>
  listDispatchable(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
    readonly now: Date
    readonly after: JobsNotificationCursor | null
    readonly limit: number
  }): Promise<JobsNotificationIntentPage>
}

export type JobsNotificationMunicipalityReconciliation = {
  readonly kind: 'missing' | 'feature-disabled' | 'reconciled'
  readonly municipalityId: string
  readonly scheduledReminders: number
  readonly deliveredReminders: number
  readonly failedReminders: number
  readonly inspectedIntents: number
  readonly deferredIntents: number
  readonly unresolvedRecipients: number
  readonly unsupportedTemplates: number
  readonly dispatches: readonly JobsNotificationDispatch[]
}

export type JobsNotificationFleetReconciliation = {
  readonly municipalitiesInspected: number
  readonly enabledMunicipalities: number
  readonly disabledMunicipalities: number
  readonly scheduledReminders: number
  readonly deliveredReminders: number
  readonly failedReminders: number
  readonly inspectedIntents: number
  readonly deferredIntents: number
  readonly unresolvedRecipients: number
  readonly unsupportedTemplates: number
  readonly dispatches: readonly JobsNotificationDispatch[]
}

export type JobsNotificationOperations = {
  reconcileMunicipality(input: {
    readonly municipalityId: string
    readonly now: Date
  }): Promise<JobsNotificationMunicipalityReconciliation>
  reconcileFleet(input: {
    readonly now: Date
  }): Promise<JobsNotificationFleetReconciliation>
}

type OrganizationDirectoryEntry = JobsNotificationRecipientCandidate & {
  readonly key: string
}

const communityUnitDisplayName = (row: {
  readonly title: string | null
  readonly familyName: string | null
  readonly givenName: string | null
  readonly patronymic: string | null
}): string | null =>
  row.title ??
  ([row.familyName, row.givenName, row.patronymic]
    .filter((part): part is string => Boolean(part))
    .join(' ') ||
    null)

const organizationCandidate = (
  kind: 'community-structure-unit' | 'enterprise' | null,
  communityUnitId: string | null,
  enterpriseId: string | null,
  units: ReadonlyMap<string, OrganizationDirectoryEntry>,
  enterpriseDirectory: ReadonlyMap<string, OrganizationDirectoryEntry>,
): OrganizationDirectoryEntry | null => {
  if (kind === 'community-structure-unit' && communityUnitId) {
    return units.get(communityUnitId) ?? null
  }
  if (kind === 'enterprise' && enterpriseId) {
    return enterpriseDirectory.get(enterpriseId) ?? null
  }
  return null
}

const uniqueCandidates = (
  candidates: readonly (OrganizationDirectoryEntry | null)[],
): readonly JobsNotificationRecipientCandidate[] => {
  const seen = new Set<string>()
  return candidates.flatMap((candidate) => {
    if (!candidate || seen.has(candidate.key)) return []
    seen.add(candidate.key)
    return [{ displayName: candidate.displayName, emails: candidate.emails }]
  })
}

export const createDrizzleJobsNotificationIntentSource =
  (): JobsNotificationIntentSource => ({
    scheduleDueReminders: (input) =>
      scheduleDrizzleDueJobReminders(input.database, {
        municipalityId: input.municipalityId,
        now: input.now,
      }),

    async reconcileReminderOutcomes(input) {
      return input.database.transaction(async (transaction) => {
        const rows = await transaction
          .select({
            reminderId: jobReminders.id,
            reminderState: jobReminders.state,
            requestState: notificationRequests.state,
            deliveredAt: notificationRequests.deliveredAt,
          })
          .from(jobReminders)
          .innerJoin(
            jobOutboxIntents,
            and(
              eq(jobOutboxIntents.kind, 'stale-vacancy-reminder'),
              eq(jobOutboxIntents.idempotencyKey, jobReminders.idempotencyKey),
            ),
          )
          .innerJoin(
            notificationRequests,
            eq(notificationRequests.id, jobOutboxIntents.id),
          )
          .where(
            or(
              and(
                eq(notificationRequests.state, 'delivered'),
                ne(jobReminders.state, 'delivered'),
              ),
              and(
                inArray(notificationRequests.state, [
                  'failed',
                  'cancelled',
                  'suppressed',
                ]),
                ne(jobReminders.state, 'failed'),
              ),
            ),
          )
          .orderBy(asc(jobReminders.id))
          .limit(500)

        let delivered = 0
        let failed = 0
        for (const row of rows) {
          if (row.requestState === 'delivered' && row.deliveredAt) {
            if (row.reminderState !== 'delivered') {
              await transaction
                .update(jobReminders)
                .set({ state: 'delivered', deliveredAt: row.deliveredAt })
                .where(eq(jobReminders.id, row.reminderId))
              delivered += 1
            }
          } else if (row.reminderState !== 'failed') {
            await transaction
              .update(jobReminders)
              .set({ state: 'failed', deliveredAt: null })
              .where(eq(jobReminders.id, row.reminderId))
            failed += 1
          }
        }
        return { delivered, failed }
      })
    },

    async listDispatchable(input) {
      const conditions: SQL<unknown>[] = [
        lte(jobOutboxIntents.availableAt, input.now),
        isNotNull(jobVacancies.id),
        or(
          and(
            eq(jobOutboxIntents.kind, 'application-notification'),
            isNotNull(jobApplications.id),
          ),
          and(
            eq(jobOutboxIntents.kind, 'stale-vacancy-reminder'),
            eq(jobVacancies.state, 'published'),
            isNotNull(jobVacancies.competitionAt),
          ),
        ) as SQL<unknown>,
        or(
          and(
            isNotNull(notificationRequests.id),
            inArray(notificationRequests.state, ['pending', 'processing']),
          ),
          isNull(notificationRequests.id),
        ) as SQL<unknown>,
      ]
      if (input.after) {
        conditions.push(
          or(
            gt(jobOutboxIntents.availableAt, input.after.availableAt),
            and(
              eq(jobOutboxIntents.availableAt, input.after.availableAt),
              gt(jobOutboxIntents.id, input.after.id),
            ),
          ) as SQL<unknown>,
        )
      }

      const rows = await input.database
        .select({
          id: jobOutboxIntents.id,
          kind: jobOutboxIntents.kind,
          aggregateId: jobOutboxIntents.aggregateId,
          vacancyId: jobVacancies.id,
          templateKey: jobOutboxIntents.templateKey,
          existingRequestId: notificationRequests.id,
          vacancyTitle: jobVacancies.title,
          ownerKind: jobVacancies.ownerKind,
          ownerCommunityUnitId: jobVacancies.ownerCommunityUnitId,
          ownerEnterpriseId: jobVacancies.ownerEnterpriseId,
          contactKind: jobVacancies.contactKind,
          contactCommunityUnitId: jobVacancies.contactCommunityUnitId,
          contactEnterpriseId: jobVacancies.contactEnterpriseId,
          availableAt: jobOutboxIntents.availableAt,
          createdAt: jobOutboxIntents.createdAt,
        })
        .from(jobOutboxIntents)
        .leftJoin(
          jobApplications,
          and(
            eq(jobOutboxIntents.kind, 'application-notification'),
            eq(jobApplications.id, jobOutboxIntents.aggregateId),
          ),
        )
        .leftJoin(
          jobVacancies,
          or(
            and(
              eq(jobOutboxIntents.kind, 'application-notification'),
              eq(jobVacancies.id, jobApplications.vacancyId),
            ),
            and(
              eq(jobOutboxIntents.kind, 'stale-vacancy-reminder'),
              eq(jobVacancies.id, jobOutboxIntents.aggregateId),
            ),
          ),
        )
        .leftJoin(
          notificationRequests,
          eq(notificationRequests.id, jobOutboxIntents.id),
        )
        .where(and(...conditions))
        .orderBy(asc(jobOutboxIntents.availableAt), asc(jobOutboxIntents.id))
        .limit(input.limit)

      const unitIds = [
        ...new Set(
          rows.flatMap((row) => [
            ...(row.ownerCommunityUnitId ? [row.ownerCommunityUnitId] : []),
            ...(row.contactCommunityUnitId ? [row.contactCommunityUnitId] : []),
          ]),
        ),
      ]
      const enterpriseIds = [
        ...new Set(
          rows.flatMap((row) => [
            ...(row.ownerEnterpriseId ? [row.ownerEnterpriseId] : []),
            ...(row.contactEnterpriseId ? [row.contactEnterpriseId] : []),
          ]),
        ),
      ]
      const unitRows =
        unitIds.length === 0
          ? []
          : await input.database
              .select({
                id: communityStructureUnits.id,
                title: communityStructureUnits.title,
                familyName: communityStructureUnits.familyName,
                givenName: communityStructureUnits.givenName,
                patronymic: communityStructureUnits.patronymic,
                emails: communityStructureUnits.emails,
              })
              .from(communityStructureUnits)
              .where(inArray(communityStructureUnits.id, unitIds))
      const enterpriseRows =
        enterpriseIds.length === 0
          ? []
          : await input.database
              .select({
                id: enterprises.id,
                title: enterprises.title,
                emails: enterprises.emails,
              })
              .from(enterprises)
              .where(inArray(enterprises.id, enterpriseIds))
      const units = new Map(
        unitRows.map((row) => [
          row.id,
          {
            key: `community-structure-unit:${row.id}`,
            displayName: communityUnitDisplayName(row),
            emails: row.emails,
          },
        ]),
      )
      const enterpriseDirectory = new Map(
        enterpriseRows.map((row) => [
          row.id,
          {
            key: `enterprise:${row.id}`,
            displayName: row.title,
            emails: row.emails,
          },
        ]),
      )
      const last = rows.at(-1)

      return {
        intents: rows.map((row) => {
          if (!row.vacancyId) {
            throw new Error(
              `Jobs notification outbox ${row.id} has no retained vacancy.`,
            )
          }
          return {
            id: row.id,
            templateKey: row.templateKey,
            vacancyTitle: row.vacancyTitle ?? 'Вакансія',
            publicPath: jobsNotificationPublicPath(row.vacancyId),
            existingRequestId: row.existingRequestId,
            recipientCandidates: uniqueCandidates([
              organizationCandidate(
                row.contactKind,
                row.contactCommunityUnitId,
                row.contactEnterpriseId,
                units,
                enterpriseDirectory,
              ),
              organizationCandidate(
                row.ownerKind,
                row.ownerCommunityUnitId,
                row.ownerEnterpriseId,
                units,
                enterpriseDirectory,
              ),
            ]),
            availableAt: row.availableAt,
            createdAt: row.createdAt,
          }
        }),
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
): JobsNotificationMunicipalityReconciliation => ({
  kind,
  municipalityId,
  scheduledReminders: 0,
  deliveredReminders: 0,
  failedReminders: 0,
  inspectedIntents: 0,
  deferredIntents: 0,
  unresolvedRecipients: 0,
  unsupportedTemplates: 0,
  dispatches: [],
})

export const createRuntimeJobsNotificationOperations = (input: {
  readonly runtime: MunicipalityDatabaseRuntime
  readonly source?: JobsNotificationIntentSource
  readonly createStore?: (
    database: NodePgDatabase<typeof tenantSchema>,
    municipalityId: string,
  ) => JobsNotificationRequestStore
}): JobsNotificationOperations => {
  const source = input.source ?? createDrizzleJobsNotificationIntentSource()

  const reconcileReadyMunicipality = async (
    municipality: ReadyMunicipality,
    now: Date,
  ): Promise<JobsNotificationMunicipalityReconciliation> => {
    const enabled = municipality.enabledFeatures.some(
      ({ key }) => key === featureKey,
    )
    if (!enabled) {
      return emptyMunicipalityResult('feature-disabled', municipality.id)
    }

    return input.runtime.withTenantDatabase(municipality, async (database) => {
      const scheduledReminders = await source.scheduleDueReminders({
        database,
        municipalityId: municipality.id,
        now,
      })
      const outcomes = await source.reconcileReminderOutcomes({ database })
      const store = input.createStore
        ? input.createStore(database, municipality.id)
        : createDrizzleNotificationDeliveryRepository(database, {
            municipalityId: municipality.id,
          })
      const dispatches: JobsNotificationDispatch[] = []
      let after: JobsNotificationCursor | null = null
      let inspectedIntents = 0
      let deferredIntents = 0
      let unresolvedRecipients = 0
      let unsupportedTemplates = 0

      do {
        const page = await source.listDispatchable({
          database,
          now,
          after,
          limit: pageSize,
        })
        const result = await materializeJobsNotificationIntents({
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
          throw new Error('Jobs notification cursor did not advance.')
        }
        after = page.nextCursor
      } while (after)

      return {
        kind: 'reconciled',
        municipalityId: municipality.id,
        scheduledReminders,
        deliveredReminders: outcomes.delivered,
        failedReminders: outcomes.failed,
        inspectedIntents,
        deferredIntents,
        unresolvedRecipients,
        unsupportedTemplates,
        dispatches,
      }
    })
  }

  const reconcileMunicipality: JobsNotificationOperations['reconcileMunicipality'] =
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
      const results: JobsNotificationMunicipalityReconciliation[] = []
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
        scheduledReminders: results.reduce(
          (total, result) => total + result.scheduledReminders,
          0,
        ),
        deliveredReminders: results.reduce(
          (total, result) => total + result.deliveredReminders,
          0,
        ),
        failedReminders: results.reduce(
          (total, result) => total + result.failedReminders,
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
        dispatches: results.flatMap(({ dispatches }) => dispatches),
      }
    },
  }
}
