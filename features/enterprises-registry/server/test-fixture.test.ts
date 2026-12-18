import { describe, expect, it } from 'vitest'

import { createInMemoryEnterprisesRegistryRepository } from './in-memory-repository'
import { createEnterprisesRegistryTestFixture } from './test-fixture'

const municipalities = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Вигадана тестова громада',
  },
  {
    id: '00000000-0000-4000-8000-000000000101',
    name: 'Вигадана тестова громада Веселка',
  },
  {
    id: '00000000-0000-4000-8000-000000000201',
    name: 'Вигадана тестова громада Обрій',
  },
] as const

describe('Enterprises Registry test fixtures', () => {
  it('are deterministic and distinct for all three test municipalities', () => {
    const seededAt = new Date('2026-01-01T00:00:00.000Z')
    const fixtures = municipalities.map((municipality) =>
      createEnterprisesRegistryTestFixture(
        municipality.id,
        municipality.name,
        seededAt,
      ),
    )

    expect(
      createEnterprisesRegistryTestFixture(
        municipalities[0].id,
        municipalities[0].name,
        seededAt,
      ),
    ).toEqual(fixtures[0])
    expect(
      new Set(
        fixtures.flatMap((fixture) => fixture.enterprises.map(({ id }) => id)),
      ).size,
    ).toBe(6)
    expect(
      new Set(fixtures.map((fixture) => fixture.seededAuditEventId)).size,
    ).toBe(3)
    for (const fixture of fixtures) {
      expect(fixture.sectors).toHaveLength(2)
      expect(fixture.ownershipTypes).toHaveLength(2)
      expect(fixture.enterprises).toHaveLength(2)
      expect(fixture.enterprises[0]?.schedule).toHaveLength(1)
      expect(
        fixture.enterprises[0]?.offerings.map((offering) => offering.kind),
      ).toEqual(['product', 'service'])
    }
  })

  it('keeps inactive fixture data out of the public directory', async () => {
    const fixture = createEnterprisesRegistryTestFixture(
      municipalities[0].id,
      municipalities[0].name,
      new Date('2026-01-01T00:00:00.000Z'),
    )
    const repository = createInMemoryEnterprisesRegistryRepository(fixture)

    const result = await repository.listPublic({
      page: 1,
      pageSize: 20,
      sectorIds: [],
      ownershipTypeIds: [],
      territorialUnitIds: [],
    })

    expect(result.total).toBe(1)
    expect(result.items[0]?.status).toBe('active')
  })
})
