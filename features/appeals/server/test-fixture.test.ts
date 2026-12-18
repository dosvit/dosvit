import { describe, expect, it } from 'vitest'

import { createAppealsTestFixture } from './test-fixture'

const createdAt = new Date('2026-01-01T00:00:00.000Z')

describe('Appeals fictional municipality fixtures', () => {
  it('builds repeatable rich, sparse, and disabled-retained slices', () => {
    const rich = createAppealsTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      createdAt,
    )
    const repeated = createAppealsTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      createdAt,
    )
    const sparse = createAppealsTestFixture(
      '00000000-0000-4000-8000-000000000101',
      'Вигадана громада Веселка',
      createdAt,
    )
    const disabled = createAppealsTestFixture(
      '00000000-0000-4000-8000-000000000201',
      'Вигадана громада Обрій',
      createdAt,
    )

    expect(repeated).toEqual(rich)
    expect(rich).toMatchObject({
      scenario: 'rich',
      featureEnabled: true,
      numberSequence: 4,
    })
    expect(new Set(rich.appeals.map((appeal) => appeal.type))).toEqual(
      new Set(['proposal', 'complaint', 'application']),
    )
    expect(
      rich.appeals.some(
        (appeal) =>
          appeal.source === 'admin' &&
          appeal.author.actorId !== appeal.submittedBy.actorId,
      ),
    ).toBe(true)
    expect(sparse).toMatchObject({
      scenario: 'sparse',
      featureEnabled: true,
      hotline: null,
    })
    expect(sparse.appeals[0]).toMatchObject({
      isPublic: true,
      responsible: { isHistorical: true },
    })
    expect(sparse.notifications[0]?.state).toBe('failed')
    expect(disabled.featureEnabled).toBe(false)
    expect(disabled.appeals).toHaveLength(1)
    expect(
      new Set(
        [rich, sparse, disabled].flatMap((fixture) =>
          fixture.storedObjects.map((object) => object.id),
        ),
      ).size,
    ).toBe(
      rich.storedObjects.length +
        sparse.storedObjects.length +
        disabled.storedObjects.length,
    )
  })

  it('rejects unregistered municipalities', () => {
    expect(() =>
      createAppealsTestFixture(
        'ffffffff-ffff-4fff-8fff-ffffffffffff',
        'Незареєстрована громада',
        createdAt,
      ),
    ).toThrow(/unregistered municipality/u)
  })
})
