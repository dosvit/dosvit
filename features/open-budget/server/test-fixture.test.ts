import { describe, expect, it } from 'vitest'

import { createOpenBudgetTestFixture } from './test-fixture'

const seededAt = new Date('2026-01-01T00:00:00.000Z')

describe('Open Budget fictional fleet fixture', () => {
  it('is deterministic and covers rich, sparse, and disabled retention', () => {
    const ids = [
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000101',
      '00000000-0000-4000-8000-000000000201',
    ]
    const fixtures = ids.map((id) =>
      createOpenBudgetTestFixture(id, 'Вигадана громада', seededAt),
    )
    expect(fixtures.map(({ scenario }) => scenario)).toEqual([
      'rich',
      'sparse',
      'disabled-retained',
    ])
    expect(fixtures.map(({ featureEnabled }) => featureEnabled)).toEqual([
      true,
      true,
      false,
    ])
    expect(fixtures[0]?.classifiers).not.toHaveLength(0)
    expect(fixtures[0]?.attachments).toEqual([
      expect.objectContaining({
        mediaType: 'application/pdf',
        sort: 0,
      }),
    ])
    expect(fixtures[1]?.attachments).toEqual([])
    expect(fixtures[1]?.officialProjections).toHaveLength(1)
    expect(fixtures[1]?.settings.officialBudgetId).toMatch(/^\d{10}$/u)
    expect(fixtures[2]?.periods).not.toHaveLength(0)
    expect(
      createOpenBudgetTestFixture(ids[0] ?? '', 'Вигадана громада', seededAt),
    ).toEqual(fixtures[0])
  })

  it('uses fictional links and no credentials', () => {
    const fixture = createOpenBudgetTestFixture(
      '00000000-0000-4000-8000-000000000101',
      'Вигадана громада',
      seededAt,
    )
    expect(fixture.officialProjections[0]?.externalUrl).toContain(
      '.example.test/',
    )
    expect(JSON.stringify(fixture)).not.toMatch(/token|password|secret/iu)
  })
})
