import { describe, expect, it } from 'vitest'

import { createServicesTestFixture } from './test-fixture'

const municipalities = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Вигадана тестова громада',
    featureEnabled: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000101',
    name: 'Вигадана тестова громада Веселка',
    featureEnabled: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000201',
    name: 'Вигадана тестова громада Обрій',
    featureEnabled: false,
  },
] as const
const seededAt = new Date('2026-01-01T00:00:00.000Z')

describe('Services test fixture', () => {
  it('is deterministic and tenant-unique across the three-municipality fleet', () => {
    const fixtures = municipalities.map((municipality) =>
      createServicesTestFixture(municipality.id, municipality.name, seededAt),
    )

    for (const [index, fixture] of fixtures.entries()) {
      const municipality = municipalities[index]
      expect(
        createServicesTestFixture(
          municipality?.id ?? '',
          municipality?.name ?? '',
          seededAt,
        ),
      ).toEqual(fixture)
      expect(fixture.featureEnabled).toBe(municipality?.featureEnabled)
      expect(fixture.sections).toHaveLength(3)
      expect(fixture.items.map((item) => item.state)).toEqual([
        'published',
        'published',
        'draft',
        'archived',
      ])
      expect(fixture.storedObjects).toEqual([
        expect.objectContaining({
          municipalityId: municipality?.id,
          ownerFeature: 'services',
          state: 'ready',
        }),
      ])
    }

    const allIds = fixtures.flatMap((fixture) => [
      ...fixture.sections.map((section) => section.id),
      ...fixture.items.map((item) => item.id),
      ...fixture.storedObjects.map((object) => object.id),
    ])
    expect(new Set(allIds)).toHaveLength(allIds.length)
  })

  it('covers hierarchy, content groups, dependencies, and derived tariffs', () => {
    const fixture = createServicesTestFixture(
      municipalities[0].id,
      municipalities[0].name,
      seededAt,
    )
    const roots = fixture.sections.filter(
      (section) => section.parentId === null,
    )
    const child = fixture.sections.find((section) => section.parentId !== null)
    const internal = fixture.items.find(
      (item) => item.kind === 'internal' && item.state === 'published',
    )

    expect(roots).toHaveLength(2)
    expect(child?.parentId).toBe(roots[1]?.id)
    expect(internal).toMatchObject({
      onlineLinks: [expect.any(Object)],
      regulatoryLinks: [expect.any(Object)],
      rates: [expect.any(Object), expect.any(Object)],
      providerIds: [expect.any(String)],
      relatedDocumentIds: [expect.any(String)],
      rateRegulationDocumentIds: [expect.any(String)],
      templates: [expect.objectContaining({ objectId: expect.any(String) })],
      ratesUpdatedAt: '2026-01-01T01:00:00.000Z',
    })
    expect(fixture.communityStructureUnits).not.toHaveLength(0)
    expect(fixture.enterprises).not.toHaveLength(0)
    expect(fixture.newsTags).not.toHaveLength(0)
    expect(fixture.documentTags).not.toHaveLength(0)
    expect(fixture.documents).not.toHaveLength(0)
  })

  it('fails closed for an unknown municipality', () => {
    expect(() =>
      createServicesTestFixture(
        '00000000-0000-4000-8000-000000000999',
        'Невідома громада',
        seededAt,
      ),
    ).toThrow('No Services test fixture')
  })
})
