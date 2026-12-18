import type {
  ParticipationBudgetSettings,
  ParticipationBudgetSnapshot,
} from '@dosvit/contracts/participation-budget'
import { and, asc, eq } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { resolveParticipationBudgetPresentation } from './provider-policy'
import type {
  ParticipationBudgetAuditWriter,
  ParticipationBudgetRepository,
} from './repository'
import {
  participationBudgetProjects,
  participationBudgetSettings,
  participationBudgetSnapshots,
  participationBudgetStages,
} from './schema'

type SettingsRow = typeof participationBudgetSettings.$inferSelect
type SnapshotRow = typeof participationBudgetSnapshots.$inferSelect
type StageRow = typeof participationBudgetStages.$inferSelect
type ProjectRow = typeof participationBudgetProjects.$inferSelect

const toSettings = (row: SettingsRow): ParticipationBudgetSettings => ({
  providerBaseUrl: row.providerBaseUrl,
  revision: row.revision,
  updatedAt: row.updatedAt.toISOString(),
})

const toSnapshot = (
  row: SnapshotRow,
  stages: readonly StageRow[],
  projects: readonly ProjectRow[],
): ParticipationBudgetSnapshot => ({
  providerBaseUrl: row.providerBaseUrl,
  sessionStartsAt: row.sessionStartsAt?.toISOString() ?? null,
  projectsCount: row.projectsCount,
  budget: row.budget,
  capturedAt: row.capturedAt.toISOString(),
  stages: stages.map((stage) => ({
    key: stage.key,
    endsAt: stage.endsAt.toISOString(),
  })),
  projects: projects.map((project) => ({
    id: project.id,
    code: project.code,
    name: project.name,
    createdAt: project.createdAt.toISOString(),
    category:
      project.categoryName === null || project.categoryColor === null
        ? null
        : { name: project.categoryName, color: project.categoryColor },
    status: project.status,
    authorDisplayName: project.authorDisplayName,
    budget: project.budget,
    externalUrl: project.externalUrl,
  })),
})

export const createDrizzleParticipationBudgetRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  createAuditWriter: (
    transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
  ) => ParticipationBudgetAuditWriter,
): ParticipationBudgetRepository => {
  const loadSettings = async (): Promise<SettingsRow> => {
    const rows = await database
      .select()
      .from(participationBudgetSettings)
      .where(eq(participationBudgetSettings.key, 'default'))
      .limit(2)
    const row = rows[0]
    if (!row || rows.length !== 1) {
      throw new Error('Participation Budget requires exactly one settings row.')
    }
    return row
  }

  const loadSnapshot =
    async (): Promise<ParticipationBudgetSnapshot | null> => {
      const rows = await database
        .select()
        .from(participationBudgetSnapshots)
        .where(eq(participationBudgetSnapshots.key, 'current'))
        .limit(2)
      const row = rows[0]
      if (!row) return null
      if (rows.length !== 1) {
        throw new Error(
          'Participation Budget has more than one current snapshot.',
        )
      }
      const [stages, projects] = await Promise.all([
        database
          .select()
          .from(participationBudgetStages)
          .where(eq(participationBudgetStages.snapshotKey, row.key))
          .orderBy(
            asc(participationBudgetStages.sortOrder),
            asc(participationBudgetStages.key),
          ),
        database
          .select()
          .from(participationBudgetProjects)
          .where(eq(participationBudgetProjects.snapshotKey, row.key))
          .orderBy(
            asc(participationBudgetProjects.sortOrder),
            asc(participationBudgetProjects.id),
          )
          .limit(5),
      ])
      if (projects.length > 4) {
        throw new Error(
          'Participation Budget snapshot exceeds four project cards.',
        )
      }
      return toSnapshot(row, stages, projects)
    }

  return {
    async page() {
      const [settings, snapshot] = await Promise.all([
        loadSettings(),
        loadSnapshot(),
      ])
      const value = toSettings(settings)
      return {
        settings: value,
        presentation: resolveParticipationBudgetPresentation(
          value.providerBaseUrl,
          snapshot,
        ),
      }
    },

    async updateSettings(input, mutation) {
      return database.transaction(async (transaction) => {
        const rows = await transaction
          .select()
          .from(participationBudgetSettings)
          .where(eq(participationBudgetSettings.key, 'default'))
          .limit(2)
        const current = rows[0]
        if (!current || rows.length !== 1) {
          throw new Error(
            'Participation Budget requires exactly one settings row.',
          )
        }
        if (current.revision !== input.expectedRevision) {
          return { kind: 'revision-conflict' as const }
        }
        const updatedRows = await transaction
          .update(participationBudgetSettings)
          .set({
            providerBaseUrl: input.providerBaseUrl,
            revision: current.revision + 1,
            updatedAt: mutation.occurredAt,
          })
          .where(
            and(
              eq(participationBudgetSettings.key, 'default'),
              eq(participationBudgetSettings.revision, input.expectedRevision),
            ),
          )
          .returning()
        const updated = updatedRows[0]
        if (!updated) return { kind: 'revision-conflict' as const }

        await createAuditWriter(transaction).append({
          actor: { kind: 'authenticated', ...mutation.actor },
          requestId: mutation.requestId,
          featureKey: 'participation-budget',
          action: 'participation-budget.settings.updated',
          target: { type: 'participation-budget-settings', id: 'default' },
          details: {
            previousRevision: current.revision,
            revision: updated.revision,
            previousProviderBaseUrl: current.providerBaseUrl,
            providerBaseUrl: updated.providerBaseUrl,
          },
          occurredAt: mutation.occurredAt,
        })
        return { kind: 'updated' as const, value: toSettings(updated) }
      })
    },
  }
}
