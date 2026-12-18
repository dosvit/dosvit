import { describe, expect, it } from 'vitest'

import { createJobsTestFixture } from './test-fixture'

const createdAt = new Date('2026-01-01T00:00:00.000Z')
const territorialUnit = (suffix: string) => ({
  id: `00000000-0000-4000-8000-${suffix}`,
  label: 'Неіснуючий тестовий старостинський округ',
})

describe('Jobs fictional municipality fixtures', () => {
  it('builds repeatable rich, sparse, and disabled-retained slices', () => {
    const rich = createJobsTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      territorialUnit('000000009001'),
      createdAt,
    )
    const repeated = createJobsTestFixture(
      rich.municipalityId,
      'Вигадана тестова громада',
      territorialUnit('000000009001'),
      createdAt,
    )
    const sparse = createJobsTestFixture(
      '00000000-0000-4000-8000-000000000101',
      'Вигадана громада Веселка',
      territorialUnit('000000009101'),
      createdAt,
    )
    const disabled = createJobsTestFixture(
      '00000000-0000-4000-8000-000000000201',
      'Вигадана громада Обрій',
      territorialUnit('000000009201'),
      createdAt,
    )

    expect(repeated).toEqual(rich)
    expect(rich).toMatchObject({
      featureEnabled: true,
      scenario: 'rich',
    })
    expect(new Set(rich.vacancies.map(({ state }) => state))).toEqual(
      new Set(['draft', 'published', 'archived']),
    )
    expect(new Set(rich.applications.map(({ status }) => status))).toEqual(
      new Set(['new', 'in-work', 'rejected', 'participation', 'winner']),
    )
    expect(rich.applications.some(({ resume }) => resume.kind === 'file')).toBe(
      true,
    )
    expect(
      rich.reminders
        ?.filter(({ state }) => state === 'pending')
        .every((reminder) =>
          rich.outboxIntents?.some(
            (intent) => intent.idempotencyKey === reminder.idempotencyKey,
          ),
        ),
    ).toBe(true)
    expect(sparse).toMatchObject({
      featureEnabled: true,
      scenario: 'sparse',
      settings: { addressMode: 'none' },
    })
    expect(
      sparse.applications.every(({ resume }) => resume.kind === 'text'),
    ).toBe(true)
    expect(disabled.featureEnabled).toBe(false)
    expect(disabled.vacancies.length).toBeGreaterThan(0)
    expect(disabled.applications.length).toBeGreaterThan(0)
  })

  it('keeps every tenant-owned identity isolated', () => {
    const fixtures = [
      createJobsTestFixture(
        '00000000-0000-4000-8000-000000000001',
        'Вигадана тестова громада',
        territorialUnit('000000009001'),
        createdAt,
      ),
      createJobsTestFixture(
        '00000000-0000-4000-8000-000000000101',
        'Вигадана громада Веселка',
        territorialUnit('000000009101'),
        createdAt,
      ),
      createJobsTestFixture(
        '00000000-0000-4000-8000-000000000201',
        'Вигадана громада Обрій',
        territorialUnit('000000009201'),
        createdAt,
      ),
    ]
    const ids = fixtures.flatMap((fixture) => [
      ...fixture.categories.map(({ id }) => id),
      ...fixture.vacancies.map(({ id }) => id),
      ...fixture.applications.map(({ id }) => id),
      ...fixture.storedObjects.map(({ id }) => id),
    ])
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('rejects unregistered municipalities', () => {
    expect(() =>
      createJobsTestFixture(
        'ffffffff-ffff-4fff-8fff-ffffffffffff',
        'Незареєстрована громада',
        territorialUnit('000000009999'),
        createdAt,
      ),
    ).toThrow(/No Jobs test fixture/u)
  })
})
