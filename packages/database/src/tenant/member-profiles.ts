import {
  type MemberPickerResult,
  type MemberPickerSearch,
  type MemberProfile,
  type MemberProfileUpdate,
  memberProfileAddressSchema,
  memberProfileSchema,
} from '@dosvit/contracts/member-profile'
import { and, asc, count, eq, ilike, or, type SQL } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { z } from 'zod'
import { tenantActors } from './actor-schema'
import type { TenantAuditEventRepository } from './audit-events'
import { memberProfiles } from './member-profile-schema'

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

export type MemberProfileScope = z.input<typeof scopeSchema>
export type MemberProfileMutation = z.input<typeof mutationSchema>

export type MemberProfileUpdateResult =
  | { readonly kind: 'updated'; readonly profile: MemberProfile }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'not-found' }

/** Internal workflow projection. The actor id is never exposed by the API. */
export type WorkflowMemberProfile = MemberProfile & {
  readonly actorId: string
}

export type MemberProfileRepository = {
  readonly ensureForActor: (
    actorId: string,
    mutation: MemberProfileMutation,
  ) => Promise<MemberProfile>
  readonly findByActorId: (actorId: string) => Promise<MemberProfile | null>
  readonly findForWorkflow: (
    memberProfileId: string,
  ) => Promise<WorkflowMemberProfile | null>
  readonly updateForActor: (
    actorId: string,
    input: MemberProfileUpdate,
    mutation: MemberProfileMutation,
  ) => Promise<MemberProfileUpdateResult>
  readonly search: (input: MemberPickerSearch) => Promise<MemberPickerResult>
}

type SelectedProfile = {
  readonly id: string
  readonly actorId: string
  readonly displayName: string | null
  readonly email: string | null
  readonly phone: string | null
  readonly birthDate: string | null
  readonly registrationAddress: unknown
  readonly livingAddress: unknown
  readonly socialStatus: string | null
  readonly preferentialCategory: string | null
  readonly revision: number
  readonly createdAt: Date
  readonly updatedAt: Date
}

const profileSelection = {
  id: memberProfiles.id,
  actorId: memberProfiles.actorId,
  displayName: tenantActors.displayName,
  email: tenantActors.email,
  phone: tenantActors.phone,
  birthDate: memberProfiles.birthDate,
  registrationAddress: memberProfiles.registrationAddress,
  livingAddress: memberProfiles.livingAddress,
  socialStatus: memberProfiles.socialStatus,
  preferentialCategory: memberProfiles.preferentialCategory,
  revision: memberProfiles.revision,
  createdAt: memberProfiles.createdAt,
  updatedAt: memberProfiles.updatedAt,
} as const

const parseAddress = (value: unknown) =>
  value === null ? null : memberProfileAddressSchema.parse(value)

const toProfile = (row: SelectedProfile): MemberProfile =>
  memberProfileSchema.parse({
    id: row.id,
    displayName: row.displayName ?? 'Користувач громади',
    email: row.email,
    phone: row.phone,
    birthDate: row.birthDate,
    registrationAddress: parseAddress(row.registrationAddress),
    livingAddress: parseAddress(row.livingAddress),
    socialStatus: row.socialStatus,
    preferentialCategory: row.preferentialCategory,
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  })

const missingFields = (profile: MemberProfile) => [
  ...(profile.displayName === 'Користувач громади'
    ? (['display-name'] as const)
    : []),
  ...(profile.email === null ? (['email'] as const) : []),
  ...(profile.phone === null ? (['phone'] as const) : []),
  ...(profile.birthDate === null ? (['birth-date'] as const) : []),
  ...(profile.registrationAddress === null
    ? (['registration-address'] as const)
    : []),
  ...(profile.livingAddress === null ? (['living-address'] as const) : []),
  ...(profile.socialStatus === null ? (['social-status'] as const) : []),
  ...(profile.preferentialCategory === null
    ? (['preferential-category'] as const)
    : []),
]

const changedFields = (
  current: MemberProfile,
  input: MemberProfileUpdate,
): readonly string[] =>
  [
    'birthDate',
    'registrationAddress',
    'livingAddress',
    'socialStatus',
    'preferentialCategory',
  ].filter(
    (field) =>
      JSON.stringify(current[field as keyof MemberProfile]) !==
      JSON.stringify(input[field as keyof MemberProfileUpdate]),
  )

export const createDrizzleMemberProfileRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  rawScope: MemberProfileScope,
  createAuditWriter?: (
    transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
  ) => TenantAuditEventRepository,
): MemberProfileRepository => {
  const scope = scopeSchema.parse(rawScope)
  const scopedActor = (actorId?: string): SQL =>
    and(
      eq(tenantActors.municipalityId, scope.municipalityId),
      eq(tenantActors.logtoOrganizationId, scope.organizationId),
      ...(actorId ? [eq(tenantActors.id, actorId)] : []),
    ) as SQL

  const find = async (
    field: typeof memberProfiles.id | typeof memberProfiles.actorId,
    value: string,
    session: Pick<typeof database, 'select'> = database,
  ): Promise<MemberProfile | null> => {
    const [row] = await session
      .select(profileSelection)
      .from(memberProfiles)
      .innerJoin(tenantActors, eq(tenantActors.id, memberProfiles.actorId))
      .where(and(scopedActor(), eq(field, value)))
      .limit(1)
    return row ? toProfile(row) : null
  }

  return {
    async ensureForActor(rawActorId, rawMutation) {
      const actorId = z.uuid().parse(rawActorId)
      const mutation = mutationSchema.parse(rawMutation)
      if (
        mutation.actor.id !== actorId ||
        mutation.actor.municipalityId !== scope.municipalityId ||
        mutation.actor.organizationId !== scope.organizationId
      ) {
        throw new Error(
          'The profile actor is outside the municipality organization.',
        )
      }
      return database.transaction(async (transaction) => {
        const existing = await find(
          memberProfiles.actorId,
          actorId,
          transaction,
        )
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

        const inserted = await transaction
          .insert(memberProfiles)
          .values({
            id: crypto.randomUUID(),
            actorId,
            birthDate: null,
            registrationAddress: null,
            livingAddress: null,
            socialStatus: null,
            preferentialCategory: null,
            revision: 0,
            createdAt: mutation.occurredAt,
            updatedAt: mutation.occurredAt,
          })
          .onConflictDoNothing({ target: memberProfiles.actorId })
          .returning({ id: memberProfiles.id })

        const createdId = inserted[0]?.id
        if (createdId && createAuditWriter) {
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
            featureKey: 'member-profile',
            action: 'member-profile.created',
            target: { type: 'member-profile', id: createdId },
            details: { revision: 0 },
            occurredAt: mutation.occurredAt,
          })
        }

        const created = await find(memberProfiles.actorId, actorId, transaction)
        if (!created) {
          throw new Error('Member profile creation did not produce a row.')
        }
        return created
      })
    },

    findByActorId(rawActorId) {
      return find(memberProfiles.actorId, z.uuid().parse(rawActorId))
    },

    findForWorkflow(rawMemberProfileId) {
      const memberProfileId = z.uuid().parse(rawMemberProfileId)
      return database
        .select(profileSelection)
        .from(memberProfiles)
        .innerJoin(tenantActors, eq(tenantActors.id, memberProfiles.actorId))
        .where(and(scopedActor(), eq(memberProfiles.id, memberProfileId)))
        .limit(1)
        .then(([row]) =>
          row ? { ...toProfile(row), actorId: row.actorId } : null,
        )
    },

    async updateForActor(rawActorId, rawInput, rawMutation) {
      const actorId = z.uuid().parse(rawActorId)
      const input = rawInput
      const mutation = mutationSchema.parse(rawMutation)
      if (
        mutation.actor.id !== actorId ||
        mutation.actor.municipalityId !== scope.municipalityId ||
        mutation.actor.organizationId !== scope.organizationId
      ) {
        return { kind: 'not-found' }
      }

      return database.transaction(async (transaction) => {
        const current = await find(memberProfiles.actorId, actorId, transaction)
        if (!current) return { kind: 'not-found' } as const
        if (current.revision !== input.expectedRevision) {
          return { kind: 'conflict' } as const
        }

        const [updated] = await transaction
          .update(memberProfiles)
          .set({
            birthDate: input.birthDate,
            registrationAddress: input.registrationAddress,
            livingAddress: input.livingAddress,
            socialStatus: input.socialStatus,
            preferentialCategory: input.preferentialCategory,
            revision: current.revision + 1,
            updatedAt: mutation.occurredAt,
          })
          .where(
            and(
              eq(memberProfiles.id, current.id),
              eq(memberProfiles.revision, input.expectedRevision),
            ),
          )
          .returning({ id: memberProfiles.id })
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
            featureKey: 'member-profile',
            action: 'member-profile.updated',
            target: { type: 'member-profile', id: current.id },
            details: {
              changedFields: [...changedFields(current, input)],
              previousRevision: current.revision,
              revision: current.revision + 1,
            },
            occurredAt: mutation.occurredAt,
          })
        }

        const profile = await find(memberProfiles.id, current.id, transaction)
        if (!profile) throw new Error('Updated member profile disappeared.')
        return { kind: 'updated', profile } as const
      })
    },

    async search(rawInput) {
      const input = z
        .object({
          query: z.string().trim().max(200).default(''),
          page: z.number().int().min(1).max(100_000).default(1),
          pageSize: z.number().int().min(1).max(50).default(20),
        })
        .strict()
        .parse(rawInput)
      const search = input.query
        ? or(
            ilike(tenantActors.displayName, `%${input.query}%`),
            ilike(tenantActors.email, `%${input.query}%`),
            ilike(tenantActors.phone, `%${input.query}%`),
          )
        : undefined
      const where = and(scopedActor(), search)
      const [[totalRow], rows] = await Promise.all([
        database
          .select({ value: count() })
          .from(memberProfiles)
          .innerJoin(tenantActors, eq(tenantActors.id, memberProfiles.actorId))
          .where(where),
        database
          .select(profileSelection)
          .from(memberProfiles)
          .innerJoin(tenantActors, eq(tenantActors.id, memberProfiles.actorId))
          .where(where)
          .orderBy(asc(tenantActors.displayName), asc(memberProfiles.id))
          .limit(input.pageSize)
          .offset((input.page - 1) * input.pageSize),
      ])
      return {
        items: rows.map((row) => {
          const profile = toProfile(row)
          return {
            memberProfileId: profile.id,
            displayName: profile.displayName,
            email: profile.email,
            phone: profile.phone,
            missingFields: missingFields(profile),
            updatedAt: profile.updatedAt,
          }
        }),
        page: input.page,
        pageSize: input.pageSize,
        total: totalRow?.value ?? 0,
      }
    },
  }
}
