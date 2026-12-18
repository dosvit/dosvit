import type {
  ServicesPublicTemplateDescriptor,
  ServicesRepository,
} from './repository'

export type ServicesActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type ServicesMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type ServicesDownloadSigner = {
  readonly createDownloadUrl: (
    template: ServicesPublicTemplateDescriptor,
    expiresInSeconds: number,
  ) => Promise<string>
}

export type ServicesSearchAction =
  | 'create'
  | 'update'
  | 'publish'
  | 'unpublish'
  | 'archive'
  | 'restore'
  | 'remove'

export type ServicesSearchMutation = {
  readonly municipalityId: string
  readonly requestId: string
  readonly action: ServicesSearchAction
  readonly targetId: string
}

/** The API host owns delivery; periodic rebuilds repair transport gaps. */
export type ServicesSearchPublisher = {
  readonly requestItemProjection: (
    mutation: ServicesSearchMutation,
  ) => Promise<void>
  readonly requestServicesRebuild: (
    mutation: ServicesSearchMutation,
  ) => Promise<void>
}

/**
 * The API host resolves identity and one municipality database before calling
 * this feature. Raw object IDs never cross this boundary as download authority.
 */
export type ServicesServerContext = {
  readonly actor: ServicesActor | null
  readonly municipality: ServicesMunicipality
  readonly requestId: string
  readonly now: Date
  readonly servicesRepository: ServicesRepository
  readonly servicesDownloadSigner?: ServicesDownloadSigner
  readonly servicesSearchPublisher?: ServicesSearchPublisher
}
