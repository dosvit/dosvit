import { collectManagedImageObjectIds } from '@dosvit/contracts/rich-text'
import { describe, expect, it } from 'vitest'

import { createCalendarTestFixture } from './test-fixture'

const seededAt = new Date('2026-01-01T00:00:00.000Z')
const municipalities = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Вигадана тестова громада',
    territorialUnit: {
      id: '30000000-0000-4000-8000-000000000001',
      label: 'Вигадане тестове місто',
    },
  },
  {
    id: '00000000-0000-4000-8000-000000000101',
    name: 'Вигадана тестова громада Веселка',
    territorialUnit: {
      id: '30000000-0000-4000-8000-000000000101',
      label: 'Вигадане місто Веселка',
    },
  },
  {
    id: '00000000-0000-4000-8000-000000000201',
    name: 'Вигадана тестова громада Обрій',
    territorialUnit: {
      id: '30000000-0000-4000-8000-000000000201',
      label: 'Вигадане місто Обрій',
    },
  },
] as const

describe('Calendar test fixture', () => {
  it('is deterministic and covers lifecycle, time, organizers, and inactive dictionaries', () => {
    const municipality = municipalities[0]
    const first = createCalendarTestFixture(
      municipality.id,
      municipality.name,
      municipality.territorialUnit,
      seededAt,
    )
    const second = createCalendarTestFixture(
      municipality.id,
      municipality.name,
      municipality.territorialUnit,
      seededAt,
    )

    expect(second).toEqual(first)
    expect(first.events).toHaveLength(7)
    expect(new Set(first.events?.map((event) => event.state))).toEqual(
      new Set(['draft', 'published', 'archived']),
    )
    expect(
      first.events?.some(
        (event) =>
          event.state === 'published' &&
          (!event.type.isActive || event.tags.some((tag) => !tag.isActive)),
      ),
    ).toBe(true)
    expect(
      new Set(
        first.events?.flatMap((event) =>
          event.organizer ? [event.organizer.kind] : [],
        ),
      ),
    ).toEqual(new Set(['community-structure-unit', 'enterprise']))
    expect(
      first.events
        ?.map((event) => event.organizer)
        .find((organizer) => organizer?.kind === 'community-structure-unit')
        ?.publicPath,
    ).toMatch(/^\/cc-structure\/unit\//u)
    expect(
      first.storedObjects.every((object) => object.ownerFeature === 'calendar'),
    ).toBe(true)
    expect(
      first.events?.flatMap((event) =>
        collectManagedImageObjectIds(event.body),
      ),
    ).toHaveLength(1)
    expect(JSON.stringify(first)).toContain('.test')
  })

  it('uses municipality-unique stable IDs across all three fixtures', () => {
    const fixtures = municipalities.map((municipality) =>
      createCalendarTestFixture(
        municipality.id,
        municipality.name,
        municipality.territorialUnit,
        seededAt,
      ),
    )
    const idSets = fixtures.map(
      (fixture) =>
        new Set([
          ...fixture.types.map((value) => value.id),
          ...fixture.tags.map((value) => value.id),
          ...(fixture.events ?? []).map((value) => value.id),
          ...fixture.storedObjects.map((value) => value.id),
        ]),
    )
    const [firstIds, secondIds, thirdIds] = idSets
    if (!firstIds || !secondIds || !thirdIds) {
      throw new Error('Calendar fixture ID sets are incomplete.')
    }

    expect([...secondIds].every((id) => !firstIds.has(id))).toBe(true)
    expect([...thirdIds].every((id) => !firstIds.has(id))).toBe(true)
    expect([...thirdIds].every((id) => !secondIds.has(id))).toBe(true)
  })

  it('reuses stable owning-feature references instead of copying identities', () => {
    const municipality = municipalities[0]
    const fixture = createCalendarTestFixture(
      municipality.id,
      municipality.name,
      municipality.territorialUnit,
      seededAt,
    )
    expect(
      fixture.communityStructureUnits.some(
        (unit) => unit.id === '21000000-0000-4000-8000-000000000001',
      ),
    ).toBe(true)
    expect(
      fixture.enterprises.some(
        (enterprise) =>
          enterprise.id === '30000000-0000-4000-8000-000000000011',
      ),
    ).toBe(true)
    expect(
      fixture.newsTags.some(
        (tag) => tag.id === '51000000-0000-4000-8000-000000000060',
      ),
    ).toBe(true)
    expect(
      fixture.documentTags.some(
        (tag) => tag.id === '61000000-0000-4000-8000-000000000031',
      ),
    ).toBe(true)
  })

  it('rejects an unregistered municipality fixture', () => {
    expect(() =>
      createCalendarTestFixture(
        '00000000-0000-4000-8000-000000009999',
        'Невідома громада',
        {
          id: '30000000-0000-4000-8000-000000009999',
          label: 'Невідоме місто',
        },
        seededAt,
      ),
    ).toThrow(/No Calendar test fixture/u)
  })
})
