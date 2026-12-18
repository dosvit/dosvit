import { and, eq } from 'drizzle-orm'
import { z } from 'zod'

import { tenantActors } from './actor-schema'
import type { TenantDatabaseSession } from './tenant-database-session'

const logtoSubjectSchema = z.string().trim().min(1).max(255)
const logtoOrganizationIdSchema = z.string().trim().min(1).max(80)

export const tenantIdentityScopeSchema = z
  .object({
    municipalityId: z.uuid(),
    organizationId: logtoOrganizationIdSchema,
  })
  .strict()

const actorProfileSchema = z
  .object({
    displayName: z.string().trim().min(1).max(500).nullable(),
    email: z.string().trim().min(1).max(254).nullable(),
    phone: z.string().trim().min(1).max(40).nullable(),
  })
  .strict()

const actorObservationSchema = z
  .object({
    subject: logtoSubjectSchema,
    profile: actorProfileSchema,
    observedAt: z.date(),
  })
  .strict()

export type TenantIdentityScope = z.infer<typeof tenantIdentityScopeSchema>

export type TenantActorProjection = {
  readonly id: string
  readonly municipalityId: string
  readonly logtoSubject: string
  readonly logtoOrganizationId: string
  readonly profile: {
    readonly displayName: string | null
    readonly email: string | null
    readonly phone: string | null
  }
  readonly createdAt: Date
  readonly updatedAt: Date
}

export type TenantActorObservation = z.input<typeof actorObservationSchema>

export type TenantActorProjectionRepository = {
  readonly findByLogtoSubject: (
    subject: string,
  ) => Promise<TenantActorProjection | null>
  readonly project: (
    observation: TenantActorObservation,
  ) => Promise<TenantActorProjection>
}

type TenantActorRow = typeof tenantActors.$inferSelect

const toProjection = (row: TenantActorRow): TenantActorProjection => ({
  id: row.id,
  municipalityId: row.municipalityId,
  logtoSubject: row.logtoSubject,
  logtoOrganizationId: row.logtoOrganizationId,
  profile: {
    displayName: row.displayName,
    email: row.email,
    phone: row.phone,
  },
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
})

/**
 * Binds every lookup and write to one already-routed municipality database
 * and its expected Logto organization. Roles and membership are deliberately
 * absent: those remain authoritative in Logto.
 */
export const createTenantActorProjectionRepository = (
  database: TenantDatabaseSession,
  rawScope: TenantIdentityScope,
): TenantActorProjectionRepository => {
  const scope = tenantIdentityScopeSchema.parse(rawScope)

  return {
    async findByLogtoSubject(rawSubject) {
      const subject = logtoSubjectSchema.parse(rawSubject)
      const rows = await database
        .select()
        .from(tenantActors)
        .where(
          and(
            eq(tenantActors.municipalityId, scope.municipalityId),
            eq(tenantActors.logtoOrganizationId, scope.organizationId),
            eq(tenantActors.logtoSubject, subject),
          ),
        )
        .limit(1)
      const row = rows[0]
      return row ? toProjection(row) : null
    },

    async project(rawObservation) {
      const observation = actorObservationSchema.parse(rawObservation)
      const rows = await database
        .insert(tenantActors)
        .values({
          id: crypto.randomUUID(),
          municipalityId: scope.municipalityId,
          logtoSubject: observation.subject,
          logtoOrganizationId: scope.organizationId,
          displayName: observation.profile.displayName,
          email: observation.profile.email,
          phone: observation.profile.phone,
          createdAt: observation.observedAt,
          updatedAt: observation.observedAt,
        })
        .onConflictDoUpdate({
          target: [
            tenantActors.municipalityId,
            tenantActors.logtoOrganizationId,
            tenantActors.logtoSubject,
          ],
          set: {
            displayName: observation.profile.displayName,
            email: observation.profile.email,
            phone: observation.profile.phone,
            updatedAt: observation.observedAt,
          },
        })
        .returning()

      const row = rows[0]
      if (!row || rows.length !== 1) {
        throw new Error('Actor projection did not return exactly one row')
      }
      return toProjection(row)
    },
  }
}
