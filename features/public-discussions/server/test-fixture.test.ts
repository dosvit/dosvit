import { describe, expect, it } from 'vitest'

import { createPublicDiscussionsTestFixture } from './test-fixture'

const seededAt = new Date('2026-01-01T00:00:00.000Z')
const municipalities = [
  ['00000000-0000-4000-8000-000000000001', 'Тестова громада'],
  ['00000000-0000-4000-8000-000000000101', 'Веселкова громада'],
  ['00000000-0000-4000-8000-000000000201', 'Обріївська громада'],
] as const

const fixtureEntityIds = (
  fixture: ReturnType<typeof createPublicDiscussionsTestFixture>,
): readonly string[] => [
  ...fixture.categories.map((value) => value.id),
  ...fixture.types.map((value) => value.id),
  ...fixture.tags.map((value) => value.id),
  ...fixture.acts.flatMap((act) => [
    act.id,
    ...act.sections.map((section) => section.id),
  ]),
  ...fixture.consultations.map((value) => value.id),
  ...fixture.comments.map((value) => value.id),
]

describe('Public Discussions test fixture', () => {
  it('is deterministic and contains only explicit fictional data', () => {
    const first = createPublicDiscussionsTestFixture(
      municipalities[0][0],
      municipalities[0][1],
      seededAt,
    )
    const second = createPublicDiscussionsTestFixture(
      municipalities[0][0],
      municipalities[0][1],
      seededAt,
    )

    expect(second).toEqual(first)
    expect(JSON.stringify(first)).toContain('Вигадан')
    expect(JSON.stringify(first)).toContain('.example.test')
    expect(first.acts).toHaveLength(4)
    expect(first.comments).toHaveLength(3)
    expect(first.reactions).toHaveLength(3)
  })

  it('covers complete, sparse, and disabled municipality states', () => {
    const complete = createPublicDiscussionsTestFixture(
      municipalities[0][0],
      municipalities[0][1],
      seededAt,
    )
    const sparse = createPublicDiscussionsTestFixture(
      municipalities[1][0],
      municipalities[1][1],
      seededAt,
    )
    const disabled = createPublicDiscussionsTestFixture(
      municipalities[2][0],
      municipalities[2][1],
      seededAt,
    )

    expect(complete.featureEnabled).toBe(true)
    expect(complete.acts.map((act) => act.lifecycle)).toContain('draft')
    expect(sparse.featureEnabled).toBe(true)
    expect(sparse.acts).toHaveLength(1)
    expect(sparse.comments).toHaveLength(0)
    expect(disabled.featureEnabled).toBe(false)
    expect(disabled.acts.length).toBeGreaterThan(0)
  })

  it('uses municipality-unique stable entity IDs', () => {
    const idSets = municipalities.map(
      ([id, name]) =>
        new Set(
          fixtureEntityIds(
            createPublicDiscussionsTestFixture(id, name, seededAt),
          ),
        ),
    )

    for (let left = 0; left < idSets.length; left += 1) {
      for (let right = left + 1; right < idSets.length; right += 1) {
        expect(
          [...(idSets[left] ?? [])].some((id) => idSets[right]?.has(id)),
        ).toBe(false)
      }
    }
  })

  it('rejects municipalities without an explicit fictional fixture', () => {
    expect(() =>
      createPublicDiscussionsTestFixture(
        '00000000-0000-4000-8000-000000009999',
        'Невідома громада',
        seededAt,
      ),
    ).toThrow(/No Public Discussions test fixture/u)
  })
})
