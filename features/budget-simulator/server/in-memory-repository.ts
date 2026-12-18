import type { BudgetSimulatorSettings } from '@dosvit/contracts/budget-simulator'

import { resolveBudgetSimulatorPresentation } from './provider-policy'
import type {
  BudgetSimulatorAuditEvent,
  BudgetSimulatorAuditWriter,
  BudgetSimulatorRepositorySeed,
  InMemoryBudgetSimulatorRepository,
} from './repository'

const cloneSettings = (
  settings: BudgetSimulatorSettings,
): BudgetSimulatorSettings => ({ ...settings })

export const createInMemoryBudgetSimulatorRepository = (
  seed: BudgetSimulatorRepositorySeed,
  auditWriter?: BudgetSimulatorAuditWriter,
): InMemoryBudgetSimulatorRepository => {
  let settings = cloneSettings(seed.settings)
  const auditEvents: BudgetSimulatorAuditEvent[] = []

  return {
    async page() {
      return {
        settings: cloneSettings(settings),
        presentation: resolveBudgetSimulatorPresentation(settings.providerPath),
      }
    },

    async updateSettings(input, mutation) {
      if (settings.revision !== input.expectedRevision) {
        return { kind: 'revision-conflict' }
      }
      const next: BudgetSimulatorSettings = {
        providerPath: input.providerPath,
        revision: settings.revision + 1,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      const event: BudgetSimulatorAuditEvent = {
        actor: { kind: 'authenticated', ...mutation.actor },
        requestId: mutation.requestId,
        featureKey: 'budget-simulator',
        action: 'budget-simulator.settings.updated',
        target: { type: 'budget-simulator-settings', id: 'default' },
        details: {
          previousRevision: settings.revision,
          revision: next.revision,
          previousProviderPath: settings.providerPath,
          providerPath: next.providerPath,
        },
        occurredAt: mutation.occurredAt,
      }
      await auditWriter?.append(event)
      auditEvents.push(structuredClone(event))
      settings = next
      return { kind: 'updated', value: cloneSettings(settings) }
    },

    listAuditEvents() {
      return auditEvents.map((event) => structuredClone(event))
    },

    exportSeed() {
      return {
        municipalityId: seed.municipalityId,
        settings: cloneSettings(settings),
      }
    },
  }
}
