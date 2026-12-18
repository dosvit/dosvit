import type { ProzorroTendersRepository } from './repository'

export type ProzorroTendersActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type ProzorroTendersMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

/** The host selects one municipality database before creating this context. */
export type ProzorroTendersServerContext = {
  readonly actor: ProzorroTendersActor | null
  readonly municipality: ProzorroTendersMunicipality
  readonly requestId: string
  readonly now: Date
  readonly prozorroTendersRepository: ProzorroTendersRepository
}
