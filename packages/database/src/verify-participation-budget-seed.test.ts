import { createParticipationBudgetTestFixture } from '@dosvit/participation-budget/server/test-fixture'
import { describe, expect, it } from 'vitest'

import { testMunicipalities } from './test-municipality-fleet'
import { assertParticipationBudgetSeed } from './verify-participation-budget-seed'

const rowsFor = (municipality: (typeof testMunicipalities)[number]) => {
  const fixture = createParticipationBudgetTestFixture(
    municipality.id,
    municipality.seededAt,
  )
  return {
    fixture,
    rows: {
      settings: [
        {
          key: 'default',
          providerBaseUrl: fixture.settings.providerBaseUrl,
          revision: fixture.settings.revision,
          createdAt: municipality.seededAt,
          updatedAt: new Date(fixture.settings.updatedAt),
        },
      ],
      snapshots: fixture.snapshot
        ? [
            {
              key: 'current',
              providerBaseUrl: fixture.snapshot.providerBaseUrl,
              sessionStartsAt: fixture.snapshot.sessionStartsAt
                ? new Date(fixture.snapshot.sessionStartsAt)
                : null,
              projectsCount: fixture.snapshot.projectsCount,
              budget: fixture.snapshot.budget,
              capturedAt: new Date(fixture.snapshot.capturedAt),
            },
          ]
        : [],
      stages: (fixture.snapshot?.stages ?? []).map((stage, sortOrder) => ({
        snapshotKey: 'current',
        key: stage.key,
        endsAt: new Date(stage.endsAt),
        sortOrder,
      })),
      projects: (fixture.snapshot?.projects ?? []).map(
        (project, sortOrder) => ({
          id: project.id,
          snapshotKey: 'current',
          code: project.code,
          name: project.name,
          createdAt: new Date(project.createdAt),
          categoryName: project.category?.name ?? null,
          categoryColor: project.category?.color ?? null,
          status: project.status,
          authorDisplayName: project.authorDisplayName,
          budget: project.budget,
          externalUrl: project.externalUrl,
          sortOrder,
        }),
      ),
    },
  } as const
}

describe('Participation Budget seed verification', () => {
  it('accepts exact rich, sparse, and disabled-retained data', () => {
    for (const municipality of testMunicipalities) {
      const { fixture, rows } = rowsFor(municipality)
      expect(() =>
        assertParticipationBudgetSeed({
          fixture,
          rows,
          seededAt: municipality.seededAt,
        }),
      ).not.toThrow()
    }
  })

  it('rejects missing, additional, or changed rows', () => {
    const municipality = testMunicipalities[0]
    if (!municipality) throw new Error('Expected test municipality.')
    const { fixture, rows } = rowsFor(municipality)

    expect(() =>
      assertParticipationBudgetSeed({
        fixture,
        rows: { ...rows, settings: [] },
        seededAt: municipality.seededAt,
      }),
    ).toThrow(/Participation Budget seed differs/)
    expect(() =>
      assertParticipationBudgetSeed({
        fixture,
        rows: {
          ...rows,
          projects: rows.projects.map((row, index) =>
            index === 0 ? { ...row, budget: '1.00' } : row,
          ),
        },
        seededAt: municipality.seededAt,
      }),
    ).toThrow(/Participation Budget seed differs/)
  })
})
