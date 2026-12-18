import type {
  BudgetSimulatorPage,
  BudgetSimulatorSettings,
  BudgetSimulatorSettingsUpdate,
} from '@dosvit/contracts/budget-simulator'

export type BudgetSimulatorMutation = {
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

export type BudgetSimulatorAuditEvent = {
  readonly actor: BudgetSimulatorMutation['actor'] & {
    readonly kind: 'authenticated'
  }
  readonly requestId: string
  readonly featureKey: 'budget-simulator'
  readonly action: 'budget-simulator.settings.updated'
  readonly target: {
    readonly type: 'budget-simulator-settings'
    readonly id: 'default'
  }
  readonly details: {
    readonly previousRevision: number
    readonly revision: number
    readonly previousProviderPath: string | null
    readonly providerPath: string | null
  }
  readonly occurredAt: Date
}

export type BudgetSimulatorAuditWriter = {
  readonly append: (event: BudgetSimulatorAuditEvent) => Promise<unknown>
}

export type BudgetSimulatorUpdateResult =
  | { readonly kind: 'updated'; readonly value: BudgetSimulatorSettings }
  | { readonly kind: 'revision-conflict' }

export type BudgetSimulatorRepository = {
  readonly page: () => Promise<BudgetSimulatorPage>
  readonly updateSettings: (
    input: BudgetSimulatorSettingsUpdate,
    mutation: BudgetSimulatorMutation,
  ) => Promise<BudgetSimulatorUpdateResult>
}

export type BudgetSimulatorRepositorySeed = {
  readonly municipalityId: string
  readonly settings: BudgetSimulatorSettings
}

export type InMemoryBudgetSimulatorRepository = BudgetSimulatorRepository & {
  readonly listAuditEvents: () => readonly BudgetSimulatorAuditEvent[]
  readonly exportSeed: () => BudgetSimulatorRepositorySeed
}
