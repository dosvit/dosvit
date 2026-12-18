import type { LinksRepository } from './repository'

export type LinksActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type LinksMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

/**
 * The host resolves municipality and identity. The repository is already
 * connected to exactly one municipality database.
 */
export type LinksServerContext = {
  readonly actor: LinksActor | null
  readonly municipality: LinksMunicipality
  readonly requestId: string
  readonly now: Date
  readonly linksRepository: LinksRepository
}
