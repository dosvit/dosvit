import { describe, expect, it } from 'vitest'

import { createLandingTestFixture } from './test-fixture'

const seededAt = new Date('2026-01-01T08:00:00.000Z')
const municipalities = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Тестова громада',
  },
  {
    id: '00000000-0000-4000-8000-000000000101',
    name: 'Громада Веселка',
  },
  {
    id: '00000000-0000-4000-8000-000000000201',
    name: 'Громада Обрій',
  },
] as const

describe('Landing test fixture', () => {
  it('is deterministic for all three fictional municipalities', () => {
    for (const municipality of municipalities) {
      expect(
        createLandingTestFixture(municipality.id, municipality.name, seededAt),
      ).toEqual(
        createLandingTestFixture(municipality.id, municipality.name, seededAt),
      )
    }
  })

  it('keeps identities and object keys municipality-specific', () => {
    const fixtures = municipalities.map((municipality) =>
      createLandingTestFixture(municipality.id, municipality.name, seededAt),
    )
    const rowIds = fixtures.flatMap((fixture) => [
      ...fixture.informers.map((item) => item.id),
      ...fixture.shortcuts.map((item) => item.id),
      ...fixture.sections.map((item) => item.id),
      ...fixture.partners.map((item) => item.id),
      ...fixture.usefulLinks.map((item) => item.id),
      ...fixture.storedObjects.map((item) => item.id),
    ])

    expect(new Set(rowIds).size).toBe(rowIds.length)
    for (const fixture of fixtures) {
      expect(
        fixture.storedObjects.every(
          (object) =>
            object.municipalityId === fixture.municipalityId &&
            object.objectKey.includes(`/${fixture.municipalityId}/landing/`) &&
            object.imageUrl.includes('.example.test/'),
        ),
      ).toBe(true)
    }
  })

  it('contains public, inactive, dormant, and file-lifecycle cases', () => {
    const fixture = createLandingTestFixture(
      municipalities[0].id,
      municipalities[0].name,
      seededAt,
    )

    expect(fixture.informers).toHaveLength(3)
    expect(fixture.shortcuts).toHaveLength(4)
    expect(
      fixture.sections.some(
        (section) => section.contributionKey === 'links.external-links',
      ),
    ).toBe(true)
    expect(
      fixture.sections.some(
        (section) => section.contributionKey === 'survey.latest-surveys',
      ),
    ).toBe(true)
    expect(
      fixture.partners.filter((partner) => !partner.isActive),
    ).toHaveLength(1)
    expect(fixture.usefulLinks.filter((link) => !link.isActive)).toHaveLength(1)
    expect(
      fixture.storedObjects.some((object) => object.state === 'pending'),
    ).toBe(true)
  })

  it('rejects municipalities outside the registered fleet', () => {
    expect(() =>
      createLandingTestFixture(
        '00000000-0000-4000-8000-000000000999',
        'Невідома громада',
        seededAt,
      ),
    ).toThrow(/No Landing test fixture/u)
  })
})
