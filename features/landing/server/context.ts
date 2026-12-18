import type {
  LandingCurrentHeadProvider,
  LandingRepository,
} from './repository'

export type LandingActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type LandingMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
  readonly availableFeatureKeys: readonly string[]
}

/**
 * The host resolves municipality and identity before Landing runs. The
 * repository is connected to one municipality database and cannot be selected
 * by procedure input.
 */
export type LandingServerContext = {
  readonly actor: LandingActor | null
  readonly municipality: LandingMunicipality
  readonly requestId: string
  readonly now: Date
  readonly landingRepository: LandingRepository
  readonly landingCurrentHead: LandingCurrentHeadProvider
}
