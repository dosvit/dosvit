import type { MemberProfileTestFixture } from './member-profile-test-fixture'
import { assertCanonicalRows } from './seed-verification'
import type { memberProfiles, tenantActors } from './tenant/schema'

type SelectRow<Table extends { readonly $inferSelect: unknown }> =
  Table['$inferSelect']

export const assertMemberProfileSeed = (input: {
  readonly fixture: MemberProfileTestFixture
  readonly municipalityId: string
  readonly organizationId: string
  readonly actors: readonly SelectRow<typeof tenantActors>[]
  readonly profiles: readonly SelectRow<typeof memberProfiles>[]
}): void => {
  const { fixture, municipalityId, organizationId } = input
  assertCanonicalRows(
    'Member Profile',
    'actors',
    input.actors,
    fixture.actors
      .map((actor) => ({
        ...actor,
        municipalityId,
        logtoSubject: actor.subject,
        logtoOrganizationId: organizationId,
        createdAt: fixture.profiles[0]?.createdAt,
        updatedAt: fixture.profiles[0]?.updatedAt,
      }))
      .map(({ subject: _subject, ...actor }) => actor),
  )
  assertCanonicalRows(
    'Member Profile',
    'profiles',
    input.profiles,
    fixture.profiles.map((profile) => ({
      id: profile.id,
      actorId: profile.actorId,
      birthDate: profile.birthDate,
      registrationAddress: profile.registrationAddress,
      livingAddress: profile.livingAddress,
      socialStatus: profile.socialStatus,
      preferentialCategory: profile.preferentialCategory,
      revision: profile.revision,
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
    })),
  )
}
