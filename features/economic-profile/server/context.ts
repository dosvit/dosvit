import type { EconomicProfileCoreProjection } from '@dosvit/contracts/economic-profile'

import type { EconomicProfileRepository } from './repository'

export type EconomicProfileActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type EconomicProfileMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

/**
 * The host resolves identity, municipality, and Core-owned profile data once.
 * The feature repository is already connected to that municipality database.
 */
export type EconomicProfileServerContext = {
  readonly actor: EconomicProfileActor | null
  readonly municipality: EconomicProfileMunicipality
  readonly coreProjection: EconomicProfileCoreProjection
  readonly requestId: string
  readonly now: Date
  readonly economicProfileRepository: EconomicProfileRepository
}
