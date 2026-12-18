import type { AppealsRepository } from './repository'

export type AppealsActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly email: string | null
  readonly phone: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type AppealsMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type AppealsSearchAction =
  | 'create-member'
  | 'create-admin'
  | 'update-content'
  | 'transition'
  | 'create-topic'
  | 'update-topic'
  | 'set-topic-active'
  | 'create-status'
  | 'update-status'
  | 'set-status-active'

export type AppealsSearchMutation = {
  readonly municipalityId: string
  readonly requestId: string
  readonly action: AppealsSearchAction
  readonly targetId: string
}

/** The API host owns delivery; periodic rebuilds repair transport gaps. */
export type AppealsSearchPublisher = {
  readonly requestAppealProjection: (
    mutation: AppealsSearchMutation,
  ) => Promise<void>
  readonly requestAppealsRebuild: (
    mutation: AppealsSearchMutation,
  ) => Promise<void>
}

/** The host selects one municipality database before Appeals code runs. */
export type AppealsServerContext = {
  readonly actor: AppealsActor | null
  readonly municipality: AppealsMunicipality
  readonly requestId: string
  readonly now: Date
  readonly appealsRepository: AppealsRepository
  readonly appealsSearchPublisher?: AppealsSearchPublisher
}
