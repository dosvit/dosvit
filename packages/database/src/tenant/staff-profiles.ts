import {
  type StaffProfile,
  type StaffProfileUpdate,
  staffProfileSchema,
} from '@dosvit/contracts/staff-profile'
import { and, eq, type SQL } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { z } from 'zod'
import { tenantActors } from './actor-schema'
import type { TenantAuditEventRepository } from './audit-events'
import { staffProfiles } from './staff-profile-schema'

const scopeSchema = z
  .object({
    municipalityId: z.uuid(),
    organizationId: z.string().trim().min(1).max(80),
  })
  .strict()

const mutationSchema = z
  .object({
    actor: z
      .object({
        id: z.uuid(),
        municipalityId: z.uuid(),
        subject: z.string().trim().min(1).max(255),
        organizationId: z.string().trim().min(1).max(80),
        displayName: z.string().trim().min(1).max(500).nullable(),
      })
      .strict(),
    requestId: z.string().trim().min(1).max(128),
    occurredAt: z.date(),
  })
  .strict()

export type StaffProfileScope = z.input<typeof scopeSchema>
export type StaffProfileMutation = z.input<typeof mutationSchema>
export type StaffProfileUpdateResult =
  | { readonly kind: 'updated'; readonly profile: StaffProfile }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'not-found' }

export type StaffProfileRepository = {
  readonly ensureForActor: (
    actorId: string,
    mutation: StaffProfileMutation,
  ) => Promise<StaffProfile>
  readonly findByActorId: (actorId: string) => Promise<StaffProfile | null>
  readonly updateForActor: (
    actorId: string,
    input: StaffProfileUpdate,
    mutation: StaffProfileMutation,
  ) => Promise<StaffProfileUpdateResult>
}

type SelectedProfile = {
  readonly id: string
  readonly displayName: string | null
  readonly email: string | null
  readonly phone: string | null
  readonly position: string | null
  readonly revision: number
  readonly createdAt: Date
  readonly updatedAt: Date
}

const profileSelection = {
  id: staffProfiles.id,
  displayName: tenantActors.displayName,
  email: tenantActors.email,
  phone: tenantActors.phone,
  position: staffProfiles.position,
  revision: staffProfiles.revision,
  createdAt: staffProfiles.createdAt,
  updatedAt: staffProfiles.updatedAt,
} as const

const toProfile = (row: SelectedProfile): StaffProfile =>
  staffProfileSchema.parse({
    ...row,
    displayName: row.displayName ?? 'Працівник громади',
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  })

export const createDrizzleStaffProfileRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  rawScope: StaffProfileScope,
  createAuditWriter?: (
    transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
  ) => TenantAuditEventRepository,
): StaffProfileRepository => {
  const scope = scopeSchema.parse(rawScope)
  const scopedActor = (actorId?: string): SQL =>
    and(
      eq(tenantActors.municipalityId, scope.municipalityId),
      eq(tenantActors.logtoOrganizationId, scope.organizationId),
      ...(actorId ? [eq(tenantActors.id, actorId)] : []),
    ) as SQL

  const find = async (
    actorId: string,
    session: Pick<typeof database, 'select'> = database,
  ): Promise<StaffProfile | null> => {
    const [row] = await session
      .select(profileSelection)
      .from(staffProfiles)
      .innerJoin(tenantActors, eq(tenantActors.id, staffProfiles.actorId))
      .where(scopedActor(actorId))
      .limit(1)
    return row ? toProfile(row) : null
  }

  const validateMutation = (
    actorId: string,
    rawMutation: StaffProfileMutation,
  ) => {
    const mutation = mutationSchema.parse(rawMutation)
    if (
      mutation.actor.id !== actorId ||
      mutation.actor.municipalityId !== scope.municipalityId ||
      mutation.actor.organizationId !== scope.organizationId
    ) {
      throw new Error(
        'The staff profile actor is outside the municipality organization.',
      )
    }
    return mutation
  }

  return {
    async ensureForActor(rawActorId, rawMutation) {
      const actorId = z.uuid().parse(rawActorId)
      const mutation = validateMutation(actorId, rawMutation)
      return database.transaction(async (transaction) => {
        const existing = await find(actorId, transaction)
        if (existing) return existing

        const [actor] = await transaction
          .select({ id: tenantActors.id })
          .from(tenantActors)
          .where(scopedActor(actorId))
          .limit(1)
        if (!actor) {
          throw new Error(
            'The projected actor is outside the municipality organization.',
          )
        }

        const id = crypto.randomUUID()
        const [inserted] = await transaction
          .insert(staffProfiles)
          .values({
            id,
            actorId,
            position: null,
            revision: 0,
            createdAt: mutation.occurredAt,
            updatedAt: mutation.occurredAt,
          })
          .onConflictDoNothing({ target: staffProfiles.actorId })
          .returning({ id: staffProfiles.id })

        if (inserted && createAuditWriter) {
          await createAuditWriter(transaction).append({
            actor: {
              kind: 'authenticated',
              id: mutation.actor.id,
              municipalityId: mutation.actor.municipalityId,
              subject: mutation.actor.subject,
              organizationId: mutation.actor.organizationId,
              displayName: mutation.actor.displayName,
            },
            requestId: mutation.requestId,
            featureKey: 'staff-profile',
            action: 'staff-profile.created',
            target: { type: 'staff-profile', id: inserted.id },
            details: { revision: 0 },
            occurredAt: mutation.occurredAt,
          })
        }

        const created = await find(actorId, transaction)
        if (!created) {
          throw new Error('Staff profile creation did not produce a row.')
        }
        return created
      })
    },

    findByActorId(rawActorId) {
      return find(z.uuid().parse(rawActorId))
    },

    async updateForActor(rawActorId, input, rawMutation) {
      const actorId = z.uuid().parse(rawActorId)
      let mutation: z.output<typeof mutationSchema>
      try {
        mutation = validateMutation(actorId, rawMutation)
      } catch {
        return { kind: 'not-found' }
      }

      return database.transaction(async (transaction) => {
        const current = await find(actorId, transaction)
        if (!current) return { kind: 'not-found' } as const
        if (current.revision !== input.expectedRevision) {
          return { kind: 'conflict' } as const
        }

        const [updated] = await transaction
          .update(staffProfiles)
          .set({
            position: input.position,
            revision: current.revision + 1,
            updatedAt: mutation.occurredAt,
          })
          .where(
            and(
              eq(staffProfiles.id, current.id),
              eq(staffProfiles.revision, input.expectedRevision),
            ),
          )
          .returning({ id: staffProfiles.id })
        if (!updated) return { kind: 'conflict' } as const

        if (createAuditWriter) {
          await createAuditWriter(transaction).append({
            actor: {
              kind: 'authenticated',
              id: mutation.actor.id,
              municipalityId: mutation.actor.municipalityId,
              subject: mutation.actor.subject,
              organizationId: mutation.actor.organizationId,
              displayName: mutation.actor.displayName,
            },
            requestId: mutation.requestId,
            featureKey: 'staff-profile',
            action: 'staff-profile.updated',
            target: { type: 'staff-profile', id: current.id },
            details: {
              changedFields:
                current.position === input.position ? [] : ['position'],
              previousRevision: current.revision,
              revision: current.revision + 1,
            },
            occurredAt: mutation.occurredAt,
          })
        }

        const profile = await find(actorId, transaction)
        if (!profile) throw new Error('Updated staff profile disappeared.')
        return { kind: 'updated', profile } as const
      })
    },
  }
}
