import type { CalendarRepository } from './repository'

export type CalendarActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type CalendarMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type CalendarEventSearchAction =
  | 'create'
  | 'update'
  | 'publish'
  | 'unpublish'
  | 'archive'
  | 'restore'
  | 'remove'

export type CalendarDictionarySearchAction =
  | 'create-type'
  | 'update-type'
  | 'set-type-active'
  | 'remove-type'
  | 'create-tag'
  | 'update-tag'
  | 'set-tag-active'
  | 'remove-tag'

export type CalendarSearchMutation = {
  readonly municipalityId: string
  readonly requestId: string
  readonly action: CalendarEventSearchAction | CalendarDictionarySearchAction
  readonly targetId: string
}

/** The API host owns delivery; transport failures cannot undo committed writes. */
export type CalendarSearchPublisher = {
  readonly requestEventProjection: (
    mutation: CalendarSearchMutation & {
      readonly action: CalendarEventSearchAction
    },
  ) => Promise<void>
  readonly requestFullRebuild: (
    mutation: CalendarSearchMutation & {
      readonly action: CalendarDictionarySearchAction
    },
  ) => Promise<void>
}

/**
 * The host owns municipality resolution, identity, and the request clock. The
 * repository is already connected to exactly one municipality database.
 */
export type CalendarServerContext = {
  readonly actor: CalendarActor | null
  readonly municipality: CalendarMunicipality
  readonly requestId: string
  readonly now: Date
  readonly calendarRepository: CalendarRepository
  readonly calendarSearchPublisher?: CalendarSearchPublisher
}
