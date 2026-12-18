import type { ParticipationBudgetRepository } from './repository'

export type ParticipationBudgetActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type ParticipationBudgetMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type ParticipationBudgetServerContext = {
  readonly actor: ParticipationBudgetActor | null
  readonly municipality: ParticipationBudgetMunicipality
  readonly requestId: string
  readonly now: Date
  readonly participationBudgetRepository: ParticipationBudgetRepository
}
