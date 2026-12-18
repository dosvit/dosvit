import type { NewsRepository } from './repository'

export type NewsActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type NewsMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type NewsArticleSearchAction =
  | 'create'
  | 'update'
  | 'publish'
  | 'unpublish'
  | 'archive'
  | 'restore'
  | 'remove'

export type NewsDictionarySearchAction =
  | 'create-category'
  | 'update-category'
  | 'set-category-active'
  | 'remove-category'
  | 'create-tag'
  | 'update-tag'
  | 'merge-tag'
  | 'remove-tag'

export type NewsSearchMutation = {
  readonly municipalityId: string
  readonly requestId: string
  readonly action: NewsArticleSearchAction | NewsDictionarySearchAction
  readonly targetId: string
}

/**
 * Search delivery belongs to the API host. Implementations absorb transport
 * failures because feature mutations are already committed at this boundary.
 */
export type NewsSearchPublisher = {
  readonly requestArticleProjection: (
    mutation: NewsSearchMutation & {
      readonly action: NewsArticleSearchAction
    },
  ) => Promise<void>
  readonly requestFullRebuild: (
    mutation: NewsSearchMutation & {
      readonly action: NewsDictionarySearchAction
    },
  ) => Promise<void>
}

/**
 * The host resolves municipality, identity, and time. The repository is
 * already bound to exactly one municipality database.
 */
export type NewsServerContext = {
  readonly actor: NewsActor | null
  readonly municipality: NewsMunicipality
  readonly requestId: string
  readonly now: Date
  readonly newsRepository: NewsRepository
  readonly newsSearchPublisher?: NewsSearchPublisher
}
