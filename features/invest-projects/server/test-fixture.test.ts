import { describe, expect, it } from 'vitest'

import { createInvestmentProjectsTestFixture } from './test-fixture'

const seededAt = new Date('2026-01-01T00:00:00.000Z')

describe('Investment Projects test fixtures', () => {
  it('is deterministic and covers the full municipality scenario', () => {
    const first = createInvestmentProjectsTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      seededAt,
    )
    const second = createInvestmentProjectsTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      seededAt,
    )

    expect(second).toEqual(first)
    expect(first.featureEnabled).toBe(true)
    expect(first.sourceVariant).toBe('prisma-2.1.2-beta.7')
    expect(first.projects).toHaveLength(7)
    expect(first.projects?.map((project) => project.lifecycle)).toEqual([
      'published',
      'published',
      'published',
      'draft',
      'archived',
      'published',
      'published',
    ])
    expect(
      first.projects?.some(
        (project) => BigInt(project.budgetAmount) > 2_147_483_647n,
      ),
    ).toBe(true)
    expect(first.objectFixtures).toHaveLength(5)
    expect(
      first.objectFixtures.every(
        (item) =>
          Buffer.from(item.bytesBase64, 'base64').byteLength ===
          item.object.sizeBytes,
      ),
    ).toBe(true)
  })

  it('models disabled-with-data and absent municipalities separately', () => {
    const veselka = createInvestmentProjectsTestFixture(
      '00000000-0000-4000-8000-000000000101',
      'Вигадана тестова громада Веселка',
      seededAt,
    )
    const obrii = createInvestmentProjectsTestFixture(
      '00000000-0000-4000-8000-000000000201',
      'Вигадана тестова громада Обрій',
      seededAt,
    )

    expect(veselka).toMatchObject({
      featureEnabled: false,
      sourceVariant: 'prisma-2.1.2-beta.5',
    })
    expect(veselka.projects).toHaveLength(1)
    expect(veselka.migrationCases).toContain('singular-address-fallback')
    expect(obrii).toMatchObject({
      featureEnabled: false,
      sourceVariant: 'absent',
      projects: [],
    })
  })

  it('keeps all feature identities municipality-unique', () => {
    const hromada = createInvestmentProjectsTestFixture(
      '00000000-0000-4000-8000-000000000001',
      'Вигадана тестова громада',
      seededAt,
    )
    const veselka = createInvestmentProjectsTestFixture(
      '00000000-0000-4000-8000-000000000101',
      'Вигадана тестова громада Веселка',
      seededAt,
    )
    const hromadaIds = new Set([
      ...(hromada.categories ?? []).map((item) => item.id),
      ...(hromada.fundingSources ?? []).map((item) => item.id),
      ...(hromada.tags ?? []).map((item) => item.id),
      ...(hromada.projects ?? []).map((item) => item.id),
    ])
    const veselkaIds = [
      ...(veselka.categories ?? []).map((item) => item.id),
      ...(veselka.fundingSources ?? []).map((item) => item.id),
      ...(veselka.tags ?? []).map((item) => item.id),
      ...(veselka.projects ?? []).map((item) => item.id),
    ]

    expect(veselkaIds.every((id) => !hromadaIds.has(id))).toBe(true)
  })

  it('rejects municipalities outside the shared platform fleet', () => {
    expect(() =>
      createInvestmentProjectsTestFixture(
        '00000000-0000-4000-8000-000000009999',
        'Невідома громада',
        seededAt,
      ),
    ).toThrow(/No Investment Projects test fixture/u)
  })
})
