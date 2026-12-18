import type { GenderEqualityRepository } from './repository'

export type GenderEqualityActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type GenderEqualityMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type GenderEqualityServerContext = {
  readonly actor: GenderEqualityActor | null
  readonly municipality: GenderEqualityMunicipality
  readonly requestId: string
  readonly now: Date
  readonly genderEqualityRepository: GenderEqualityRepository
}
