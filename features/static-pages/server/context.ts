import type {
  StaticPagePublicAttachmentDescriptor,
  StaticPagesRepository,
} from './repository'

export type StaticPagesActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type StaticPagesMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type StaticPagesDownloadSigner = {
  readonly createDownloadUrl: (
    attachment: StaticPagePublicAttachmentDescriptor,
    expiresInSeconds: number,
  ) => Promise<string>
  readonly createImageUrl: (
    attachment: StaticPagePublicAttachmentDescriptor,
    variant: 'grid' | 'detail',
  ) => Promise<string>
}

export type StaticPagesPageSearchAction =
  | 'create'
  | 'update'
  | 'set-publication'
  | 'archive'
  | 'remove'

export type StaticPagesGroupSearchAction =
  | 'create-group'
  | 'update-group'
  | 'reorder-groups'
  | 'remove-group'

export type StaticPagesSearchMutation = {
  readonly municipalityId: string
  readonly requestId: string
  readonly action: StaticPagesPageSearchAction | StaticPagesGroupSearchAction
  readonly targetId: string
}

/**
 * Search delivery is owned by the API host. Implementations must absorb
 * transport failures because the content mutation has already committed when
 * either method is called.
 */
export type StaticPagesSearchPublisher = {
  readonly requestPageProjection: (
    mutation: StaticPagesSearchMutation & {
      readonly action: StaticPagesPageSearchAction
    },
  ) => Promise<void>
  readonly requestFullRebuild: (
    mutation: StaticPagesSearchMutation & {
      readonly action: StaticPagesGroupSearchAction
    },
  ) => Promise<void>
}

/**
 * The API host resolves tenant, actor, and time once before feature code runs.
 * The repository is already bound to that municipality database.
 */
export type StaticPagesServerContext = {
  readonly actor: StaticPagesActor | null
  readonly municipality: StaticPagesMunicipality
  readonly requestId: string
  readonly now: Date
  readonly staticPagesRepository: StaticPagesRepository
  readonly staticPagesDownloadSigner?: StaticPagesDownloadSigner
  readonly staticPagesSearchPublisher?: StaticPagesSearchPublisher
}
