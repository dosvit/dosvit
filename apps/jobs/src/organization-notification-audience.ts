import type {
  OrganizationMember,
  OrganizationMembershipPort,
} from '@dosvit/auth-logto/organization-membership'
import type { ReadyMunicipality } from '@dosvit/database/runtime'
import { createTenantActorProjectionRepository } from '@dosvit/database/tenant-actors'
import type * as tenantSchema from '@dosvit/database/tenant-schema'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

export type MunicipalityNotificationAudience = {
  readonly activeMemberActorIds: readonly string[]
  readonly moderatorActorIds: readonly string[]
}

export type MunicipalityNotificationAudienceResolver = {
  resolve(input: {
    readonly database: NodePgDatabase<typeof tenantSchema>
    readonly municipality: ReadyMunicipality
    readonly observedAt: Date
  }): Promise<MunicipalityNotificationAudience>
}

type ActorProjection = {
  readonly id: string
}

type ActorProjectionRepository = {
  project(input: {
    readonly subject: string
    readonly profile: {
      readonly displayName: string | null
      readonly email: string | null
      readonly phone: string | null
    }
    readonly observedAt: Date
  }): Promise<ActorProjection>
}

type ActorProjectionRepositoryFactory = (
  database: NodePgDatabase<typeof tenantSchema>,
  scope: {
    readonly municipalityId: string
    readonly organizationId: string
  },
) => ActorProjectionRepository

const hasMunicipalityRole = (member: OrganizationMember): boolean =>
  member.roles.length > 0

const isModerator = (member: OrganizationMember): boolean =>
  member.roles.includes('manager') || member.roles.includes('admin')

/**
 * Resolves notification audiences from current Logto organization membership
 * and refreshes the municipality-local contact projection used by the durable
 * notification outbox. Suspended and role-less identities are not audiences;
 * a member without email is still projected so delivery remains repairable if
 * Logto gains an email later.
 */
export const createLogtoMunicipalityNotificationAudienceResolver = (
  membership: Pick<OrganizationMembershipPort, 'listMembers'>,
  createProjectionRepository: ActorProjectionRepositoryFactory = createTenantActorProjectionRepository,
): MunicipalityNotificationAudienceResolver => ({
  async resolve({ database, municipality, observedAt }) {
    const organizationId = municipality.logtoOrganizationId
    if (!organizationId) {
      throw new Error(
        'Municipality notification audiences require a Logto organization.',
      )
    }
    const members = (await membership.listMembers(organizationId))
      .filter((member) => !member.isSuspended && hasMunicipalityRole(member))
      .sort((left, right) => left.id.localeCompare(right.id))
    const repository = createProjectionRepository(database, {
      municipalityId: municipality.id,
      organizationId,
    })
    const projected = new Map<string, string>()

    // A node-postgres database session uses one checked-out client for these
    // writes. Keep projection ordering explicit and avoid pretending the work
    // is concurrent when it cannot be.
    for (const member of members) {
      const actor = await repository.project({
        subject: member.id,
        profile: {
          displayName: member.displayName,
          email: member.email,
          phone: null,
        },
        observedAt,
      })
      projected.set(member.id, actor.id)
    }

    return {
      activeMemberActorIds: members.map((member) => {
        const actorId = projected.get(member.id)
        if (!actorId) {
          throw new Error(
            'Logto organization member did not produce a tenant actor projection.',
          )
        }
        return actorId
      }),
      moderatorActorIds: members.flatMap((member) => {
        if (!isModerator(member)) return []
        const actorId = projected.get(member.id)
        if (!actorId) {
          throw new Error(
            'Logto organization moderator did not produce a tenant actor projection.',
          )
        }
        return [actorId]
      }),
    }
  },
})
