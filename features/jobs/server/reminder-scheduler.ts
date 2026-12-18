import { randomUUID } from 'node:crypto'

import { and, asc, eq, inArray, isNotNull, lte, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import {
  JOBS_REMINDER_DELAY_DAYS,
  JOBS_REMINDER_POLICY_VERSION,
  jobsReminderIdempotencyKey,
} from './job-policy'
import { jobOutboxIntents, jobReminders, jobVacancies } from './schema'

const dayMilliseconds = 24 * 60 * 60 * 1_000
const schedulingBatchSize = 200

/**
 * Vacancy-only scheduler used by the worker. It deliberately avoids loading
 * application snapshots or resume metadata into a background reconciliation.
 */
export const scheduleDrizzleDueJobReminders = async <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  input: {
    readonly municipalityId: string
    readonly now: Date
    readonly generateId?: () => string
  },
): Promise<number> => {
  const generateId = input.generateId ?? randomUUID
  const competitionThreshold = new Date(
    input.now.getTime() - JOBS_REMINDER_DELAY_DAYS * dayMilliseconds,
  )

  return database.transaction(async (transaction) => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:jobs-reminder-scheduling'))`,
    )
    const candidates = await transaction
      .select({
        id: jobVacancies.id,
        competitionAt: jobVacancies.competitionAt,
      })
      .from(jobVacancies)
      .where(
        and(
          eq(jobVacancies.state, 'published'),
          isNotNull(jobVacancies.competitionAt),
          lte(jobVacancies.competitionAt, competitionThreshold),
        ),
      )
      .orderBy(asc(jobVacancies.competitionAt), asc(jobVacancies.id))
      .limit(schedulingBatchSize)

    if (candidates.length === 0) return 0
    const existing = await transaction
      .select({ idempotencyKey: jobReminders.idempotencyKey })
      .from(jobReminders)
      .where(
        and(
          eq(jobReminders.policyVersion, JOBS_REMINDER_POLICY_VERSION),
          inArray(
            jobReminders.vacancyId,
            candidates.map(({ id }) => id),
          ),
        ),
      )
    const existingKeys = new Set(
      existing.map(({ idempotencyKey }) => idempotencyKey),
    )
    const scheduled = candidates.flatMap((candidate) => {
      if (!candidate.competitionAt) return []
      const idempotencyKey = jobsReminderIdempotencyKey({
        municipalityId: input.municipalityId,
        vacancyId: candidate.id,
        competitionAt: candidate.competitionAt.toISOString(),
      })
      if (existingKeys.has(idempotencyKey)) return []
      return [
        {
          reminder: {
            id: generateId(),
            vacancyId: candidate.id,
            policyVersion: JOBS_REMINDER_POLICY_VERSION,
            idempotencyKey,
            state: 'pending' as const,
            dueAt: new Date(
              candidate.competitionAt.getTime() +
                JOBS_REMINDER_DELAY_DAYS * dayMilliseconds,
            ),
            deliveredAt: null,
          },
          outbox: {
            id: generateId(),
            kind: 'stale-vacancy-reminder' as const,
            aggregateId: candidate.id,
            idempotencyKey,
            templateKey: 'jobs-stale-vacancy-reminder',
            availableAt: input.now,
            createdAt: input.now,
          },
        },
      ]
    })
    if (scheduled.length === 0) return 0

    await transaction
      .insert(jobReminders)
      .values(scheduled.map(({ reminder }) => reminder))
    await transaction
      .insert(jobOutboxIntents)
      .values(scheduled.map(({ outbox }) => outbox))
    return scheduled.length
  })
}
