import type { BroadcastsRepository } from './repository'

export type BroadcastsActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type BroadcastsMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type BroadcastsSearchAction =
  | 'create'
  | 'update'
  | 'publish'
  | 'unpublish'
  | 'archive'
  | 'restore'
  | 'remove'

export type BroadcastsSearchMutation = {
  readonly municipalityId: string
  readonly requestId: string
  readonly action: BroadcastsSearchAction
  readonly targetId: string
}

/** The API host owns delivery; periodic rebuilds repair transport gaps. */
export type BroadcastsSearchPublisher = {
  readonly requestVideoProjection: (
    mutation: BroadcastsSearchMutation,
  ) => Promise<void>
}

/**
 * The host resolves one municipality database before building this context.
 */
export type BroadcastsServerContext = {
  readonly actor: BroadcastsActor | null
  readonly municipality: BroadcastsMunicipality
  readonly requestId: string
  readonly now: Date
  readonly broadcastsRepository: BroadcastsRepository
  readonly broadcastsSearchPublisher?: BroadcastsSearchPublisher
}
