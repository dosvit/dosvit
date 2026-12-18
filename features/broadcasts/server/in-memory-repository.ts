import {
  type BroadcastAboutAdmin,
  type BroadcastAdminVideo,
  type BroadcastPublicVideo,
  type BroadcastReferences,
  broadcastCoverMediaTypeSchema,
  emptyBroadcastAboutDocument,
} from '@dosvit/contracts/broadcasts'

import type {
  BroadcastsAuditEvent,
  BroadcastsAuditWriter,
  BroadcastsMutation,
  BroadcastsRepositorySeed,
  BroadcastVideoMutationResult,
  InMemoryBroadcastsRepository,
  PreparedBroadcastVideoWrite,
} from './repository'
import {
  cloneBroadcastAbout,
  cloneBroadcastVideo,
  createBroadcastAboutAuditEvent,
  createBroadcastVideoAuditEvent,
} from './repository'

const ukrainianCollator = new Intl.Collator('uk-UA', {
  sensitivity: 'base',
  numeric: true,
})

const compareReferences = (
  left: {
    readonly id: string
    readonly title: string
    readonly sortOrder: number | null
  },
  right: {
    readonly id: string
    readonly title: string
    readonly sortOrder: number | null
  },
): number =>
  (left.sortOrder ?? Number.MAX_SAFE_INTEGER) -
    (right.sortOrder ?? Number.MAX_SAFE_INTEGER) ||
  ukrainianCollator.compare(left.title, right.title) ||
  left.id.localeCompare(right.id)

const cloneReferences = (
  references: BroadcastReferences,
): BroadcastReferences => ({
  convocations: references.convocations.map((convocation) => ({
    ...convocation,
  })),
  sessions: references.sessions.map((session) => ({
    ...session,
    convocation: session.convocation ? { ...session.convocation } : null,
  })),
})

const toPublicVideo = (video: BroadcastAdminVideo): BroadcastPublicVideo => {
  const {
    state: _state,
    archivedAt: _archivedAt,
    ...publicVideo
  } = cloneBroadcastVideo(video)
  return publicVideo
}

const comparePublicVideos = (
  left: BroadcastAdminVideo,
  right: BroadcastAdminVideo,
): number =>
  left.kind === 'board_meeting'
    ? new Date(right.eventAt).getTime() - new Date(left.eventAt).getTime() ||
      left.id.localeCompare(right.id)
    : new Date(right.createdAt).getTime() -
        new Date(left.createdAt).getTime() || left.id.localeCompare(right.id)

const compareAdminVideos = (
  left: BroadcastAdminVideo,
  right: BroadcastAdminVideo,
): number =>
  new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime() ||
  left.id.localeCompare(right.id)

const normalizeSearch = (value: string | undefined): string | null => {
  const normalized = value?.trim().toLocaleLowerCase('uk-UA')
  return normalized && normalized.length > 0 ? normalized : null
}

const matchesSearch = (
  video: BroadcastAdminVideo,
  search: string | null,
): boolean => {
  if (!search) {
    return true
  }
  return [video.title, video.description ?? '']
    .join(' ')
    .toLocaleLowerCase('uk-UA')
    .includes(search)
}

const defaultAbout = (
  kind: BroadcastAboutAdmin['kind'],
): BroadcastAboutAdmin => ({
  kind,
  body: structuredClone(emptyBroadcastAboutDocument),
  bodyHtml: '<p></p>',
  createdAt: '1970-01-01T00:00:00.000Z',
  updatedAt: '1970-01-01T00:00:00.000Z',
})

/**
 * A complete single-municipality Broadcasts aggregate. Audit append happens
 * before state replacement, matching the real database transaction outcome.
 */
export const createInMemoryBroadcastsRepository = (
  seed: BroadcastsRepositorySeed = {},
  appendAuditEvent?: BroadcastsAuditWriter['append'],
): InMemoryBroadcastsRepository => {
  const references = cloneReferences(
    seed.references ?? { convocations: [], sessions: [] },
  )
  const videos = new Map(
    (seed.videos ?? []).map((video) => [video.id, cloneBroadcastVideo(video)]),
  )
  const aboutSections = new Map<
    BroadcastAboutAdmin['kind'],
    BroadcastAboutAdmin
  >([
    ['board_meeting', defaultAbout('board_meeting')],
    ['surveillance', defaultAbout('surveillance')],
    ...(seed.aboutSections ?? []).map(
      (about) => [about.kind, cloneBroadcastAbout(about)] as const,
    ),
  ])
  const storedAboutKinds = new Set(
    (seed.aboutSections ?? []).map((about) => about.kind),
  )
  const storedObjects = new Map(
    (seed.storedObjects ?? []).map((object) => [object.id, { ...object }]),
  )
  const auditEvents: BroadcastsAuditEvent[] = []
  const convocationById = new Map(
    references.convocations.map((convocation) => [convocation.id, convocation]),
  )
  const sessionById = new Map(
    references.sessions.map((session) => [session.id, session]),
  )

  const recordAudit = async (event: BroadcastsAuditEvent): Promise<void> => {
    await appendAuditEvent?.(event)
    auditEvents.push(structuredClone(event))
  }

  const resolveWrite = (
    input: PreparedBroadcastVideoWrite,
  ):
    | {
        readonly session: BroadcastAdminVideo['session']
        readonly convocation: BroadcastAdminVideo['convocation']
        readonly cover: BroadcastAdminVideo['cover']
      }
    | Exclude<BroadcastVideoMutationResult, { readonly kind: 'saved' }> => {
    if (
      input.kind === 'surveillance' &&
      (input.sessionId !== null || input.convocationId !== null)
    ) {
      return { kind: 'governance-mismatch' }
    }

    const session = input.sessionId
      ? (sessionById.get(input.sessionId) ?? null)
      : null
    const convocation = input.convocationId
      ? (convocationById.get(input.convocationId) ?? null)
      : null
    if (
      (input.sessionId !== null && !session) ||
      (input.convocationId !== null && !convocation)
    ) {
      return { kind: 'reference-not-found' }
    }
    if (
      session?.convocation &&
      session.convocation.id !== input.convocationId
    ) {
      return { kind: 'governance-mismatch' }
    }

    const coverObject = input.coverObjectId
      ? storedObjects.get(input.coverObjectId)
      : null
    const coverMediaType = coverObject
      ? broadcastCoverMediaTypeSchema.safeParse(coverObject.mediaType)
      : null
    if (
      input.coverObjectId !== null &&
      (!coverObject ||
        (seed.municipalityId !== undefined &&
          coverObject.municipalityId !== seed.municipalityId) ||
        coverObject.ownerFeature !== 'broadcasts' ||
        coverObject.state !== 'ready' ||
        !coverMediaType?.success)
    ) {
      return { kind: 'object-not-ready' }
    }

    return {
      session: session
        ? {
            ...session,
            convocation: session.convocation
              ? { ...session.convocation }
              : null,
          }
        : null,
      convocation: convocation ? { ...convocation } : null,
      cover:
        coverObject && coverMediaType?.success
          ? {
              id: coverObject.id,
              originalName: coverObject.originalName,
              mediaType: coverMediaType.data,
              sizeBytes: coverObject.sizeBytes,
              imageUrl: coverObject.imageUrl,
            }
          : null,
    }
  }

  const saveVideo = async (
    previous: BroadcastAdminVideo | null,
    video: BroadcastAdminVideo,
    action: Exclude<BroadcastsAuditEvent['action'], 'broadcasts.about.updated'>,
    mutation: BroadcastsMutation,
  ): Promise<BroadcastVideoMutationResult> => {
    await recordAudit(
      createBroadcastVideoAuditEvent(action, previous, video, mutation),
    )
    videos.set(video.id, cloneBroadcastVideo(video))
    return { kind: 'saved', video: cloneBroadcastVideo(video) }
  }

  const transition = async (
    id: string,
    allowedStates: readonly BroadcastAdminVideo['state'][],
    nextState: BroadcastAdminVideo['state'],
    action: Exclude<BroadcastsAuditEvent['action'], 'broadcasts.about.updated'>,
    mutation: BroadcastsMutation,
  ): Promise<BroadcastVideoMutationResult> => {
    const current = videos.get(id)
    if (!current) {
      return { kind: 'not-found' }
    }
    if (!allowedStates.includes(current.state)) {
      return { kind: 'invalid-state' }
    }
    const video: BroadcastAdminVideo = {
      ...current,
      state: nextState,
      archivedAt:
        nextState === 'archived' ? mutation.occurredAt.toISOString() : null,
      updatedAt: mutation.occurredAt.toISOString(),
    }
    return saveVideo(current, video, action, mutation)
  }

  return {
    async listPublic(query) {
      const search = normalizeSearch(query.search)
      const filtered = [...videos.values()]
        .filter(
          (video) =>
            video.state === 'published' &&
            video.kind === query.kind &&
            matchesSearch(video, search) &&
            (query.sessionIds.length === 0 ||
              (video.session !== null &&
                query.sessionIds.includes(video.session.id))) &&
            (query.convocationIds.length === 0 ||
              (video.convocation !== null &&
                query.convocationIds.includes(video.convocation.id))),
        )
        .sort(comparePublicVideos)
      const offset = (query.page - 1) * query.pageSize
      return {
        items: filtered
          .slice(offset, offset + query.pageSize)
          .map(toPublicVideo),
        page: query.page,
        pageSize: query.pageSize,
        total: filtered.length,
      }
    },

    async findPublic(id) {
      const video = videos.get(id)
      return video?.state === 'published' ? toPublicVideo(video) : null
    },

    async listPublicFacets(kind) {
      if (kind === 'surveillance') {
        return { convocations: [], sessions: [] }
      }
      const publicVideos = [...videos.values()].filter(
        (video) => video.kind === kind && video.state === 'published',
      )
      const convocationIds = new Set(
        publicVideos.flatMap((video) =>
          video.convocation ? [video.convocation.id] : [],
        ),
      )
      const sessionIds = new Set(
        publicVideos.flatMap((video) =>
          video.session ? [video.session.id] : [],
        ),
      )
      return cloneReferences({
        convocations: references.convocations
          .filter((convocation) => convocationIds.has(convocation.id))
          .sort(compareReferences),
        sessions: references.sessions
          .filter((session) => sessionIds.has(session.id))
          .sort(compareReferences),
      })
    },

    async findAbout(kind) {
      return cloneBroadcastAbout(aboutSections.get(kind) ?? defaultAbout(kind))
    },

    async listAdmin(query) {
      const search = normalizeSearch(query.search)
      const filtered = [...videos.values()]
        .filter(
          (video) =>
            (!query.kind || video.kind === query.kind) &&
            (!query.state || video.state === query.state) &&
            (!query.sessionId || video.session?.id === query.sessionId) &&
            (!query.convocationId ||
              video.convocation?.id === query.convocationId) &&
            matchesSearch(video, search),
        )
        .sort(compareAdminVideos)
      const offset = (query.page - 1) * query.pageSize
      return {
        items: filtered
          .slice(offset, offset + query.pageSize)
          .map(cloneBroadcastVideo),
        page: query.page,
        pageSize: query.pageSize,
        total: filtered.length,
      }
    },

    async findAdmin(id) {
      const video = videos.get(id)
      return video ? cloneBroadcastVideo(video) : null
    },

    async listAdminReferences() {
      return cloneReferences({
        convocations: [...references.convocations].sort(compareReferences),
        sessions: [...references.sessions].sort(compareReferences),
      })
    },

    async create(input, mutation) {
      const resolved = resolveWrite(input)
      if ('kind' in resolved) {
        return resolved
      }
      const timestamp = mutation.occurredAt.toISOString()
      const video: BroadcastAdminVideo = {
        id: crypto.randomUUID(),
        kind: input.kind,
        state: 'draft',
        title: input.title,
        description: input.description,
        durationLabel: input.durationLabel,
        youtubeVideoId: input.youtubeVideoId,
        youtubeWatchUrl: `https://www.youtube.com/watch?v=${input.youtubeVideoId}`,
        youtubeEmbedUrl: `https://www.youtube-nocookie.com/embed/${input.youtubeVideoId}`,
        eventAt: input.eventAt,
        session: resolved.session,
        convocation: resolved.convocation,
        cover: resolved.cover,
        createdAt: timestamp,
        updatedAt: timestamp,
        archivedAt: null,
      }
      return saveVideo(null, video, 'broadcasts.video.created', mutation)
    },

    async update(id, input, mutation) {
      const current = videos.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.kind !== input.kind) {
        return { kind: 'kind-conflict' }
      }
      if (current.updatedAt !== input.expectedUpdatedAt) {
        return { kind: 'revision-conflict' }
      }
      if (current.state === 'archived') {
        return { kind: 'invalid-state' }
      }
      const resolved = resolveWrite(input)
      if ('kind' in resolved) {
        return resolved
      }
      const video: BroadcastAdminVideo = {
        ...current,
        title: input.title,
        description: input.description,
        durationLabel: input.durationLabel,
        youtubeVideoId: input.youtubeVideoId,
        youtubeWatchUrl: `https://www.youtube.com/watch?v=${input.youtubeVideoId}`,
        youtubeEmbedUrl: `https://www.youtube-nocookie.com/embed/${input.youtubeVideoId}`,
        eventAt: input.eventAt,
        session: resolved.session,
        convocation: resolved.convocation,
        cover: resolved.cover,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      return saveVideo(current, video, 'broadcasts.video.updated', mutation)
    },

    async publish(id, mutation) {
      return transition(
        id,
        ['draft'],
        'published',
        'broadcasts.video.published',
        mutation,
      )
    },

    async unpublish(id, mutation) {
      return transition(
        id,
        ['published'],
        'draft',
        'broadcasts.video.unpublished',
        mutation,
      )
    },

    async archive(id, mutation) {
      return transition(
        id,
        ['draft', 'published'],
        'archived',
        'broadcasts.video.archived',
        mutation,
      )
    },

    async restore(id, mutation) {
      return transition(
        id,
        ['archived'],
        'draft',
        'broadcasts.video.restored',
        mutation,
      )
    },

    async remove(id, mutation) {
      const current = videos.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.state !== 'archived') {
        return { kind: 'invalid-state' }
      }
      await recordAudit(
        createBroadcastVideoAuditEvent(
          'broadcasts.video.removed',
          current,
          current,
          mutation,
        ),
      )
      videos.delete(id)
      return { kind: 'removed', id }
    },

    async updateAbout(input, mutation) {
      const kinds = new Set(input.map((section) => section.kind))
      if (
        input.length !== 2 ||
        kinds.size !== 2 ||
        !kinds.has('board_meeting') ||
        !kinds.has('surveillance')
      ) {
        throw new Error(
          'About update must contain each Broadcasts kind exactly once.',
        )
      }
      const timestamp = mutation.occurredAt.toISOString()
      const saved = input.map(
        (section): BroadcastAboutAdmin => ({
          kind: section.kind,
          body: structuredClone(section.body),
          bodyHtml: section.bodyHtml,
          createdAt: storedAboutKinds.has(section.kind)
            ? (aboutSections.get(section.kind)?.createdAt ?? timestamp)
            : timestamp,
          updatedAt: timestamp,
        }),
      )
      await recordAudit(createBroadcastAboutAuditEvent(mutation))
      for (const about of saved) {
        aboutSections.set(about.kind, cloneBroadcastAbout(about))
        storedAboutKinds.add(about.kind)
      }
      return saved.map(cloneBroadcastAbout)
    },

    listAuditEvents() {
      return auditEvents.map((event) => structuredClone(event))
    },
  }
}
