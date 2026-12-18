import type { BudgetSimulatorSettings } from '@dosvit/contracts/budget-simulator'
import { and, eq } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { resolveBudgetSimulatorPresentation } from './provider-policy'
import type {
  BudgetSimulatorAuditWriter,
  BudgetSimulatorRepository,
} from './repository'
import { budgetSimulatorSettings } from './schema'

type SettingsRow = typeof budgetSimulatorSettings.$inferSelect

const toSettings = (row: SettingsRow): BudgetSimulatorSettings => ({
  providerPath: row.providerPath,
  revision: row.revision,
  updatedAt: row.updatedAt.toISOString(),
})

export const createDrizzleBudgetSimulatorRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  createAuditWriter: (
    transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
  ) => BudgetSimulatorAuditWriter,
): BudgetSimulatorRepository => {
  const loadSettings = async (): Promise<SettingsRow> => {
    const rows = await database
      .select()
      .from(budgetSimulatorSettings)
      .where(eq(budgetSimulatorSettings.key, 'default'))
      .limit(2)
    const row = rows[0]
    if (!row || rows.length !== 1) {
      throw new Error('Budget Simulator requires exactly one settings row.')
    }
    return row
  }

  return {
    async page() {
      const settings = toSettings(await loadSettings())
      return {
        settings,
        presentation: resolveBudgetSimulatorPresentation(settings.providerPath),
      }
    },

    async updateSettings(input, mutation) {
      return database.transaction(async (transaction) => {
        const rows = await transaction
          .select()
          .from(budgetSimulatorSettings)
          .where(eq(budgetSimulatorSettings.key, 'default'))
          .limit(2)
        const current = rows[0]
        if (!current || rows.length !== 1) {
          throw new Error('Budget Simulator requires exactly one settings row.')
        }
        if (current.revision !== input.expectedRevision) {
          return { kind: 'revision-conflict' as const }
        }
        const updatedRows = await transaction
          .update(budgetSimulatorSettings)
          .set({
            providerPath: input.providerPath,
            revision: current.revision + 1,
            updatedAt: mutation.occurredAt,
          })
          .where(
            and(
              eq(budgetSimulatorSettings.key, 'default'),
              eq(budgetSimulatorSettings.revision, input.expectedRevision),
            ),
          )
          .returning()
        const updated = updatedRows[0]
        if (!updated) {
          return { kind: 'revision-conflict' as const }
        }
        await createAuditWriter(transaction).append({
          actor: { kind: 'authenticated', ...mutation.actor },
          requestId: mutation.requestId,
          featureKey: 'budget-simulator',
          action: 'budget-simulator.settings.updated',
          target: { type: 'budget-simulator-settings', id: 'default' },
          details: {
            previousRevision: current.revision,
            revision: updated.revision,
            previousProviderPath: current.providerPath,
            providerPath: updated.providerPath,
          },
          occurredAt: mutation.occurredAt,
        })
        return { kind: 'updated' as const, value: toSettings(updated) }
      })
    },
  }
}
