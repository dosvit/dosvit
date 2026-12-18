import type { BudgetSimulatorRepository } from './repository'

export type BudgetSimulatorActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type BudgetSimulatorMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type BudgetSimulatorServerContext = {
  readonly actor: BudgetSimulatorActor | null
  readonly municipality: BudgetSimulatorMunicipality
  readonly requestId: string
  readonly now: Date
  readonly budgetSimulatorRepository: BudgetSimulatorRepository
}
