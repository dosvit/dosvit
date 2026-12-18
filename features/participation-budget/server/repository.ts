import type {
  ParticipationBudgetPage,
  ParticipationBudgetSettings,
  ParticipationBudgetSettingsUpdate,
  ParticipationBudgetSnapshot,
} from '@dosvit/contracts/participation-budget'

export type ParticipationBudgetMutation = {
  readonly actor: {
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly occurredAt: Date
}

export type ParticipationBudgetAuditEvent = {
  readonly actor: ParticipationBudgetMutation['actor'] & {
    readonly kind: 'authenticated'
  }
  readonly requestId: string
  readonly featureKey: 'participation-budget'
  readonly action: 'participation-budget.settings.updated'
  readonly target: {
    readonly type: 'participation-budget-settings'
    readonly id: 'default'
  }
  readonly details: {
    readonly previousRevision: number
    readonly revision: number
    readonly previousProviderBaseUrl: string | null
    readonly providerBaseUrl: string | null
  }
  readonly occurredAt: Date
}

export type ParticipationBudgetAuditWriter = {
  readonly append: (event: ParticipationBudgetAuditEvent) => Promise<unknown>
}

export type ParticipationBudgetUpdateResult =
  | { readonly kind: 'updated'; readonly value: ParticipationBudgetSettings }
  | { readonly kind: 'revision-conflict' }

export type ParticipationBudgetRepository = {
  readonly page: () => Promise<ParticipationBudgetPage>
  readonly updateSettings: (
    input: ParticipationBudgetSettingsUpdate,
    mutation: ParticipationBudgetMutation,
  ) => Promise<ParticipationBudgetUpdateResult>
}

export type ParticipationBudgetRepositorySeed = {
  readonly municipalityId: string
  readonly settings: ParticipationBudgetSettings
  readonly snapshot: ParticipationBudgetSnapshot | null
}

export type InMemoryParticipationBudgetRepository =
  ParticipationBudgetRepository & {
    readonly listAuditEvents: () => readonly ParticipationBudgetAuditEvent[]
    readonly exportSeed: () => ParticipationBudgetRepositorySeed
  }
