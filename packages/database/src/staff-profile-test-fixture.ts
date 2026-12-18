import type { StaffProfile } from '@dosvit/contracts/staff-profile'

import type { TestMunicipalitySeed } from './test-municipality'

export type StaffProfileTestFixture = StaffProfile & {
  readonly actorId: string
}

const profileIds: Readonly<Record<string, string>> = {
  '00000000-0000-4000-8000-000000000001':
    '84000000-0000-4000-8000-000000000100',
  '00000000-0000-4000-8000-000000000101':
    '85000000-0000-4000-8000-000000000100',
  '00000000-0000-4000-8000-000000000201':
    '86000000-0000-4000-8000-000000000100',
}

export const createStaffProfileTestFixture = (
  municipality: TestMunicipalitySeed,
): StaffProfileTestFixture => {
  const id = profileIds[municipality.id]
  if (!id) {
    throw new Error(`No staff-profile fixture exists for ${municipality.id}.`)
  }
  const timestamp = municipality.seededAt.toISOString()
  return {
    id,
    actorId: municipality.actor.id,
    displayName: municipality.actor.displayName,
    email: municipality.actor.email,
    phone: municipality.actor.phone,
    position:
      municipality.id === '00000000-0000-4000-8000-000000000101'
        ? null
        : 'Вигадана керівниця цифрових послуг',
    revision: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
}
