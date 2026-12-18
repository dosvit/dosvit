import type { PublicDiscussionsRepository } from './repository'

export type PublicDiscussionsActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type PublicDiscussionsMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type PublicDiscussionActSearchAction =
  | 'create'
  | 'update'
  | 'schedule'
  | 'close'
  | 'visibility'
  | 'archive'

export type PublicDiscussionConsultationSearchAction =
  | 'create'
  | 'update'
  | 'archive'

export type PublicDiscussionDictionarySearchAction =
  | 'create-category'
  | 'update-category'
  | 'deactivate-category'
  | 'reactivate-category'
  | 'create-type'
  | 'update-type'
  | 'deactivate-type'
  | 'reactivate-type'
  | 'create-tag'
  | 'update-tag'
  | 'deactivate-tag'
  | 'reactivate-tag'

export type PublicDiscussionsSearchMutation = {
  readonly municipalityId: string
  readonly requestId: string
  readonly action:
    | PublicDiscussionActSearchAction
    | PublicDiscussionConsultationSearchAction
    | PublicDiscussionDictionarySearchAction
  readonly targetId: string
}

/**
 * Delivery belongs to the API host. Implementations absorb transport failure
 * because repository writes have committed before these methods are called.
 */
export type PublicDiscussionsSearchPublisher = {
  readonly requestActProjection: (
    mutation: PublicDiscussionsSearchMutation & {
      readonly action: PublicDiscussionActSearchAction
    },
  ) => Promise<void>
  readonly requestConsultationProjection: (
    mutation: PublicDiscussionsSearchMutation & {
      readonly action: PublicDiscussionConsultationSearchAction
    },
  ) => Promise<void>
  readonly requestFullRebuild: (
    mutation: PublicDiscussionsSearchMutation & {
      readonly action: PublicDiscussionDictionarySearchAction
    },
  ) => Promise<void>
}

/**
 * The API host resolves one municipality, its database, identity, and clock.
 * The feature never accepts tenant, actor, or lifecycle truth from input.
 */
export type PublicDiscussionsServerContext = {
  readonly actor: PublicDiscussionsActor | null
  readonly municipality: PublicDiscussionsMunicipality
  readonly requestId: string
  readonly now: Date
  readonly publicDiscussionsRepository: PublicDiscussionsRepository
  readonly publicDiscussionsSearchPublisher?: PublicDiscussionsSearchPublisher
}
