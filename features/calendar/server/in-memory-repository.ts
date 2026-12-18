import { communityStructurePublicUnitPath } from '@dosvit/community-structure/definition'
import type {
  CalendarAdminEvent,
  CalendarDictionary,
  CalendarEventCard,
  CalendarFacets,
  CalendarOrganizer,
  CalendarPublicEvent,
  CalendarStoredObject,
} from '@dosvit/contracts/calendar'
import { isNewsCardPublicAt } from '@dosvit/news/server'
import {
  collectManagedImageObjectIds,
  sanitizeManagedRichText,
} from '@dosvit/rich-text'
import { isCalendarEventPublic } from './publication-policy'
import type {
  CalendarAuditEvent,
  CalendarAuditWriter,
  CalendarDictionaryKind,
  CalendarEventMutationResult,
  CalendarMutation,
  CalendarRepositorySeed,
  CalendarStoredObjectSeed,
  InMemoryCalendarRepository,
  PreparedCalendarEventWrite,
} from './repository'
import {
  cloneCalendarEvent,
  cloneCalendarOrganizer,
  createCalendarDictionaryAudit,
  createCalendarEventAudit,
} from './repository'

const ukrainianCollator = new Intl.Collator('uk-UA', {
  sensitivity: 'base',
  numeric: true,
})

const compareDictionaries = (
  left: CalendarDictionary,
  right: CalendarDictionary,
): number =>
  ukrainianCollator.compare(left.label, right.label) ||
  left.id.localeCompare(right.id)

const comparePublicEvents = (
  left: CalendarAdminEvent,
  right: CalendarAdminEvent,
): number =>
  new Date(left.startAt).getTime() - new Date(right.startAt).getTime() ||
  (left.sortOrder ?? Number.MAX_SAFE_INTEGER) -
    (right.sortOrder ?? Number.MAX_SAFE_INTEGER) ||
  left.id.localeCompare(right.id)

const compareAdminEvents = (
  left: CalendarAdminEvent,
  right: CalendarAdminEvent,
): number =>
  new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime() ||
  left.id.localeCompare(right.id)

const organizerId = (organizer: CalendarOrganizer): string =>
  organizer.kind === 'community-structure-unit'
    ? organizer.unit.id
    : organizer.enterprise.id

const organizerKey = (organizer: CalendarOrganizer): string =>
  `${organizer.kind}:${organizerId(organizer)}`

const toCard = (event: CalendarAdminEvent): CalendarEventCard => ({
  id: event.id,
  slug: event.slug,
  title: event.title,
  type: { ...event.type },
  tags: event.tags.map((tag) => ({ ...tag })),
  sortOrder: event.sortOrder,
  startAt: event.startAt,
  endAt: event.endAt,
  organizer: cloneCalendarOrganizer(event.organizer),
  territorialUnit: event.territorialUnit ? { ...event.territorialUnit } : null,
  address: event.address ? { ...event.address } : null,
  cover: event.cover ? { ...event.cover } : null,
  updatedAt: event.updatedAt,
})

const overlapsRange = (
  event: Pick<CalendarAdminEvent, 'startAt' | 'endAt'>,
  from: string | undefined,
  to: string | undefined,
): boolean => {
  if (!from || !to) {
    return true
  }
  return (
    new Date(event.startAt).getTime() < new Date(to).getTime() &&
    new Date(event.endAt).getTime() >= new Date(from).getTime()
  )
}

const normalizeSearch = (search: string | undefined): string | null => {
  const normalized = search?.trim().toLocaleLowerCase('uk-UA')
  return normalized && normalized.length > 0 ? normalized : null
}

const matchesOrganizer = (
  organizer: CalendarOrganizer | null,
  filter: { readonly kind: string; readonly id: string },
): boolean =>
  organizer !== null &&
  organizer.kind === filter.kind &&
  organizerId(organizer) === filter.id

const toStoredObject = (
  object: CalendarStoredObjectSeed,
): CalendarStoredObject => ({
  id: object.id,
  originalName: object.originalName,
  mediaType: object.mediaType,
  sizeBytes: object.sizeBytes,
  downloadUrl: object.downloadUrl,
})

const cloneSeed = (seed: CalendarRepositorySeed): CalendarRepositorySeed => ({
  ...seed,
  types: seed.types.map((value) => ({ ...value })),
  tags: seed.tags.map((value) => ({ ...value })),
  communityStructureUnits: seed.communityStructureUnits.map((unit) => ({
    ...unit,
  })),
  ...(seed.selectableCommunityStructureUnitIds
    ? {
        selectableCommunityStructureUnitIds: [
          ...seed.selectableCommunityStructureUnitIds,
        ],
      }
    : {}),
  enterprises: seed.enterprises.map((enterprise) => ({ ...enterprise })),
  territorialUnits: seed.territorialUnits.map((unit) => ({ ...unit })),
  newsTags: seed.newsTags.map((tag) => ({ ...tag })),
  documentTags: seed.documentTags.map((tag) => ({ ...tag })),
  storedObjects: seed.storedObjects.map((object) => ({ ...object })),
  ...(seed.events ? { events: seed.events.map(cloneCalendarEvent) } : {}),
  relatedNewsByTag: structuredClone(seed.relatedNewsByTag ?? {}),
  relatedDocumentsByTag: structuredClone(seed.relatedDocumentsByTag ?? {}),
})

/**
 * One complete municipality Calendar aggregate. State is replaced only after
 * audit append succeeds, matching a PostgreSQL transaction rollback.
 */
export const createInMemoryCalendarRepository = (
  originalSeed: CalendarRepositorySeed,
  appendAuditEvent?: CalendarAuditWriter['append'],
): InMemoryCalendarRepository => {
  const seed = cloneSeed(originalSeed)
  const types = new Map(seed.types.map((value) => [value.id, value]))
  const tags = new Map(seed.tags.map((value) => [value.id, value]))
  const events = new Map(
    (seed.events ?? []).map((event) => [event.id, cloneCalendarEvent(event)]),
  )
  const communityStructureUnits = new Map(
    seed.communityStructureUnits.map((unit) => [unit.id, unit]),
  )
  const selectableCommunityUnitIds = new Set(
    seed.selectableCommunityStructureUnitIds ??
      seed.communityStructureUnits.map((unit) => unit.id),
  )
  const enterprises = new Map(
    seed.enterprises.map((enterprise) => [enterprise.id, enterprise]),
  )
  const territorialUnits = new Map(
    seed.territorialUnits.map((unit) => [unit.id, unit]),
  )
  const newsTags = new Map(seed.newsTags.map((tag) => [tag.id, tag]))
  const documentTags = new Map(seed.documentTags.map((tag) => [tag.id, tag]))
  const storedObjects = new Map(
    seed.storedObjects.map((object) => [object.id, object]),
  )
  const relatedNewsByTag = seed.relatedNewsByTag ?? {}
  const relatedDocumentsByTag = seed.relatedDocumentsByTag ?? {}
  const auditEvents: CalendarAuditEvent[] = []

  const recordAudit = async (event: CalendarAuditEvent): Promise<void> => {
    await appendAuditEvent?.(event)
    auditEvents.push(structuredClone(event))
  }

  const dictionaryMap = (
    kind: CalendarDictionaryKind,
  ): Map<string, CalendarDictionary> => (kind === 'type' ? types : tags)

  const resolveOrganizer = (
    input: PreparedCalendarEventWrite['organizer'],
  ): CalendarOrganizer | null | undefined => {
    if (!input) {
      return null
    }
    if (input.kind === 'community-structure-unit') {
      const unit = communityStructureUnits.get(input.id)
      return unit
        ? {
            kind: 'community-structure-unit',
            unit: { ...unit },
            publicPath: communityStructurePublicUnitPath(unit.slug),
          }
        : undefined
    }
    const enterprise = enterprises.get(input.id)
    return enterprise
      ? { kind: 'enterprise', enterprise: { ...enterprise } }
      : undefined
  }

  const isRetainedOrganizer = (
    previous: CalendarAdminEvent | null,
    input: NonNullable<PreparedCalendarEventWrite['organizer']>,
  ): boolean =>
    previous?.organizer?.kind === input.kind &&
    organizerId(previous.organizer) === input.id

  const resolveEventAssets = (
    input: PreparedCalendarEventWrite,
  ):
    | {
        readonly cover: CalendarStoredObject | null
        readonly gallery: CalendarAdminEvent['gallery']
        readonly attachments: CalendarAdminEvent['attachments']
        readonly body: CalendarAdminEvent['body']
        readonly bodyHtml: string
      }
    | { readonly kind: 'object-not-ready' | 'nested-id-conflict' } => {
    const inlineImageObjectIds = collectManagedImageObjectIds(input.body)
    const objectIds = [
      ...(input.coverObjectId ? [input.coverObjectId] : []),
      ...input.gallery.map((item) => item.objectId),
      ...input.attachments.map((item) => item.objectId),
      ...inlineImageObjectIds,
    ]
    const objects = objectIds.map((id) => storedObjects.get(id))
    const invalidObject = objects.some(
      (object) =>
        !object ||
        object.municipalityId !== seed.municipalityId ||
        object.ownerFeature !== 'calendar' ||
        object.state !== 'ready',
    )
    if (invalidObject) {
      return { kind: 'object-not-ready' }
    }

    const imageObjectIds = new Set([
      ...(input.coverObjectId ? [input.coverObjectId] : []),
      ...input.gallery.map((item) => item.objectId),
      ...inlineImageObjectIds,
    ])
    if (
      objects.some(
        (object) =>
          object &&
          imageObjectIds.has(object.id) &&
          !object.mediaType.startsWith('image/'),
      )
    ) {
      return { kind: 'object-not-ready' }
    }

    const nestedIds = [
      ...input.gallery.flatMap((item) => (item.id ? [item.id] : [])),
      ...input.attachments.flatMap((item) => (item.id ? [item.id] : [])),
    ]
    if (new Set(nestedIds).size !== nestedIds.length) {
      return { kind: 'nested-id-conflict' }
    }

    const objectFor = (id: string): CalendarStoredObject => {
      const object = storedObjects.get(id)
      if (!object) {
        throw new Error(`Validated Calendar object ${id} is missing.`)
      }
      return toStoredObject(object)
    }
    const imageUrlFor = (id: string): string | null => {
      const object = storedObjects.get(id)
      if (!object) {
        throw new Error(`Validated Calendar object ${id} is missing.`)
      }
      return object.imageUrl
    }
    if (inlineImageObjectIds.some((id) => imageUrlFor(id) === null)) {
      return { kind: 'object-not-ready' }
    }
    const body = sanitizeManagedRichText(input.body, {
      resolveManagedImageUrl: imageUrlFor,
    })
    return {
      cover: input.coverObjectId ? objectFor(input.coverObjectId) : null,
      gallery: input.gallery
        .map((item) => ({
          id: item.id ?? crypto.randomUUID(),
          object: objectFor(item.objectId),
          caption: item.caption,
          sortOrder: item.sortOrder,
        }))
        .sort((left, right) => left.sortOrder - right.sortOrder),
      attachments: input.attachments
        .map((item) => ({
          id: item.id ?? crypto.randomUUID(),
          object: objectFor(item.objectId),
          title: item.title,
          sortOrder: item.sortOrder,
        }))
        .sort((left, right) => left.sortOrder - right.sortOrder),
      body: body.document,
      bodyHtml: body.html,
    }
  }

  const nestedIdsBelongToEvent = (
    id: string | null,
    input: PreparedCalendarEventWrite,
  ): boolean => {
    const supplied = new Set([
      ...input.gallery.flatMap((item) => (item.id ? [item.id] : [])),
      ...input.attachments.flatMap((item) => (item.id ? [item.id] : [])),
    ])
    if (supplied.size === 0) {
      return true
    }
    const current = id ? events.get(id) : undefined
    const owned = new Set([
      ...(current?.gallery.map((item) => item.id) ?? []),
      ...(current?.attachments.map((item) => item.id) ?? []),
    ])
    const other = new Set(
      [...events.values()]
        .filter((event) => event.id !== id)
        .flatMap((event) => [
          ...event.gallery.map((item) => item.id),
          ...event.attachments.map((item) => item.id),
        ]),
    )
    return [...supplied].every(
      (nestedId) => owned.has(nestedId) || !other.has(nestedId),
    )
  }

  const validateWrite = (
    id: string | null,
    input: PreparedCalendarEventWrite,
  ):
    | {
        readonly type: CalendarDictionary
        readonly selectedTags: CalendarDictionary[]
        readonly organizer: CalendarOrganizer | null
        readonly territorialUnit: CalendarAdminEvent['territorialUnit']
        readonly assets: {
          readonly cover: CalendarStoredObject | null
          readonly gallery: CalendarAdminEvent['gallery']
          readonly attachments: CalendarAdminEvent['attachments']
          readonly body: CalendarAdminEvent['body']
          readonly bodyHtml: string
        }
      }
    | Exclude<CalendarEventMutationResult, { readonly kind: 'saved' }> => {
    const previous = id ? (events.get(id) ?? null) : null
    const slugExists = [...events.values()].some(
      (event) => event.id !== id && event.slug === input.slug,
    )
    if (slugExists) {
      return { kind: 'slug-conflict' }
    }

    const type = types.get(input.typeId)
    const selectedTags = input.tagIds.map((tagId) => tags.get(tagId))
    const organizer = resolveOrganizer(input.organizer)
    const territorialUnit = input.territorialUnitId
      ? territorialUnits.get(input.territorialUnitId)
      : null
    const newsTag = input.newsTagId ? newsTags.get(input.newsTagId) : null
    const documentTag = input.documentTagId
      ? documentTags.get(input.documentTagId)
      : null
    if (
      !type ||
      selectedTags.some((tag) => !tag) ||
      organizer === undefined ||
      (input.territorialUnitId !== null && !territorialUnit) ||
      (input.newsTagId !== null && !newsTag) ||
      (input.documentTagId !== null && !documentTag)
    ) {
      return { kind: 'reference-not-found' }
    }

    const resolvedTags = selectedTags.filter((tag): tag is CalendarDictionary =>
      Boolean(tag),
    )
    const hasInactiveNewReference =
      (!type.isActive && previous?.type.id !== type.id) ||
      resolvedTags.some(
        (tag) =>
          !tag.isActive &&
          !previous?.tags.some((currentTag) => currentTag.id === tag.id),
      ) ||
      (input.organizer?.kind === 'community-structure-unit' &&
        !selectableCommunityUnitIds.has(input.organizer.id) &&
        !isRetainedOrganizer(previous, input.organizer)) ||
      (input.organizer?.kind === 'enterprise' &&
        organizer?.kind === 'enterprise' &&
        organizer.enterprise.status !== 'active' &&
        !isRetainedOrganizer(previous, input.organizer)) ||
      (documentTag?.isActive === false &&
        previous?.documentTagId !== documentTag.id)
    if (hasInactiveNewReference) {
      return { kind: 'inactive-reference' }
    }

    if (!nestedIdsBelongToEvent(id, input)) {
      return { kind: 'nested-id-conflict' }
    }
    const assets = resolveEventAssets(input)
    if ('kind' in assets) {
      return assets
    }

    return {
      type,
      selectedTags: resolvedTags,
      organizer,
      territorialUnit: territorialUnit ? { ...territorialUnit } : null,
      assets,
    }
  }

  const saveEvent = async (
    previous: CalendarAdminEvent | null,
    event: CalendarAdminEvent,
    action: Extract<CalendarAuditEvent['action'], `calendar.event.${string}`>,
    mutation: CalendarMutation,
  ): Promise<CalendarEventMutationResult> => {
    await recordAudit(
      createCalendarEventAudit(action, previous, event, mutation),
    )
    events.set(event.id, cloneCalendarEvent(event))
    return { kind: 'saved', event: cloneCalendarEvent(event) }
  }

  const transition = async (
    id: string,
    allowedStates: readonly CalendarAdminEvent['state'][],
    nextState: CalendarAdminEvent['state'],
    action: Extract<CalendarAuditEvent['action'], `calendar.event.${string}`>,
    mutation: CalendarMutation,
  ): Promise<CalendarEventMutationResult> => {
    const current = events.get(id)
    if (!current) {
      return { kind: 'not-found' }
    }
    if (!allowedStates.includes(current.state)) {
      return { kind: 'invalid-state' }
    }
    const event: CalendarAdminEvent = {
      ...current,
      state: nextState,
      archivedAt:
        nextState === 'archived' ? mutation.occurredAt.toISOString() : null,
      updatedAt: mutation.occurredAt.toISOString(),
    }
    return saveEvent(current, event, action, mutation)
  }

  const publicDetail = (
    event: CalendarAdminEvent,
    now: Date,
  ): CalendarPublicEvent => ({
    ...toCard(event),
    registrationUrl: event.registrationUrl,
    bodyHtml: event.bodyHtml,
    gallery: event.gallery.map((item) => ({
      ...item,
      object: { ...item.object },
    })),
    attachments: event.attachments.map((item) => ({
      ...item,
      object: { ...item.object },
    })),
    relatedNews: event.newsTagId
      ? (relatedNewsByTag[event.newsTagId] ?? [])
          .filter((article) => isNewsCardPublicAt(article, now))
          .map((article) => structuredClone(article))
      : [],
    relatedDocuments: event.documentTagId
      ? (relatedDocumentsByTag[event.documentTagId] ?? []).map((document) =>
          structuredClone(document),
        )
      : [],
    createdAt: event.createdAt,
  })

  const dictionaryAction = (
    kind: CalendarDictionaryKind,
    verb: 'created' | 'updated' | 'activated' | 'deactivated' | 'removed',
  ): Exclude<CalendarAuditEvent['action'], `calendar.event.${string}`> => {
    const actions = {
      type: {
        created: 'calendar.type.created',
        updated: 'calendar.type.updated',
        activated: 'calendar.type.activated',
        deactivated: 'calendar.type.deactivated',
        removed: 'calendar.type.removed',
      },
      tag: {
        created: 'calendar.tag.created',
        updated: 'calendar.tag.updated',
        activated: 'calendar.tag.activated',
        deactivated: 'calendar.tag.deactivated',
        removed: 'calendar.tag.removed',
      },
    } as const
    return actions[kind][verb]
  }

  return {
    async listPublic(query) {
      const search = normalizeSearch(query.search)
      const visible = [...events.values()]
        .filter(
          (event) =>
            isCalendarEventPublic(event) &&
            (!search ||
              [
                event.title,
                event.type.label,
                ...event.tags.map((tag) => tag.label),
              ]
                .join(' ')
                .toLocaleLowerCase('uk-UA')
                .includes(search)) &&
            (query.typeIds.length === 0 ||
              query.typeIds.includes(event.type.id)) &&
            (query.tagIds.length === 0 ||
              event.tags.some((tag) => query.tagIds.includes(tag.id))) &&
            (query.organizers.length === 0 ||
              query.organizers.some((organizer) =>
                matchesOrganizer(event.organizer, organizer),
              )) &&
            (query.territorialUnitIds.length === 0 ||
              (event.territorialUnit !== null &&
                query.territorialUnitIds.includes(event.territorialUnit.id))) &&
            overlapsRange(event, query.from, query.to),
        )
        .sort(comparePublicEvents)
      const offset = (query.page - 1) * query.pageSize
      return {
        items: visible.slice(offset, offset + query.pageSize).map(toCard),
        page: query.page,
        pageSize: query.pageSize,
        total: visible.length,
      }
    },

    async findPublic(slug, now) {
      const event = [...events.values()].find(
        (candidate) => candidate.slug === slug,
      )
      return event && isCalendarEventPublic(event)
        ? publicDetail(event, now)
        : null
    },

    async publicFacets(range) {
      const publicEvents = [...events.values()].filter(
        (event) =>
          isCalendarEventPublic(event) &&
          overlapsRange(event, range.from, range.to),
      )
      const typeIds = new Set(publicEvents.map((event) => event.type.id))
      const tagIds = new Set(
        publicEvents.flatMap((event) => event.tags.map((tag) => tag.id)),
      )
      const organizerByKey = new Map<string, CalendarOrganizer>()
      const territorialById = new Map<
        string,
        NonNullable<CalendarAdminEvent['territorialUnit']>
      >()
      for (const event of publicEvents) {
        if (event.organizer) {
          const organizer = cloneCalendarOrganizer(event.organizer)
          if (organizer) {
            organizerByKey.set(organizerKey(event.organizer), organizer)
          }
        }
        if (event.territorialUnit) {
          territorialById.set(event.territorialUnit.id, {
            ...event.territorialUnit,
          })
        }
      }
      const facets: CalendarFacets = {
        types: [...types.values()]
          .filter((value) => typeIds.has(value.id))
          .sort(compareDictionaries)
          .map((value) => ({ ...value })),
        tags: [...tags.values()]
          .filter((value) => tagIds.has(value.id))
          .sort(compareDictionaries)
          .map((value) => ({ ...value })),
        organizers: [...organizerByKey.values()].sort((left, right) =>
          organizerKey(left).localeCompare(organizerKey(right)),
        ),
        territorialUnits: [...territorialById.values()].sort(
          (left, right) =>
            ukrainianCollator.compare(left.label, right.label) ||
            left.id.localeCompare(right.id),
        ),
      }
      return facets
    },

    async upcoming(limit, now) {
      return [...events.values()]
        .filter(
          (event) =>
            isCalendarEventPublic(event) &&
            new Date(event.endAt).getTime() >= now.getTime(),
        )
        .sort(comparePublicEvents)
        .slice(0, limit)
        .map(toCard)
    },

    async listAdmin(query) {
      const search = normalizeSearch(query.search)
      const filtered = [...events.values()]
        .filter(
          (event) =>
            (!search ||
              [event.title, event.slug]
                .join(' ')
                .toLocaleLowerCase('uk-UA')
                .includes(search)) &&
            (!query.state || event.state === query.state) &&
            (!query.typeId || event.type.id === query.typeId) &&
            (!query.tagId ||
              event.tags.some((tag) => tag.id === query.tagId)) &&
            (!query.organizer ||
              matchesOrganizer(event.organizer, query.organizer)) &&
            (!query.territorialUnitId ||
              event.territorialUnit?.id === query.territorialUnitId) &&
            overlapsRange(event, query.from, query.to),
        )
        .sort(compareAdminEvents)
      const offset = (query.page - 1) * query.pageSize
      return {
        items: filtered.slice(offset, offset + query.pageSize).map((event) => {
          const {
            registrationUrl: _registrationUrl,
            body: _body,
            bodyHtml: _bodyHtml,
            gallery: _gallery,
            attachments: _attachments,
            newsTagId: _newsTagId,
            documentTagId: _documentTagId,
            createdAt: _createdAt,
            ...item
          } = cloneCalendarEvent(event)
          return item
        }),
        page: query.page,
        pageSize: query.pageSize,
        total: filtered.length,
      }
    },

    async findAdmin(id) {
      const event = events.get(id)
      return event ? cloneCalendarEvent(event) : null
    },

    async adminReferences() {
      return {
        types: [...types.values()]
          .sort(compareDictionaries)
          .map((value) => ({ ...value })),
        tags: [...tags.values()]
          .sort(compareDictionaries)
          .map((value) => ({ ...value })),
        communityStructureUnits: [...communityStructureUnits.values()].map(
          (value) => ({ ...value }),
        ),
        enterprises: [...enterprises.values()].map((value) => ({ ...value })),
        territorialUnits: [...territorialUnits.values()].map((value) => ({
          ...value,
        })),
        newsTags: [...newsTags.values()].map((value) => ({ ...value })),
        documentTags: [...documentTags.values()].map((value) => ({ ...value })),
      }
    },

    async create(input, mutation) {
      const resolved = validateWrite(null, input)
      if ('kind' in resolved) {
        return resolved
      }
      const timestamp = mutation.occurredAt.toISOString()
      const event: CalendarAdminEvent = {
        id: crypto.randomUUID(),
        slug: input.slug,
        title: input.title,
        state: 'draft',
        type: { ...resolved.type },
        tags: resolved.selectedTags.map((tag) => ({ ...tag })),
        sortOrder: input.sortOrder,
        startAt: input.startAt,
        endAt: input.endAt,
        organizer: cloneCalendarOrganizer(resolved.organizer),
        territorialUnit: resolved.territorialUnit,
        address: input.address ? { ...input.address } : null,
        registrationUrl: input.registrationUrl,
        body: structuredClone(resolved.assets.body),
        bodyHtml: resolved.assets.bodyHtml,
        cover: resolved.assets.cover,
        gallery: resolved.assets.gallery,
        attachments: resolved.assets.attachments,
        newsTagId: input.newsTagId,
        documentTagId: input.documentTagId,
        createdAt: timestamp,
        updatedAt: timestamp,
        archivedAt: null,
      }
      return saveEvent(null, event, 'calendar.event.created', mutation)
    },

    async update(id, input, mutation) {
      const current = events.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.state === 'archived') {
        return { kind: 'invalid-state' }
      }
      const resolved = validateWrite(id, input)
      if ('kind' in resolved) {
        return resolved
      }
      const event: CalendarAdminEvent = {
        ...current,
        slug: input.slug,
        title: input.title,
        type: { ...resolved.type },
        tags: resolved.selectedTags.map((tag) => ({ ...tag })),
        sortOrder: input.sortOrder,
        startAt: input.startAt,
        endAt: input.endAt,
        organizer: cloneCalendarOrganizer(resolved.organizer),
        territorialUnit: resolved.territorialUnit,
        address: input.address ? { ...input.address } : null,
        registrationUrl: input.registrationUrl,
        body: structuredClone(resolved.assets.body),
        bodyHtml: resolved.assets.bodyHtml,
        cover: resolved.assets.cover,
        gallery: resolved.assets.gallery,
        attachments: resolved.assets.attachments,
        newsTagId: input.newsTagId,
        documentTagId: input.documentTagId,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      return saveEvent(current, event, 'calendar.event.updated', mutation)
    },

    async publish(id, mutation) {
      return transition(
        id,
        ['draft'],
        'published',
        'calendar.event.published',
        mutation,
      )
    },

    async unpublish(id, mutation) {
      return transition(
        id,
        ['published'],
        'draft',
        'calendar.event.unpublished',
        mutation,
      )
    },

    async archive(id, mutation) {
      return transition(
        id,
        ['draft', 'published'],
        'archived',
        'calendar.event.archived',
        mutation,
      )
    },

    async restore(id, mutation) {
      return transition(
        id,
        ['archived'],
        'draft',
        'calendar.event.restored',
        mutation,
      )
    },

    async remove(id, mutation) {
      const current = events.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.state !== 'archived') {
        return { kind: 'invalid-state' }
      }
      await recordAudit(
        createCalendarEventAudit(
          'calendar.event.removed',
          current,
          current,
          mutation,
        ),
      )
      events.delete(id)
      return { kind: 'removed', id }
    },

    async listDictionaries(kind) {
      return [...dictionaryMap(kind).values()]
        .sort(compareDictionaries)
        .map((value) => ({ ...value }))
    },

    async createDictionary(kind, input, mutation) {
      const values = dictionaryMap(kind)
      if ([...values.values()].some((value) => value.slug === input.slug)) {
        return { kind: 'slug-conflict' }
      }
      const timestamp = mutation.occurredAt.toISOString()
      const value: CalendarDictionary = {
        id: crypto.randomUUID(),
        ...input,
        isActive: true,
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      await recordAudit(
        createCalendarDictionaryAudit(
          dictionaryAction(kind, 'created'),
          kind,
          value,
          mutation,
        ),
      )
      values.set(value.id, { ...value })
      return { kind: 'saved', value: { ...value } }
    },

    async updateDictionary(kind, id, input, mutation) {
      const values = dictionaryMap(kind)
      const current = values.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (
        [...values.values()].some(
          (value) => value.id !== id && value.slug === input.slug,
        )
      ) {
        return { kind: 'slug-conflict' }
      }
      const value: CalendarDictionary = {
        ...current,
        ...input,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      await recordAudit(
        createCalendarDictionaryAudit(
          dictionaryAction(kind, 'updated'),
          kind,
          value,
          mutation,
        ),
      )
      values.set(id, { ...value })
      return { kind: 'saved', value: { ...value } }
    },

    async setDictionaryActive(kind, id, isActive, mutation) {
      const values = dictionaryMap(kind)
      const current = values.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      const value: CalendarDictionary = {
        ...current,
        isActive,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      await recordAudit(
        createCalendarDictionaryAudit(
          dictionaryAction(kind, isActive ? 'activated' : 'deactivated'),
          kind,
          value,
          mutation,
        ),
      )
      values.set(id, { ...value })
      return { kind: 'saved', value: { ...value } }
    },

    async removeDictionary(kind, id, mutation) {
      const values = dictionaryMap(kind)
      const current = values.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      const inUse = [...events.values()].some((event) =>
        kind === 'type'
          ? event.type.id === id
          : event.tags.some((tag) => tag.id === id),
      )
      if (inUse) {
        return { kind: 'in-use' }
      }
      await recordAudit(
        createCalendarDictionaryAudit(
          dictionaryAction(kind, 'removed'),
          kind,
          current,
          mutation,
        ),
      )
      values.delete(id)
      return { kind: 'removed', id }
    },

    listAuditEvents() {
      return auditEvents.map((event) => structuredClone(event))
    },
  }
}
