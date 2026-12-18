import type { ParticipationBudgetTestFixture } from '@dosvit/participation-budget/server/test-fixture'

import { assertCanonicalRows } from './seed-verification'
import type {
  participationBudgetProjects,
  participationBudgetSettings,
  participationBudgetSnapshots,
  participationBudgetStages,
} from './tenant/schema'

type SelectRow<Table extends { readonly $inferSelect: unknown }> =
  Table['$inferSelect']

export type ParticipationBudgetSeedRows = {
  readonly settings: readonly SelectRow<typeof participationBudgetSettings>[]
  readonly snapshots: readonly SelectRow<typeof participationBudgetSnapshots>[]
  readonly stages: readonly SelectRow<typeof participationBudgetStages>[]
  readonly projects: readonly SelectRow<typeof participationBudgetProjects>[]
}

export const assertParticipationBudgetSeed = (input: {
  readonly fixture: ParticipationBudgetTestFixture
  readonly rows: ParticipationBudgetSeedRows
  readonly seededAt: Date
}): void => {
  const { fixture, rows, seededAt } = input
  assertCanonicalRows('Participation Budget', 'settings', rows.settings, [
    {
      key: 'default',
      providerBaseUrl: fixture.settings.providerBaseUrl,
      revision: fixture.settings.revision,
      createdAt: seededAt.toISOString(),
      updatedAt: fixture.settings.updatedAt,
    },
  ])
  assertCanonicalRows(
    'Participation Budget',
    'snapshots',
    rows.snapshots,
    fixture.snapshot
      ? [
          {
            key: 'current',
            providerBaseUrl: fixture.snapshot.providerBaseUrl,
            sessionStartsAt: fixture.snapshot.sessionStartsAt,
            projectsCount: fixture.snapshot.projectsCount,
            budget: fixture.snapshot.budget,
            capturedAt: fixture.snapshot.capturedAt,
          },
        ]
      : [],
  )
  assertCanonicalRows(
    'Participation Budget',
    'stages',
    rows.stages,
    (fixture.snapshot?.stages ?? []).map((stage, sortOrder) => ({
      snapshotKey: 'current',
      key: stage.key,
      endsAt: stage.endsAt,
      sortOrder,
    })),
  )
  assertCanonicalRows(
    'Participation Budget',
    'projects',
    rows.projects,
    (fixture.snapshot?.projects ?? []).map((project, sortOrder) => ({
      id: project.id,
      snapshotKey: 'current',
      code: project.code,
      name: project.name,
      createdAt: project.createdAt,
      categoryName: project.category?.name ?? null,
      categoryColor: project.category?.color ?? null,
      status: project.status,
      authorDisplayName: project.authorDisplayName,
      budget: project.budget,
      externalUrl: project.externalUrl,
      sortOrder,
    })),
  )
}
