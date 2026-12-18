import type {
  ParticipationBudgetSettings,
  ParticipationBudgetSnapshot,
} from '@dosvit/contracts/participation-budget'

import { resolveParticipationBudgetPresentation } from './provider-policy'
import type {
  InMemoryParticipationBudgetRepository,
  ParticipationBudgetAuditEvent,
  ParticipationBudgetAuditWriter,
  ParticipationBudgetRepositorySeed,
} from './repository'

const cloneSettings = (
  settings: ParticipationBudgetSettings,
): ParticipationBudgetSettings => ({ ...settings })

const cloneSnapshot = (
  snapshot: ParticipationBudgetSnapshot | null,
): ParticipationBudgetSnapshot | null =>
  snapshot === null ? null : structuredClone(snapshot)

export const createInMemoryParticipationBudgetRepository = (
  seed: ParticipationBudgetRepositorySeed,
  auditWriter?: ParticipationBudgetAuditWriter,
): InMemoryParticipationBudgetRepository => {
  let settings = cloneSettings(seed.settings)
  const snapshot = cloneSnapshot(seed.snapshot)
  const auditEvents: ParticipationBudgetAuditEvent[] = []

  return {
    async page() {
      const currentSettings = cloneSettings(settings)
      return {
        settings: currentSettings,
        presentation: resolveParticipationBudgetPresentation(
          currentSettings.providerBaseUrl,
          cloneSnapshot(snapshot),
        ),
      }
    },

    async updateSettings(input, mutation) {
      if (settings.revision !== input.expectedRevision) {
        return { kind: 'revision-conflict' }
      }
      const next: ParticipationBudgetSettings = {
        providerBaseUrl: input.providerBaseUrl,
        revision: settings.revision + 1,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      const event: ParticipationBudgetAuditEvent = {
        actor: { kind: 'authenticated', ...mutation.actor },
        requestId: mutation.requestId,
        featureKey: 'participation-budget',
        action: 'participation-budget.settings.updated',
        target: { type: 'participation-budget-settings', id: 'default' },
        details: {
          previousRevision: settings.revision,
          revision: next.revision,
          previousProviderBaseUrl: settings.providerBaseUrl,
          providerBaseUrl: next.providerBaseUrl,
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
        snapshot: cloneSnapshot(snapshot),
      }
    },
  }
}
