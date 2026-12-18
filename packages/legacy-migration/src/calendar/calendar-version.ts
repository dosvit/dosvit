import { CalendarImportError } from './calendar-error'

export const calendarServingVersion = '0.0.1-beta.20' as const
export type CalendarSourceVersion = typeof calendarServingVersion

export const calendarServingCommit =
  '8f874af42a4958463448eda4bdadc3c76166d9aa' as const
export const calendarServingRootTree =
  '92654fbe8a6fb73d25d65acaae6ee5d7dab51638' as const
export const calendarServingDatamodelTree =
  '40ce83de9623bdafb182fde83f02b02096acb260' as const
export const calendarServingManifestBlob =
  'aa8104c8471f20024decdaddd9395b28ecca9f42' as const

export const calendarServingDatamodelBlobs = {
  'attachment.graphql': 'd09806a08023bf9d18d10f07f8e2f49a3c4415b3',
  'event.graphql': '47a008e2ea3071503914fbfa1e9a4959b34b9b8c',
  'file.graphql': 'bd808cb23ec7c36ad11751a241e5fdd6a0ba7e73',
  'gallery.graphql': 'd5d4e3a46ad834e97d2033f6aa05b70d2951600b',
  'geocodingAddress.graphql': 'da712d521dc2304d91f4a8f1d20afafaf5db3b2d',
  'tag.graphql': '2fcbeb33099a55fda41aaa491036b3b57a0072c8',
  'type.graphql': '3d21fd734ef06c329313691d2e1f3f3fd933fdcd',
} as const

export const calendarKnownVersions = [
  '0.0.1-beta.1',
  '0.0.1-beta.2',
  '0.0.1-beta.3',
  '0.0.1-beta.4',
  '0.0.1-beta.5',
  '0.0.1-beta.6',
  '0.0.1-beta.7',
  '0.0.1-beta.8',
  '0.0.1-beta.9',
  '0.0.1-beta.10',
  '0.0.1-beta.11',
  '0.0.1-beta.12',
  '0.0.1-beta.13',
  '0.0.1-beta.14',
  '0.0.1-beta.15',
  '0.0.1-beta.16',
  '0.0.1-beta.17',
  '0.0.1-beta.18',
  '0.0.1-beta.19',
  calendarServingVersion,
  '0.0.1-beta.21',
] as const

export type CalendarSourceAdapter = {
  readonly version: CalendarSourceVersion
  readonly adapter: 'prisma-1-calendar-beta20'
  readonly sourceCommit: typeof calendarServingCommit
  readonly rootTree: typeof calendarServingRootTree
  readonly datamodelTree: typeof calendarServingDatamodelTree
}

export const selectCalendarSourceAdapter = (
  version: string,
): CalendarSourceAdapter => {
  if (version === calendarServingVersion) {
    return {
      version,
      adapter: 'prisma-1-calendar-beta20',
      sourceCommit: calendarServingCommit,
      rootTree: calendarServingRootTree,
      datamodelTree: calendarServingDatamodelTree,
    }
  }
  if ((calendarKnownVersions as readonly string[]).includes(version)) {
    throw new CalendarImportError(
      version === '0.0.1-beta.18'
        ? 'CALENDAR_FALLBACK_SOURCE_REJECTED'
        : 'CALENDAR_SOURCE_VERSION_REQUIRES_REVIEW',
      version === '0.0.1-beta.18'
        ? 'Calendar beta.18 is fallback history and must not be merged into beta.20'
        : 'Known Calendar version has no reviewed serving apply adapter',
    )
  }
  throw new CalendarImportError(
    'CALENDAR_SOURCE_VERSION_UNKNOWN',
    'Calendar source version is absent from the reviewed repository inventory',
  )
}
