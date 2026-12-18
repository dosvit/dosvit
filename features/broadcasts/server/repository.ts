import type {
  BroadcastAboutAdmin,
  BroadcastAdminList,
  BroadcastAdminListInput,
  BroadcastAdminVideo,
  BroadcastCover,
  BroadcastPublicList,
  BroadcastPublicListInput,
  BroadcastPublicVideo,
  BroadcastReferences,
  BroadcastVideoCreate,
  BroadcastVideoUpdate,
} from '@dosvit/contracts/broadcasts'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'

export type PreparedBroadcastVideoWrite = Omit<
  BroadcastVideoCreate,
  'youtubeSource'
> & {
  readonly youtubeVideoId: string
}

export type PreparedBroadcastVideoUpdate = PreparedBroadcastVideoWrite &
  Pick<BroadcastVideoUpdate, 'expectedUpdatedAt'>

export type PreparedBroadcastAboutWrite = {
  readonly kind: BroadcastAboutAdmin['kind']
  readonly body: TiptapDocument
  readonly bodyHtml: string
}

export type BroadcastsMutation = {
  readonly actor: {
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly occurredAt: Date
}

export type BroadcastsAuditEvent = {
  readonly actor: {
    readonly kind: 'authenticated'
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly featureKey: 'broadcasts'
  readonly action:
    | 'broadcasts.video.created'
    | 'broadcasts.video.updated'
    | 'broadcasts.video.published'
    | 'broadcasts.video.unpublished'
    | 'broadcasts.video.archived'
    | 'broadcasts.video.restored'
    | 'broadcasts.video.removed'
    | 'broadcasts.about.updated'
  readonly target: {
    readonly type: 'broadcast-video' | 'broadcast-about'
    readonly id: string
  }
  readonly details: {
    readonly kind: BroadcastAdminVideo['kind'] | null
    readonly previousState: BroadcastAdminVideo['state'] | null
    readonly state: BroadcastAdminVideo['state'] | null
    readonly sessionId: string | null
    readonly convocationId: string | null
    readonly previousCoverObjectId: string | null
    readonly coverObjectId: string | null
  }
  readonly occurredAt: Date
}

export type BroadcastsAuditWriter = {
  readonly append: (event: BroadcastsAuditEvent) => Promise<unknown>
}

export type BroadcastVideoMutationResult =
  | { readonly kind: 'saved'; readonly video: BroadcastAdminVideo }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'reference-not-found' }
  | { readonly kind: 'governance-mismatch' }
  | { readonly kind: 'object-not-ready' }
  | { readonly kind: 'kind-conflict' }
  | { readonly kind: 'revision-conflict' }
  | { readonly kind: 'invalid-state' }

export type BroadcastVideoRemoveResult =
  | { readonly kind: 'removed'; readonly id: string }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'invalid-state' }

export type BroadcastsRepository = {
  listPublic(query: BroadcastPublicListInput): Promise<BroadcastPublicList>
  findPublic(id: string): Promise<BroadcastPublicVideo | null>
  listPublicFacets(
    kind: BroadcastAdminVideo['kind'],
  ): Promise<BroadcastReferences>
  findAbout(kind: BroadcastAdminVideo['kind']): Promise<BroadcastAboutAdmin>
  listAdmin(query: BroadcastAdminListInput): Promise<BroadcastAdminList>
  findAdmin(id: string): Promise<BroadcastAdminVideo | null>
  listAdminReferences(): Promise<BroadcastReferences>
  create(
    input: PreparedBroadcastVideoWrite,
    mutation: BroadcastsMutation,
  ): Promise<BroadcastVideoMutationResult>
  update(
    id: string,
    input: PreparedBroadcastVideoUpdate,
    mutation: BroadcastsMutation,
  ): Promise<BroadcastVideoMutationResult>
  publish(
    id: string,
    mutation: BroadcastsMutation,
  ): Promise<BroadcastVideoMutationResult>
  unpublish(
    id: string,
    mutation: BroadcastsMutation,
  ): Promise<BroadcastVideoMutationResult>
  archive(
    id: string,
    mutation: BroadcastsMutation,
  ): Promise<BroadcastVideoMutationResult>
  restore(
    id: string,
    mutation: BroadcastsMutation,
  ): Promise<BroadcastVideoMutationResult>
  remove(
    id: string,
    mutation: BroadcastsMutation,
  ): Promise<BroadcastVideoRemoveResult>
  updateAbout(
    input: readonly PreparedBroadcastAboutWrite[],
    mutation: BroadcastsMutation,
  ): Promise<BroadcastAboutAdmin[]>
}

export type BroadcastsRepositorySeed = {
  readonly municipalityId?: string
  readonly references?: BroadcastReferences
  readonly videos?: readonly BroadcastAdminVideo[]
  readonly aboutSections?: readonly BroadcastAboutAdmin[]
  readonly storedObjects?: readonly BroadcastStoredObjectSeed[]
}

export type BroadcastStoredObjectSeed = Omit<BroadcastCover, 'mediaType'> & {
  readonly municipalityId: string
  readonly ownerFeature: string
  readonly mediaType: string
  readonly state: 'pending' | 'ready' | 'retired' | 'deleted'
}

export type InMemoryBroadcastsRepository = BroadcastsRepository & {
  readonly listAuditEvents: () => readonly BroadcastsAuditEvent[]
}

export const cloneBroadcastVideo = (
  video: BroadcastAdminVideo,
): BroadcastAdminVideo => ({
  ...video,
  session: video.session
    ? {
        ...video.session,
        convocation: video.session.convocation
          ? { ...video.session.convocation }
          : null,
      }
    : null,
  convocation: video.convocation ? { ...video.convocation } : null,
  cover: video.cover ? { ...video.cover } : null,
})

export const cloneBroadcastAbout = (
  about: BroadcastAboutAdmin,
): BroadcastAboutAdmin => ({
  ...about,
  body: structuredClone(about.body),
})

export const createBroadcastVideoAuditEvent = (
  action: Exclude<BroadcastsAuditEvent['action'], 'broadcasts.about.updated'>,
  previous: BroadcastAdminVideo | null,
  video: BroadcastAdminVideo,
  mutation: BroadcastsMutation,
): BroadcastsAuditEvent => ({
  actor: { kind: 'authenticated', ...mutation.actor },
  requestId: mutation.requestId,
  featureKey: 'broadcasts',
  action,
  target: { type: 'broadcast-video', id: video.id },
  details: {
    kind: video.kind,
    previousState: previous?.state ?? null,
    state: video.state,
    sessionId: video.session?.id ?? null,
    convocationId: video.convocation?.id ?? null,
    previousCoverObjectId: previous?.cover?.id ?? null,
    coverObjectId: video.cover?.id ?? null,
  },
  occurredAt: mutation.occurredAt,
})

export const createBroadcastAboutAuditEvent = (
  mutation: BroadcastsMutation,
): BroadcastsAuditEvent => ({
  actor: { kind: 'authenticated', ...mutation.actor },
  requestId: mutation.requestId,
  featureKey: 'broadcasts',
  action: 'broadcasts.about.updated',
  target: { type: 'broadcast-about', id: 'all' },
  details: {
    kind: null,
    previousState: null,
    state: null,
    sessionId: null,
    convocationId: null,
    previousCoverObjectId: null,
    coverObjectId: null,
  },
  occurredAt: mutation.occurredAt,
})
