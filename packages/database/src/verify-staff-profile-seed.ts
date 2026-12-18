import { assertCanonicalRows } from './seed-verification'
import type { StaffProfileTestFixture } from './staff-profile-test-fixture'
import type { staffProfiles } from './tenant/schema'

type SelectRow<Table extends { readonly $inferSelect: unknown }> =
  Table['$inferSelect']

export const assertStaffProfileSeed = (input: {
  readonly fixture: StaffProfileTestFixture
  readonly profiles: readonly SelectRow<typeof staffProfiles>[]
}): void => {
  assertCanonicalRows('Staff Profile', 'profiles', input.profiles, [
    {
      id: input.fixture.id,
      actorId: input.fixture.actorId,
      position: input.fixture.position,
      revision: input.fixture.revision,
      createdAt: input.fixture.createdAt,
      updatedAt: input.fixture.updatedAt,
    },
  ])
}
