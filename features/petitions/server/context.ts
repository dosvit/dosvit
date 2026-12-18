import type { PetitionsRepository } from './repository'

export type PetitionsActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly email: string | null
  readonly phone: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type PetitionsMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type PetitionsSearchAction =
  | 'create-member'
  | 'create-admin'
  | 'update-content'
  | 'publish'
  | 'reject'
  | 'complete-collection'
  | 'answer'
  | 'sign'
  | 'create-category'
  | 'update-category'
  | 'set-category-active'

export type PetitionsSearchMutation = {
  readonly municipalityId: string
  readonly requestId: string
  readonly action: PetitionsSearchAction
  readonly targetId: string
}

/** The API host owns delivery; periodic rebuilds repair transport gaps. */
export type PetitionsSearchPublisher = {
  readonly requestPetitionProjection: (
    mutation: PetitionsSearchMutation,
  ) => Promise<void>
  readonly requestPetitionsRebuild: (
    mutation: PetitionsSearchMutation,
  ) => Promise<void>
}

/**
 * The host resolves one municipality database, organization, identity, and
 * clock before feature code runs. Petitions never accepts those values from
 * request input.
 */
export type PetitionsServerContext = {
  readonly actor: PetitionsActor | null
  readonly municipality: PetitionsMunicipality
  readonly requestId: string
  readonly now: Date
  readonly petitionsRepository: PetitionsRepository
  readonly petitionsSearchPublisher?: PetitionsSearchPublisher
}
