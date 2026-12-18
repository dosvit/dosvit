import type {
  MemberProfile,
  MemberProfileAddress,
} from '@dosvit/contracts/member-profile'

import type { TestMunicipalitySeed } from './test-municipality'

export type MemberProfileTestFixture = {
  readonly scenario: 'rich' | 'sparse' | 'disabled-retained'
  readonly actors: readonly {
    readonly id: string
    readonly subject: string
    readonly displayName: string
    readonly email: string | null
    readonly phone: string | null
  }[]
  readonly profiles: readonly (MemberProfile & { readonly actorId: string })[]
}

const configurations = {
  '00000000-0000-4000-8000-000000000001': {
    prefix: '81000000',
    scenario: 'rich',
  },
  '00000000-0000-4000-8000-000000000101': {
    prefix: '82000000',
    scenario: 'sparse',
  },
  '00000000-0000-4000-8000-000000000201': {
    prefix: '83000000',
    scenario: 'disabled-retained',
  },
} as const

const fixtureId = (prefix: string, suffix: number): string =>
  `${prefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

const address = (
  fixture: TestMunicipalitySeed,
  kind: 'registration' | 'living',
): MemberProfileAddress => ({
  displayLabel: `${fixture.territorialUnit.name}, вул. Вигадана, ${
    kind === 'registration' ? '11' : '15'
  }`,
  provider: 'manual',
  providerPlaceId: null,
  country: 'Україна',
  countryCode: 'UA',
  region: fixture.regionName,
  district: null,
  locality: fixture.territorialUnit.name,
  street: 'вулиця Вигадана',
  building: kind === 'registration' ? '11' : '15',
  apartment: kind === 'registration' ? '7' : null,
  postcode: '00000',
  latitude: null,
  longitude: null,
  territorialUnitId: fixture.territorialUnit.id,
})

export const createMemberProfileTestFixture = (
  fixture: TestMunicipalitySeed,
): MemberProfileTestFixture => {
  const configuration =
    configurations[fixture.id as keyof typeof configurations]
  if (!configuration) {
    throw new Error(`No member-profile fixture exists for ${fixture.id}.`)
  }
  const timestamp = fixture.seededAt.toISOString()
  const primaryActor = {
    id: fixture.actor.id,
    subject: fixture.actor.subject,
    displayName: fixture.actor.displayName,
    email: fixture.actor.email,
    phone: fixture.actor.phone,
  }
  const residentActor = {
    id: fixtureId(configuration.prefix, 2),
    subject: `fictional_member_${fixture.key}`,
    displayName: `Вигаданий мешканець · ${fixture.shortName}`,
    email: `member.${fixture.key}@example.test`,
    phone: '+380 00 000 20 20',
  }
  const actors =
    configuration.scenario === 'rich'
      ? [primaryActor, residentActor]
      : [primaryActor]
  const profiles = actors.map((actor, index) => {
    const sparse = configuration.scenario === 'sparse'
    return {
      id: fixtureId(configuration.prefix, 100 + index),
      actorId: actor.id,
      displayName: actor.displayName,
      email: actor.email,
      phone: actor.phone,
      birthDate: sparse ? null : index === 0 ? '1988-04-12' : '1994-09-03',
      registrationAddress: sparse ? null : address(fixture, 'registration'),
      livingAddress:
        sparse || configuration.scenario === 'disabled-retained'
          ? null
          : address(fixture, 'living'),
      socialStatus: sparse ? null : 'Член територіальної громади',
      preferentialCategory:
        configuration.scenario === 'rich' && index === 1
          ? 'Вигадана тестова категорія'
          : null,
      revision: configuration.scenario === 'disabled-retained' ? 2 : 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
  })

  return {
    scenario: configuration.scenario,
    actors,
    profiles,
  }
}
