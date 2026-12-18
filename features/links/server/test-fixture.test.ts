import { describe, expect, it } from 'vitest'

import { createLinksTestFixture } from './test-fixture'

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

describe('Links test fixture', () => {
  it('is deterministic for every fictional municipality', () => {
    for (const municipality of municipalities) {
      expect(
        createLinksTestFixture(municipality.id, municipality.name),
      ).toEqual(createLinksTestFixture(municipality.id, municipality.name))
    }
  })

  it('uses unique fixed identities across the three databases', () => {
    const ids = municipalities.flatMap((municipality) =>
      createLinksTestFixture(municipality.id, municipality.name).links.map(
        (link) => link.id,
      ),
    )

    expect(ids).toHaveLength(9)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('contains two active protocol variants and one inactive row', () => {
    for (const municipality of municipalities) {
      const { links } = createLinksTestFixture(
        municipality.id,
        municipality.name,
      )

      expect(links.map((link) => link.isActive)).toEqual([true, true, false])
      expect(links[0]?.url).toMatch(/^https:\/\//u)
      expect(links[1]?.url).toMatch(/^http:\/\//u)
      expect(links.map((link) => link.createdAt)).toEqual([
        '2026-01-01T08:00:00.000Z',
        '2026-01-01T09:00:00.000Z',
        '2026-01-01T10:00:00.000Z',
      ])
    }
  })

  it('rejects municipalities outside the fixed test fleet', () => {
    expect(() =>
      createLinksTestFixture(
        '00000000-0000-4000-8000-000000000999',
        'Невідома громада',
      ),
    ).toThrow(/No Links test fixture/u)
  })
})
