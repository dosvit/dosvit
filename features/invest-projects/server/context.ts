import type { InvestmentProjectsRepository } from './repository'

export type InvestmentProjectsActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type InvestmentProjectsMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type InvestmentProjectsSearchAction =
  | 'create-project'
  | 'update-project'
  | 'transition-project'
  | 'create-category'
  | 'update-category'
  | 'set-category-active'
  | 'create-funding-source'
  | 'update-funding-source'
  | 'set-funding-source-active'
  | 'create-tag'
  | 'update-tag'

export type InvestmentProjectsSearchMutation = {
  readonly municipalityId: string
  readonly requestId: string
  readonly action: InvestmentProjectsSearchAction
  readonly targetId: string
}

/** The API host owns delivery; scheduled rebuilds repair transport gaps. */
export type InvestmentProjectsSearchPublisher = {
  readonly requestProjectProjection: (
    mutation: InvestmentProjectsSearchMutation,
  ) => Promise<void>
  readonly requestInvestmentProjectsRebuild: (
    mutation: InvestmentProjectsSearchMutation,
  ) => Promise<void>
}

/**
 * The host resolves identity and municipality routing. The repository is
 * already bound to exactly one municipality database.
 */
export type InvestmentProjectsServerContext = {
  readonly actor: InvestmentProjectsActor | null
  readonly municipality: InvestmentProjectsMunicipality
  readonly requestId: string
  readonly now: Date
  readonly investmentProjectsRepository: InvestmentProjectsRepository
  readonly investmentProjectsSearchPublisher?: InvestmentProjectsSearchPublisher
}
