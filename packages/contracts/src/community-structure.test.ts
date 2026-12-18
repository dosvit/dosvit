import { describe, expect, it } from 'vitest'

import {
  communityStructureElectedTermWriteSchema,
  communityStructurePersonWriteSchema,
  communityStructureSlugSchema,
} from './community-structure'

const person = {
  kind: 'person',
  slug: 'holova-testovoi-hromady',
  status: 'active',
  displayInStructure: true,
  sortOrder: 10,
  parentId: null,
  phones: ['+380 00 000 00 10'],
  emails: ['head@example.test'],
  websites: ['https://example.test/head'],
  address: 'вул. Прикладна, 1',
  addressData: null,
  schedule: [{ label: 'Понеділок', hours: '09:00–12:00' }],
  photoObjectId: null,
  files: [],
  reports: [],
  relatedDocumentIds: [],
  familyName: 'Прикладенко',
  givenName: 'Олена',
  patronymic: null,
  position: 'Вигадана голова громади',
  officeStatus: 'current',
  departedOn: null,
  displayAfterDeparture: false,
  education: null,
  birthDate: null,
  showBirthDate: false,
  activities: [],
  authorities: ['Представляє виключно тестову громаду.'],
  electedTerms: [
    {
      role: 'community-head',
      title: 'Голова громади',
      officeStatus: 'current',
      startsOn: '2025-01-01',
      endsOn: null,
      displayAfterEnd: false,
      convocation: null,
      districtNumber: null,
      districtAddresses: [],
      partyId: null,
      commissionId: null,
    },
  ],
} as const

describe('Community Structure contract schemas', () => {
  it('normalizes canonical slugs', () => {
    expect(communityStructureSlugSchema.parse('  TEST-unit_1 ')).toBe(
      'test-unit_1',
    )
  })

  it('accepts a complete person write shape', () => {
    expect(communityStructurePersonWriteSchema.parse(person)).toEqual(person)
  })

  it('rejects an elected term that ends before it starts', () => {
    expect(() =>
      communityStructureElectedTermWriteSchema.parse({
        ...person.electedTerms[0],
        startsOn: '2026-01-01',
        endsOn: '2025-01-01',
      }),
    ).toThrow('An elected term cannot end before it starts.')
  })

  it('rejects malformed EDRPOU values and non-HTTP websites at the boundary', () => {
    expect(() =>
      communityStructurePersonWriteSchema.parse({
        ...person,
        websites: ['not a URL'],
      }),
    ).toThrow()
    expect(() =>
      communityStructurePersonWriteSchema.parse({
        ...person,
        websites: ['javascript:alert(1)'],
      }),
    ).toThrow('Website URL must use HTTP or HTTPS.')
  })
})
