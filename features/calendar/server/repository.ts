import type {
  CalendarAdminEvent,
  CalendarAdminList,
  CalendarAdminListInput,
  CalendarAdminReferences,
  CalendarDictionary,
  CalendarDictionaryWrite,
  CalendarEventCard,
  CalendarEventState,
  CalendarEventWrite,
  CalendarFacets,
  CalendarOrganizer,
  CalendarPublicEvent,
  CalendarPublicList,
  CalendarPublicListInput,
  CalendarStoredObject,
  CalendarTerritorialUnit,
} from '@dosvit/contracts/calendar'
import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type {
  DocumentReference,
  DocumentTag,
} from '@dosvit/contracts/documents'
import type { EnterpriseReference } from '@dosvit/contracts/enterprises-registry'
import type { NewsArticleCard, NewsTag } from '@dosvit/contracts/news'
import type { TiptapManagedDocument } from '@dosvit/contracts/rich-text'
import { collectManagedImageObjectIds } from '@dosvit/rich-text'

export type PreparedCalendarEventWrite = Omit<CalendarEventWrite, 'body'> & {
  readonly body: TiptapManagedDocument
}

export type CalendarMutation = {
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

export type CalendarAuditEvent = {
  readonly actor: {
    readonly kind: 'authenticated'
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly featureKey: 'calendar'
  readonly action:
    | 'calendar.event.created'
    | 'calendar.event.updated'
    | 'calendar.event.published'
    | 'calendar.event.unpublished'
    | 'calendar.event.archived'
    | 'calendar.event.restored'
    | 'calendar.event.removed'
    | 'calendar.type.created'
    | 'calendar.type.updated'
    | 'calendar.type.activated'
    | 'calendar.type.deactivated'
    | 'calendar.type.removed'
    | 'calendar.tag.created'
    | 'calendar.tag.updated'
    | 'calendar.tag.activated'
    | 'calendar.tag.deactivated'
    | 'calendar.tag.removed'
  readonly target: {
    readonly type: 'calendar-event' | 'calendar-type' | 'calendar-tag'
    readonly id: string
  }
  readonly details: {
    readonly slug: string
    readonly previousState: CalendarEventState | null
    readonly state: CalendarEventState | null
    readonly typeId: string | null
    readonly tagIds: readonly string[]
    readonly objectIds: readonly string[]
    readonly inlineImageObjectIds: readonly string[]
  }
  readonly occurredAt: Date
}

export type CalendarAuditWriter = {
  readonly append: (event: CalendarAuditEvent) => Promise<unknown>
}

export type CalendarEventMutationResult =
  | { readonly kind: 'saved'; readonly event: CalendarAdminEvent }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'slug-conflict' }
  | { readonly kind: 'reference-not-found' }
  | { readonly kind: 'inactive-reference' }
  | { readonly kind: 'object-not-ready' }
  | { readonly kind: 'nested-id-conflict' }
  | { readonly kind: 'invalid-state' }

export type CalendarEventRemoveResult =
  | { readonly kind: 'removed'; readonly id: string }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'invalid-state' }

export type CalendarDictionaryKind = 'type' | 'tag'

export type CalendarDictionaryMutationResult =
  | { readonly kind: 'saved'; readonly value: CalendarDictionary }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'slug-conflict' }
  | { readonly kind: 'in-use' }

export type CalendarDictionaryRemoveResult =
  | { readonly kind: 'removed'; readonly id: string }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'in-use' }

export type CalendarStoredObjectSeed = CalendarStoredObject & {
  readonly municipalityId: string
  readonly ownerFeature: string
  readonly state: 'pending' | 'ready' | 'retired' | 'deleted'
  readonly imageUrl: string | null
}

export type CalendarRepositorySeed = {
  readonly municipalityId: string
  readonly types: readonly CalendarDictionary[]
  readonly tags: readonly CalendarDictionary[]
  readonly communityStructureUnits: readonly CommunityStructureUnitReference[]
  readonly selectableCommunityStructureUnitIds?: readonly string[]
  readonly enterprises: readonly EnterpriseReference[]
  readonly territorialUnits: readonly CalendarTerritorialUnit[]
  readonly newsTags: readonly NewsTag[]
  readonly documentTags: readonly DocumentTag[]
  readonly storedObjects: readonly CalendarStoredObjectSeed[]
  readonly events?: readonly CalendarAdminEvent[]
  readonly relatedNewsByTag?: Readonly<
    Record<string, readonly NewsArticleCard[]>
  >
  readonly relatedDocumentsByTag?: Readonly<
    Record<string, readonly DocumentReference[]>
  >
}

export type CalendarRepository = {
  listPublic(query: CalendarPublicListInput): Promise<CalendarPublicList>
  findPublic(slug: string, now: Date): Promise<CalendarPublicEvent | null>
  publicFacets(range: {
    readonly from?: string | undefined
    readonly to?: string | undefined
  }): Promise<CalendarFacets>
  upcoming(limit: number, now: Date): Promise<CalendarEventCard[]>
  listAdmin(query: CalendarAdminListInput): Promise<CalendarAdminList>
  findAdmin(id: string): Promise<CalendarAdminEvent | null>
  adminReferences(): Promise<CalendarAdminReferences>
  create(
    input: PreparedCalendarEventWrite,
    mutation: CalendarMutation,
  ): Promise<CalendarEventMutationResult>
  update(
    id: string,
    input: PreparedCalendarEventWrite,
    mutation: CalendarMutation,
  ): Promise<CalendarEventMutationResult>
  publish(
    id: string,
    mutation: CalendarMutation,
  ): Promise<CalendarEventMutationResult>
  unpublish(
    id: string,
    mutation: CalendarMutation,
  ): Promise<CalendarEventMutationResult>
  archive(
    id: string,
    mutation: CalendarMutation,
  ): Promise<CalendarEventMutationResult>
  restore(
    id: string,
    mutation: CalendarMutation,
  ): Promise<CalendarEventMutationResult>
  remove(
    id: string,
    mutation: CalendarMutation,
  ): Promise<CalendarEventRemoveResult>
  listDictionaries(kind: CalendarDictionaryKind): Promise<CalendarDictionary[]>
  createDictionary(
    kind: CalendarDictionaryKind,
    input: CalendarDictionaryWrite,
    mutation: CalendarMutation,
  ): Promise<CalendarDictionaryMutationResult>
  updateDictionary(
    kind: CalendarDictionaryKind,
    id: string,
    input: CalendarDictionaryWrite,
    mutation: CalendarMutation,
  ): Promise<CalendarDictionaryMutationResult>
  setDictionaryActive(
    kind: CalendarDictionaryKind,
    id: string,
    isActive: boolean,
    mutation: CalendarMutation,
  ): Promise<CalendarDictionaryMutationResult>
  removeDictionary(
    kind: CalendarDictionaryKind,
    id: string,
    mutation: CalendarMutation,
  ): Promise<CalendarDictionaryRemoveResult>
}

export type InMemoryCalendarRepository = CalendarRepository & {
  readonly listAuditEvents: () => readonly CalendarAuditEvent[]
}

export const cloneCalendarOrganizer = (
  organizer: CalendarOrganizer | null,
): CalendarOrganizer | null => {
  if (!organizer) {
    return null
  }
  return organizer.kind === 'community-structure-unit'
    ? { ...organizer, unit: { ...organizer.unit } }
    : { ...organizer, enterprise: { ...organizer.enterprise } }
}

export const cloneCalendarEvent = (
  event: CalendarAdminEvent,
): CalendarAdminEvent => ({
  ...event,
  type: { ...event.type },
  tags: event.tags.map((tag) => ({ ...tag })),
  organizer: cloneCalendarOrganizer(event.organizer),
  territorialUnit: event.territorialUnit ? { ...event.territorialUnit } : null,
  address: event.address ? { ...event.address } : null,
  body: structuredClone(event.body),
  cover: event.cover ? { ...event.cover } : null,
  gallery: event.gallery.map((item) => ({
    ...item,
    object: { ...item.object },
  })),
  attachments: event.attachments.map((item) => ({
    ...item,
    object: { ...item.object },
  })),
})

export const createCalendarEventAudit = (
  action: Extract<CalendarAuditEvent['action'], `calendar.event.${string}`>,
  previous: CalendarAdminEvent | null,
  event: CalendarAdminEvent,
  mutation: CalendarMutation,
): CalendarAuditEvent => {
  const inlineImageObjectIds = collectManagedImageObjectIds(event.body)
  const objectIds = [
    ...(event.cover ? [event.cover.id] : []),
    ...event.gallery.map((item) => item.object.id),
    ...event.attachments.map((item) => item.object.id),
    ...inlineImageObjectIds,
  ]
  return {
    actor: { kind: 'authenticated', ...mutation.actor },
    requestId: mutation.requestId,
    featureKey: 'calendar',
    action,
    target: { type: 'calendar-event', id: event.id },
    details: {
      slug: event.slug,
      previousState: previous?.state ?? null,
      state: event.state,
      typeId: event.type.id,
      tagIds: event.tags.map((tag) => tag.id),
      objectIds: [...new Set(objectIds)],
      inlineImageObjectIds,
    },
    occurredAt: mutation.occurredAt,
  }
}

export const createCalendarDictionaryAudit = (
  action: Exclude<CalendarAuditEvent['action'], `calendar.event.${string}`>,
  kind: CalendarDictionaryKind,
  value: CalendarDictionary,
  mutation: CalendarMutation,
): CalendarAuditEvent => ({
  actor: { kind: 'authenticated', ...mutation.actor },
  requestId: mutation.requestId,
  featureKey: 'calendar',
  action,
  target: {
    type: kind === 'type' ? 'calendar-type' : 'calendar-tag',
    id: value.id,
  },
  details: {
    slug: value.slug,
    previousState: null,
    state: null,
    typeId: kind === 'type' ? value.id : null,
    tagIds: kind === 'tag' ? [value.id] : [],
    objectIds: [],
    inlineImageObjectIds: [],
  },
  occurredAt: mutation.occurredAt,
})
