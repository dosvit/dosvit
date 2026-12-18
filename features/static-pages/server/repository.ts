import type {
  StaticPageAdminDetail,
  StaticPageAdminItem,
  StaticPageAttachmentDownloadInput,
  StaticPageDocumentAttachment,
  StaticPageGalleryItem,
  StaticPageGroup,
  StaticPageGroupWrite,
  StaticPagePublication,
  StaticPagePublicDetail,
  StaticPageSlugRedirect,
  StaticPageStoredObject,
  StaticPagesMenu,
  StaticPagesPublicIndex,
  StaticPageWrite,
  TiptapDocument,
} from '@dosvit/contracts/static-pages'

import { staticPagesFeatureDefinition } from '../definition'
import { isStaticPagePublicAt } from './publication-policy'

export type StaticPageAdminListQuery = {
  readonly page: number
  readonly pageSize: number
  readonly search?: string | undefined
  readonly groupId?: string | null | undefined
  readonly state?: StaticPageAdminItem['state'] | undefined
}

export type StaticPageAdminList = {
  readonly items: StaticPageAdminItem[]
  readonly page: number
  readonly pageSize: number
  readonly total: number
}

export type PreparedStaticPageWrite = Omit<StaticPageWrite, 'body'> & {
  readonly body: TiptapDocument
  readonly bodyHtml: string
}

export type StaticPagesMutation = {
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

export type StaticPageAuditEvent = {
  readonly actor: {
    readonly kind: 'authenticated'
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly featureKey: 'static-pages'
  readonly action:
    | 'static-pages.page.created'
    | 'static-pages.page.updated'
    | 'static-pages.page.published'
    | 'static-pages.page.unpublished'
    | 'static-pages.page.archived'
    | 'static-pages.page.restored'
    | 'static-pages.page.removed'
    | 'static-pages.group.created'
    | 'static-pages.group.updated'
    | 'static-pages.group.removed'
    | 'static-pages.groups.reordered'
  readonly target: {
    readonly type: 'static-page' | 'static-page-group' | 'static-page-groups'
    readonly id: string
  }
  readonly details: Readonly<
    Record<string, string | boolean | number | readonly string[]>
  >
  readonly occurredAt: Date
}

export type StaticPagesAuditWriter = {
  readonly append: (event: StaticPageAuditEvent) => Promise<unknown>
}

export type StaticPageMutationResult =
  | { readonly kind: 'saved'; readonly page: StaticPageAdminDetail }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'slug-conflict' }
  | { readonly kind: 'menu-limit' }
  | { readonly kind: 'file-not-ready' }
  | { readonly kind: 'file-type-invalid' }
  | { readonly kind: 'nested-id-conflict' }
  | { readonly kind: 'invalid-state' }

export type StaticPageRemoveResult =
  | { readonly kind: 'removed'; readonly id: string }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'invalid-state' }

export type StaticPageGroupMutationResult =
  | { readonly kind: 'saved'; readonly group: StaticPageGroup }
  | {
      readonly kind: 'removed'
      readonly id: string
      readonly ungroupedPageCount: number
    }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'slug-conflict' }
  | { readonly kind: 'order-conflict' }

export type StaticPageGroupReorderResult =
  | { readonly kind: 'saved'; readonly groups: readonly StaticPageGroup[] }
  | { readonly kind: 'order-conflict' }

export type StaticPageStoredObjectSeed = StaticPageStoredObject & {
  readonly municipalityId: string
  readonly ownerFeature: string
  readonly objectKey: string
  readonly sha256: string
  readonly createdAt: string
  readonly readyAt: string | null
  readonly retiredAt: string | null
  readonly deletedAt: string | null
}

export type StaticPagePublicAttachmentDescriptor = {
  readonly kind: StaticPageAttachmentDownloadInput['kind']
  readonly relationId: string
  readonly objectId: string
  readonly objectKey: string
  readonly originalName: string
  readonly mediaType: string
  readonly sizeBytes: number
}

export type StaticPageSlugRedirectSeed = {
  readonly oldSlug: string
  readonly pageId: string
  readonly createdAt: string
}

export type StaticPagesRepository = {
  listPublic(now: Date): Promise<StaticPagesPublicIndex>
  listMenu(now: Date): Promise<StaticPagesMenu>
  findPublic(slug: string, now: Date): Promise<StaticPagePublicDetail | null>
  findPublicRedirect(
    oldSlug: string,
    now: Date,
  ): Promise<StaticPageSlugRedirect | null>
  findPublicGroup(
    slug: string,
    now: Date,
  ): Promise<StaticPagesPublicIndex['groups'][number] | null>
  findPublicAttachmentForDownload(
    input: StaticPageAttachmentDownloadInput,
    now: Date,
  ): Promise<StaticPagePublicAttachmentDescriptor | null>
  listAdmin(query: StaticPageAdminListQuery): Promise<StaticPageAdminList>
  findAdmin(id: string): Promise<StaticPageAdminDetail | null>
  listGroups(): Promise<StaticPageGroup[]>
  create(
    page: PreparedStaticPageWrite,
    mutation: StaticPagesMutation,
  ): Promise<StaticPageMutationResult>
  update(
    id: string,
    page: PreparedStaticPageWrite,
    mutation: StaticPagesMutation,
  ): Promise<StaticPageMutationResult>
  setPublication(
    publication: StaticPagePublication,
    mutation: StaticPagesMutation,
  ): Promise<StaticPageMutationResult>
  archive(
    id: string,
    mutation: StaticPagesMutation,
  ): Promise<StaticPageMutationResult>
  remove(
    id: string,
    mutation: StaticPagesMutation,
  ): Promise<StaticPageRemoveResult>
  createGroup(
    group: StaticPageGroupWrite,
    mutation: StaticPagesMutation,
  ): Promise<StaticPageGroupMutationResult>
  updateGroup(
    id: string,
    group: StaticPageGroupWrite,
    mutation: StaticPagesMutation,
  ): Promise<StaticPageGroupMutationResult>
  reorderGroups(
    orderedIds: readonly string[],
    mutation: StaticPagesMutation,
  ): Promise<StaticPageGroupReorderResult>
  removeGroup(
    id: string,
    mutation: StaticPagesMutation,
  ): Promise<StaticPageGroupMutationResult>
}

export type StaticPagesRepositorySeed = {
  readonly municipalityId?: string
  readonly groups?: readonly StaticPageGroup[]
  readonly pages?: readonly StaticPageAdminDetail[]
  readonly storedObjects?: readonly StaticPageStoredObjectSeed[]
  readonly redirects?: readonly StaticPageSlugRedirectSeed[]
}

export type InMemoryStaticPagesRepository = StaticPagesRepository & {
  readonly listAuditEvents: () => readonly StaticPageAuditEvent[]
}

export const createStaticPageAuditEvent = (
  action: 'static-pages.page.created' | 'static-pages.page.updated',
  page: StaticPageAdminDetail,
  mutation: StaticPagesMutation,
): StaticPageAuditEvent => ({
  actor: {
    kind: 'authenticated',
    ...mutation.actor,
  },
  requestId: mutation.requestId,
  featureKey: 'static-pages',
  action,
  target: {
    type: 'static-page',
    id: page.id,
  },
  details: {
    slug: page.slug,
    state: page.state,
    galleryRelationIds: page.gallery.map((item) => item.id),
    documentRelationIds: page.documents.map((item) => item.id),
  },
  occurredAt: mutation.occurredAt,
})

export const createStaticPageLifecycleAuditEvent = (
  action:
    | 'static-pages.page.published'
    | 'static-pages.page.unpublished'
    | 'static-pages.page.archived'
    | 'static-pages.page.restored',
  previousPage: StaticPageAdminDetail,
  page: StaticPageAdminDetail,
  mutation: StaticPagesMutation,
): StaticPageAuditEvent => ({
  actor: {
    kind: 'authenticated',
    ...mutation.actor,
  },
  requestId: mutation.requestId,
  featureKey: 'static-pages',
  action,
  target: {
    type: 'static-page',
    id: page.id,
  },
  details: {
    slug: page.slug,
    state: page.state,
    previousState: previousPage.state,
  },
  occurredAt: mutation.occurredAt,
})

export const createStaticPageRemovedAuditEvent = (
  page: StaticPageAdminDetail,
  mutation: StaticPagesMutation,
): StaticPageAuditEvent => ({
  actor: {
    kind: 'authenticated',
    ...mutation.actor,
  },
  requestId: mutation.requestId,
  featureKey: 'static-pages',
  action: 'static-pages.page.removed',
  target: {
    type: 'static-page',
    id: page.id,
  },
  details: {
    slug: page.slug,
    state: page.state,
  },
  occurredAt: mutation.occurredAt,
})

export const createStaticPageGroupAuditEvent = (
  action:
    | 'static-pages.group.created'
    | 'static-pages.group.updated'
    | 'static-pages.group.removed',
  group: StaticPageGroup,
  mutation: StaticPagesMutation,
  ungroupedPageCount?: number,
): StaticPageAuditEvent => ({
  actor: {
    kind: 'authenticated',
    ...mutation.actor,
  },
  requestId: mutation.requestId,
  featureKey: 'static-pages',
  action,
  target: {
    type: 'static-page-group',
    id: group.id,
  },
  details: {
    slug: group.slug,
    isActive: group.isActive,
    ...(ungroupedPageCount === undefined ? {} : { ungroupedPageCount }),
  },
  occurredAt: mutation.occurredAt,
})

export const createStaticPageGroupsReorderedAuditEvent = (
  orderedIds: readonly string[],
  mutation: StaticPagesMutation,
): StaticPageAuditEvent => ({
  actor: {
    kind: 'authenticated',
    ...mutation.actor,
  },
  requestId: mutation.requestId,
  featureKey: 'static-pages',
  action: 'static-pages.groups.reordered',
  target: {
    type: 'static-page-groups',
    id: mutation.actor.municipalityId,
  },
  details: {
    orderedIds,
  },
  occurredAt: mutation.occurredAt,
})

const ukrainianCollator = new Intl.Collator('uk-UA', {
  sensitivity: 'base',
  numeric: true,
})

const clonePage = (page: StaticPageAdminDetail): StaticPageAdminDetail => ({
  id: page.id,
  slug: page.slug,
  title: page.title,
  state: page.state,
  publishedAt: page.publishedAt,
  inMenu: page.inMenu,
  menuIcon: page.menuIcon,
  sort: page.sort,
  group: page.group
    ? {
        id: page.group.id,
        slug: page.group.slug,
        title: page.group.title,
        isActive: page.group.isActive,
      }
    : null,
  createdAt: page.createdAt,
  updatedAt: page.updatedAt,
  body: structuredClone(page.body),
  bodyHtml: page.bodyHtml,
  gallery: page.gallery.map((item) => structuredClone(item)),
  documents: page.documents.map((item) => structuredClone(item)),
})

const bySortThenTitle = (
  left: { readonly sort: number; readonly title: string },
  right: { readonly sort: number; readonly title: string },
): number =>
  left.sort - right.sort || ukrainianCollator.compare(left.title, right.title)

const toSummary = (page: StaticPageAdminDetail) => ({
  id: page.id,
  slug: page.slug,
  title: page.title,
  publishedAt: page.publishedAt,
  sort: page.sort,
})

const toMenuItem = (page: StaticPageAdminDetail) => ({
  id: page.id,
  title: page.title,
  path: `${staticPagesFeatureDefinition.publicPath}/${page.slug}`,
  menuIcon: page.menuIcon,
  sort: page.sort,
})

const toAdminItem = (page: StaticPageAdminDetail): StaticPageAdminItem => {
  return {
    id: page.id,
    slug: page.slug,
    title: page.title,
    state: page.state,
    publishedAt: page.publishedAt,
    inMenu: page.inMenu,
    menuIcon: page.menuIcon,
    sort: page.sort,
    group: page.group
      ? {
          id: page.group.id,
          slug: page.group.slug,
          title: page.group.title,
          isActive: page.group.isActive,
        }
      : null,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
  }
}

const toPublicDetail = (
  page: StaticPageAdminDetail,
): StaticPagePublicDetail => ({
  id: page.id,
  slug: page.slug,
  title: page.title,
  bodyHtml: page.bodyHtml,
  publishedAt: page.publishedAt,
  updatedAt: page.updatedAt,
  group: page.group
    ? {
        id: page.group.id,
        slug: page.group.slug,
        title: page.group.title,
      }
    : null,
  gallery: page.gallery
    .filter((item) => item.object.state === 'ready')
    .map((item) => structuredClone(item)),
  documents: page.documents
    .filter((item) => item.object.state === 'ready')
    .map((item) => structuredClone(item)),
})

export const createInMemoryStaticPagesRepository = (
  seed: StaticPagesRepositorySeed = {},
  appendAuditEvent?: StaticPagesAuditWriter['append'],
): InMemoryStaticPagesRepository => {
  const groups = new Map(
    (seed.groups ?? []).map((group) => [group.id, { ...group }]),
  )
  const pages = new Map(
    (seed.pages ?? []).map((page) => [page.id, clonePage(page)]),
  )
  const redirects = new Map(
    (seed.redirects ?? []).map((redirect) => [
      redirect.oldSlug,
      { ...redirect },
    ]),
  )
  const storedObjects = new Map(
    (seed.storedObjects ?? []).map((object) => [object.id, { ...object }]),
  )
  const auditEvents: StaticPageAuditEvent[] = []
  const recordAuditEvent = async (
    event: StaticPageAuditEvent,
  ): Promise<void> => {
    await appendAuditEvent?.(event)
    auditEvents.push(structuredClone(event))
  }

  const resolveGroup = (groupId: string | null): StaticPageGroup | null =>
    groupId ? (groups.get(groupId) ?? null) : null

  const isReadyStaticPagesObject = (objectId: string): boolean => {
    const object = storedObjects.get(objectId)
    return (
      object?.state === 'ready' &&
      object.ownerFeature === staticPagesFeatureDefinition.key &&
      (seed.municipalityId === undefined ||
        object.municipalityId === seed.municipalityId)
    )
  }

  const projectObject = (objectId: string): StaticPageStoredObject => {
    const object = storedObjects.get(objectId)
    if (!object) {
      throw new Error(
        `Static Pages relation references missing object ${objectId}`,
      )
    }
    return {
      id: object.id,
      originalName: object.originalName,
      mediaType: object.mediaType,
      sizeBytes: object.sizeBytes,
      state: object.state,
    }
  }

  const publicDetail = (page: StaticPageAdminDetail): StaticPagePublicDetail =>
    toPublicDetail({
      ...page,
      gallery: page.gallery.filter((item) =>
        isReadyStaticPagesObject(item.object.id),
      ),
      documents: page.documents.filter((item) =>
        isReadyStaticPagesObject(item.object.id),
      ),
    })

  const countOtherMenuPages = (groupId: string, excludedId?: string): number =>
    [...pages.values()].filter(
      (page) =>
        page.id !== excludedId && page.group?.id === groupId && page.inMenu,
    ).length

  const validateWrite = (
    id: string | undefined,
    page: PreparedStaticPageWrite,
  ): Exclude<StaticPageMutationResult, { readonly kind: 'saved' }> | null => {
    const duplicateSlug = [...pages.values()].some(
      (candidate) => candidate.slug === page.slug && candidate.id !== id,
    )
    const redirectOwner = redirects.get(page.slug)?.pageId
    if (
      duplicateSlug ||
      (redirectOwner !== undefined && redirectOwner !== id)
    ) {
      return { kind: 'slug-conflict' }
    }

    if (page.groupId && !groups.has(page.groupId)) {
      return { kind: 'not-found' }
    }

    if (
      page.inMenu &&
      page.groupId &&
      countOtherMenuPages(page.groupId, id) >= 3
    ) {
      return { kind: 'menu-limit' }
    }

    const current = id ? pages.get(id) : undefined
    const currentRelations = new Map(
      [...(current?.gallery ?? []), ...(current?.documents ?? [])].map(
        (relation) => [relation.id, relation],
      ),
    )
    const currentGalleryIds = new Set(
      (current?.gallery ?? []).map((relation) => relation.id),
    )
    const currentDocumentIds = new Set(
      (current?.documents ?? []).map((relation) => relation.id),
    )
    const relationIdsOwnedElsewhere = new Set(
      [...pages.values()]
        .filter((candidate) => candidate.id !== id)
        .flatMap((candidate) => [
          ...candidate.gallery.map((relation) => relation.id),
          ...candidate.documents.map((relation) => relation.id),
        ]),
    )
    for (const [kind, relations] of [
      ['gallery', page.gallery],
      ['document', page.documents],
    ] as const) {
      for (const relation of relations) {
        if (
          relation.id &&
          (relationIdsOwnedElsewhere.has(relation.id) ||
            (kind === 'gallery'
              ? !currentGalleryIds.has(relation.id)
              : !currentDocumentIds.has(relation.id)))
        ) {
          return { kind: 'nested-id-conflict' }
        }
        const retained = relation.id
          ? currentRelations.get(relation.id)
          : undefined
        if (
          retained?.object.id !== relation.objectId &&
          !isReadyStaticPagesObject(relation.objectId)
        ) {
          return { kind: 'file-not-ready' }
        }
      }
    }
    if (
      page.gallery.some((relation) => {
        const retained = relation.id
          ? currentRelations.get(relation.id)
          : undefined
        const mediaType =
          retained?.object.id === relation.objectId
            ? retained.object.mediaType
            : storedObjects.get(relation.objectId)?.mediaType
        return !mediaType?.startsWith('image/')
      })
    ) {
      return { kind: 'file-type-invalid' }
    }

    return null
  }

  const materializeGallery = (
    input: PreparedStaticPageWrite,
    current: StaticPageAdminDetail | null,
  ): StaticPageGalleryItem[] => {
    const existing = new Map(
      (current?.gallery ?? []).map((item) => [item.id, item]),
    )
    return input.gallery
      .map((item) => {
        const retained = item.id ? existing.get(item.id) : undefined
        return {
          id: retained?.id ?? crypto.randomUUID(),
          altText: item.altText,
          sort: item.sort,
          object:
            retained?.object.id === item.objectId
              ? structuredClone(retained.object)
              : projectObject(item.objectId),
        }
      })
      .sort(
        (left, right) =>
          left.sort - right.sort || left.id.localeCompare(right.id),
      )
  }

  const materializeDocuments = (
    input: PreparedStaticPageWrite,
    current: StaticPageAdminDetail | null,
  ): StaticPageDocumentAttachment[] => {
    const existing = new Map(
      (current?.documents ?? []).map((item) => [item.id, item]),
    )
    return input.documents
      .map((item) => {
        const retained = item.id ? existing.get(item.id) : undefined
        return {
          id: retained?.id ?? crypto.randomUUID(),
          title: item.title,
          sort: item.sort,
          object:
            retained?.object.id === item.objectId
              ? structuredClone(retained.object)
              : projectObject(item.objectId),
        }
      })
      .sort(
        (left, right) =>
          left.sort - right.sort || left.id.localeCompare(right.id),
      )
  }

  return {
    async listPublic(now) {
      const publicPages = [...pages.values()]
        .filter((page) => isStaticPagePublicAt(page, now))
        .sort(bySortThenTitle)
      const publicGroups = [...groups.values()]
        .filter((group) => group.isActive)
        .sort(bySortThenTitle)
        .flatMap((group) => {
          const groupPages = publicPages
            .filter((page) => page.group?.id === group.id)
            .map(toSummary)
          return groupPages.length > 0
            ? [
                {
                  id: group.id,
                  slug: group.slug,
                  title: group.title,
                  menuIcon: group.menuIcon,
                  sort: group.sort,
                  pages: groupPages,
                },
              ]
            : []
        })

      return {
        groups: publicGroups,
        pages: publicPages.filter((page) => page.group === null).map(toSummary),
      }
    },

    async listMenu(now) {
      const menuPages = [...pages.values()]
        .filter((page) => page.inMenu && isStaticPagePublicAt(page, now))
        .sort(bySortThenTitle)
      const menuGroups = [...groups.values()]
        .filter((group) => group.isActive)
        .sort(bySortThenTitle)
        .flatMap((group) => {
          const items = menuPages
            .filter((page) => page.group?.id === group.id)
            .map(toMenuItem)
          return items.length > 0
            ? [
                {
                  id: group.id,
                  title: group.title,
                  path: `${staticPagesFeatureDefinition.publicPath}/group/${group.slug}`,
                  menuIcon: group.menuIcon,
                  sort: group.sort,
                  items,
                },
              ]
            : []
        })

      return {
        groups: menuGroups,
        items: menuPages.filter((page) => page.group === null).map(toMenuItem),
      }
    },

    async findPublic(slug, now) {
      const page = [...pages.values()].find(
        (candidate) => candidate.slug === slug,
      )
      return page && isStaticPagePublicAt(page, now) ? publicDetail(page) : null
    },

    async findPublicRedirect(oldSlug, now) {
      const redirect = redirects.get(oldSlug)
      const page = redirect ? pages.get(redirect.pageId) : undefined
      return page && page.slug !== oldSlug && isStaticPagePublicAt(page, now)
        ? { slug: page.slug }
        : null
    },

    async findPublicGroup(slug, now) {
      const group = [...groups.values()].find(
        (candidate) => candidate.slug === slug && candidate.isActive,
      )
      if (!group) {
        return null
      }

      const groupPages = [...pages.values()]
        .filter(
          (page) =>
            page.group?.id === group.id && isStaticPagePublicAt(page, now),
        )
        .sort(bySortThenTitle)
        .map(toSummary)
      if (groupPages.length === 0) {
        return null
      }

      return {
        id: group.id,
        slug: group.slug,
        title: group.title,
        menuIcon: group.menuIcon,
        sort: group.sort,
        pages: groupPages,
      }
    },

    async findPublicAttachmentForDownload(input, now) {
      for (const page of pages.values()) {
        if (!isStaticPagePublicAt(page, now)) {
          continue
        }
        const relations =
          input.kind === 'gallery' ? page.gallery : page.documents
        const relation = relations.find(
          (candidate) => candidate.id === input.relationId,
        )
        if (!relation || !isReadyStaticPagesObject(relation.object.id)) {
          continue
        }
        const object = storedObjects.get(relation.object.id)
        if (!object) {
          continue
        }
        return {
          kind: input.kind,
          relationId: relation.id,
          objectId: object.id,
          objectKey: object.objectKey,
          originalName: object.originalName,
          mediaType: object.mediaType,
          sizeBytes: object.sizeBytes,
        }
      }
      return null
    },

    async listAdmin(query) {
      const normalizedSearch = query.search?.toLocaleLowerCase('uk-UA')
      const filtered = [...pages.values()]
        .filter((page) => {
          if (
            query.groupId !== undefined &&
            (page.group?.id ?? null) !== query.groupId
          ) {
            return false
          }
          if (query.state && page.state !== query.state) {
            return false
          }
          if (!normalizedSearch) {
            return true
          }

          return [page.title, page.group?.title ?? ''].some((value) =>
            value.toLocaleLowerCase('uk-UA').includes(normalizedSearch),
          )
        })
        .sort((left, right) =>
          ukrainianCollator.compare(left.title, right.title),
        )
      const offset = (query.page - 1) * query.pageSize

      return {
        items: filtered.slice(offset, offset + query.pageSize).map(toAdminItem),
        page: query.page,
        pageSize: query.pageSize,
        total: filtered.length,
      }
    },

    async findAdmin(id) {
      const page = pages.get(id)
      return page ? clonePage(page) : null
    },

    async listGroups() {
      return [...groups.values()]
        .sort(bySortThenTitle)
        .map((group) => ({ ...group }))
    },

    async create(input, mutation) {
      const invalid = validateWrite(undefined, input)
      if (invalid) {
        return invalid
      }

      const timestamp = mutation.occurredAt.toISOString()
      const group = resolveGroup(input.groupId)
      const page: StaticPageAdminDetail = {
        id: crypto.randomUUID(),
        slug: input.slug,
        title: input.title,
        body: structuredClone(input.body),
        bodyHtml: input.bodyHtml,
        state: 'draft',
        publishedAt: null,
        inMenu: input.inMenu,
        menuIcon: input.menuIcon,
        sort: input.sort,
        group,
        createdAt: timestamp,
        updatedAt: timestamp,
        gallery: materializeGallery(input, null),
        documents: materializeDocuments(input, null),
      }
      const auditEvent = createStaticPageAuditEvent(
        'static-pages.page.created',
        page,
        mutation,
      )
      await recordAuditEvent(auditEvent)
      pages.set(page.id, page)
      return { kind: 'saved', page: clonePage(page) }
    },

    async update(id, input, mutation) {
      const current = pages.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }

      const invalid = validateWrite(id, input)
      if (invalid) {
        return invalid
      }

      const page: StaticPageAdminDetail = {
        ...current,
        slug: input.slug,
        title: input.title,
        body: structuredClone(input.body),
        bodyHtml: input.bodyHtml,
        inMenu: input.inMenu,
        menuIcon: input.menuIcon,
        sort: input.sort,
        group: resolveGroup(input.groupId),
        updatedAt: mutation.occurredAt.toISOString(),
        gallery: materializeGallery(input, current),
        documents: materializeDocuments(input, current),
      }
      const auditEvent = createStaticPageAuditEvent(
        'static-pages.page.updated',
        page,
        mutation,
      )
      await recordAuditEvent(auditEvent)
      if (current.slug !== page.slug) {
        redirects.delete(page.slug)
        redirects.set(current.slug, {
          oldSlug: current.slug,
          pageId: page.id,
          createdAt: mutation.occurredAt.toISOString(),
        })
      }
      pages.set(id, page)
      return { kind: 'saved', page: clonePage(page) }
    },

    async setPublication(publication, mutation) {
      const current = pages.get(publication.id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (
        current.state === publication.state ||
        (current.state === 'archived' && publication.state === 'published')
      ) {
        return { kind: 'invalid-state' }
      }

      const page: StaticPageAdminDetail = {
        ...current,
        state: publication.state,
        publishedAt:
          publication.state === 'published'
            ? (publication.publishedAt ?? mutation.occurredAt.toISOString())
            : null,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      const action =
        publication.state === 'published'
          ? 'static-pages.page.published'
          : current.state === 'archived'
            ? 'static-pages.page.restored'
            : 'static-pages.page.unpublished'
      await recordAuditEvent(
        createStaticPageLifecycleAuditEvent(action, current, page, mutation),
      )
      pages.set(page.id, page)
      return { kind: 'saved', page: clonePage(page) }
    },

    async archive(id, mutation) {
      const current = pages.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.state === 'archived') {
        return { kind: 'invalid-state' }
      }

      const page: StaticPageAdminDetail = {
        ...current,
        state: 'archived',
        updatedAt: mutation.occurredAt.toISOString(),
      }
      await recordAuditEvent(
        createStaticPageLifecycleAuditEvent(
          'static-pages.page.archived',
          current,
          page,
          mutation,
        ),
      )
      pages.set(page.id, page)
      return { kind: 'saved', page: clonePage(page) }
    },

    async remove(id, mutation) {
      const current = pages.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.state !== 'archived') {
        return { kind: 'invalid-state' }
      }

      await recordAuditEvent(
        createStaticPageRemovedAuditEvent(current, mutation),
      )
      for (const [oldSlug, redirect] of redirects) {
        if (redirect.pageId === id) {
          redirects.delete(oldSlug)
        }
      }
      pages.delete(id)
      return { kind: 'removed', id }
    },

    async createGroup(input, mutation) {
      const slugExists = [...groups.values()].some(
        (group) => group.slug === input.slug,
      )
      if (slugExists) {
        return { kind: 'slug-conflict' }
      }

      const highestSort = Math.max(
        0,
        ...[...groups.values()].map((group) => group.sort),
      )
      const group: StaticPageGroup = {
        id: crypto.randomUUID(),
        ...input,
        sort: highestSort + 10,
      }
      await recordAuditEvent(
        createStaticPageGroupAuditEvent(
          'static-pages.group.created',
          group,
          mutation,
        ),
      )
      groups.set(group.id, group)
      return { kind: 'saved', group: { ...group } }
    },

    async updateGroup(id, input, mutation) {
      const current = groups.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      const slugExists = [...groups.values()].some(
        (group) => group.id !== id && group.slug === input.slug,
      )
      if (slugExists) {
        return { kind: 'slug-conflict' }
      }

      const group: StaticPageGroup = {
        ...current,
        ...input,
      }
      await recordAuditEvent(
        createStaticPageGroupAuditEvent(
          'static-pages.group.updated',
          group,
          mutation,
        ),
      )
      groups.set(group.id, group)
      for (const page of pages.values()) {
        if (page.group?.id === group.id) {
          pages.set(page.id, { ...page, group: { ...group } })
        }
      }
      return { kind: 'saved', group: { ...group } }
    },

    async reorderGroups(orderedIds, mutation) {
      const containsEveryGroup =
        orderedIds.length === groups.size &&
        orderedIds.every((id) => groups.has(id))
      if (
        !containsEveryGroup ||
        new Set(orderedIds).size !== orderedIds.length
      ) {
        return { kind: 'order-conflict' }
      }

      const reordered = orderedIds.map((id, index) => {
        const group = groups.get(id)
        if (!group) {
          throw new Error('Validated Static Pages group order lost a group')
        }
        return {
          ...group,
          sort: (index + 1) * 10,
        }
      })
      await recordAuditEvent(
        createStaticPageGroupsReorderedAuditEvent(orderedIds, mutation),
      )
      for (const group of reordered) {
        groups.set(group.id, group)
      }
      return {
        kind: 'saved',
        groups: reordered.map((group) => ({ ...group })),
      }
    },

    async removeGroup(id, mutation) {
      const group = groups.get(id)
      if (!group) {
        return { kind: 'not-found' }
      }
      const affectedPages = [...pages.values()].filter(
        (page) => page.group?.id === id,
      )
      await recordAuditEvent(
        createStaticPageGroupAuditEvent(
          'static-pages.group.removed',
          group,
          mutation,
          affectedPages.length,
        ),
      )
      groups.delete(id)
      for (const page of affectedPages) {
        pages.set(page.id, {
          ...page,
          group: null,
          updatedAt: mutation.occurredAt.toISOString(),
        })
      }
      return {
        kind: 'removed',
        id,
        ungroupedPageCount: affectedPages.length,
      }
    },

    listAuditEvents() {
      return structuredClone(auditEvents)
    },
  }
}
