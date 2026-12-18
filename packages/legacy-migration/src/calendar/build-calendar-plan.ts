import {
  calendarAddressSchema,
  calendarExternalUrlSchema,
} from '@dosvit/contracts/calendar'

import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import type { CalendarTransformDecisions } from './calendar-decisions'
import type {
  CalendarAddressValue,
  CalendarIssue,
  CalendarMigrationValue,
  CalendarPlan,
  CalendarPlannedObject,
  CalendarPlanRecord,
  CalendarReferenceRequirement,
} from './calendar-model'
import { convertCalendarDescription } from './calendar-rich-text'
import {
  calendarMysqlTimestampIsAmbiguous,
  canonicalCalendarInstant,
  type VerifiedCalendarSourceExport,
} from './calendar-source'
import type {
  CalendarMysqlDateTime,
  CalendarSourceObject,
  CalendarSourceRecords,
} from './calendar-source-schema'
import { selectCalendarSourceAdapter } from './calendar-version'

type TargetIdFor = (identity: LegacyRecordIdentity) => string
type SourceIdentity = {
  readonly entityType: string
  readonly legacyId: string
}
type Edge = { readonly a: string; readonly b: string }

const identity = (entityType: string, legacyId: string): SourceIdentity => ({
  entityType,
  legacyId,
})

const targetIdentity = (
  entityType: string,
  legacyId: string,
): LegacyRecordIdentity => ({ entityType, legacyId })

const relationIdentity = (
  entityType: string,
  ...legacyIds: readonly string[]
): LegacyRecordIdentity => targetIdentity(entityType, JSON.stringify(legacyIds))

const record = (
  rowIdentity: LegacyRecordIdentity,
  value: CalendarMigrationValue,
): CalendarPlanRecord => ({ identity: rowIdentity, value })

class Issues {
  readonly values: CalendarIssue[] = []

  add(
    row: SourceIdentity,
    issue: Omit<CalendarIssue, 'entityType' | 'legacyId'>,
  ): void {
    this.values.push({ ...row, ...issue })
  }
}

const uniqueIndex = <Row>(
  rows: readonly Row[],
  keyFor: (row: Row) => string,
  entityType: string,
  issues: Issues,
): Map<string, Row> => {
  const index = new Map<string, Row>()
  for (const row of rows) {
    const key = keyFor(row)
    if (index.has(key)) {
      issues.add(identity(entityType, key), {
        severity: 'blocker',
        code: 'duplicate-source-identity',
        path: 'id',
        message: `Calendar export contains duplicate ${entityType} identity`,
      })
      continue
    }
    index.set(key, row)
  }
  return index
}

const edgeIndex = (edges: readonly Edge[]): Map<string, Edge[]> => {
  const index = new Map<string, Edge[]>()
  for (const edge of edges) {
    const values = index.get(edge.a) ?? []
    values.push(edge)
    index.set(edge.a, values)
  }
  return index
}

const validateEdges = (input: {
  readonly name: string
  readonly edges: readonly Edge[]
  readonly left: ReadonlyMap<string, unknown>
  readonly right: ReadonlyMap<string, unknown>
  readonly issues: Issues
}): void => {
  const seen = new Set<string>()
  for (const edge of input.edges) {
    const key = `${edge.a}\u001f${edge.b}`
    if (seen.has(key)) {
      input.issues.add(identity(input.name, key), {
        severity: 'blocker',
        code: 'invalid-graph',
        path: 'relation',
        message: `Calendar ${input.name} contains a duplicate relation`,
      })
    }
    seen.add(key)
    if (!input.left.has(edge.a) || !input.right.has(edge.b)) {
      input.issues.add(identity(input.name, key), {
        severity: 'blocker',
        code: 'invalid-graph',
        path: 'relation',
        message: `Calendar ${input.name} references a missing endpoint`,
      })
    }
  }
}

const exactText = (
  value: string | null,
  maximum: number,
  row: SourceIdentity,
  path: string,
  issues: Issues,
): string | null => {
  if (value === null) return null
  if (value.length === 0 || value.trim() !== value || value.length > maximum) {
    issues.add(row, {
      severity: 'blocker',
      code: 'invalid-target-value',
      path,
      message: `${path} does not fit the Calendar target without loss`,
    })
  }
  return value
}

const requiredText = (
  value: string,
  maximum: number,
  row: SourceIdentity,
  path: string,
  issues: Issues,
): string => exactText(value, maximum, row, path, issues) ?? ''

const validateRelationGraph = (
  records: CalendarSourceRecords,
  indexes: {
    readonly events: ReadonlyMap<string, unknown>
    readonly types: ReadonlyMap<string, unknown>
    readonly tags: ReadonlyMap<string, unknown>
    readonly typeTranslations: ReadonlyMap<string, unknown>
    readonly tagTranslations: ReadonlyMap<string, unknown>
    readonly files: ReadonlyMap<string, unknown>
    readonly addresses: ReadonlyMap<string, unknown>
    readonly galleries: ReadonlyMap<string, unknown>
    readonly galleryItems: ReadonlyMap<string, unknown>
    readonly galleryItemTranslations: ReadonlyMap<string, unknown>
    readonly attachments: ReadonlyMap<string, unknown>
  },
  issues: Issues,
): void => {
  for (const relation of [
    ['_EventType', records.eventTypeEdges, indexes.events, indexes.types],
    ['_EventTag', records.eventTagEdges, indexes.events, indexes.tags],
    ['_EventToFile', records.eventPhotoEdges, indexes.events, indexes.files],
    [
      '_EventGallery',
      records.eventGalleryEdges,
      indexes.events,
      indexes.galleries,
    ],
    [
      '_EventLocation',
      records.eventLocationEdges,
      indexes.events,
      indexes.addresses,
    ],
    [
      '_EventAttachments',
      records.eventAttachmentEdges,
      indexes.events,
      indexes.attachments,
    ],
    [
      '_AttachmentFile',
      records.attachmentFileEdges,
      indexes.attachments,
      indexes.files,
    ],
    [
      '_GalleryItem',
      records.galleryItemEdges,
      indexes.galleries,
      indexes.galleryItems,
    ],
    [
      '_FileToGalleryItem',
      records.galleryItemFileEdges,
      indexes.files,
      indexes.galleryItems,
    ],
    [
      '_GalleryItemTranslation',
      records.galleryItemTranslationEdges,
      indexes.galleryItems,
      indexes.galleryItemTranslations,
    ],
    [
      '_TagTranslations',
      records.tagTranslationEdges,
      indexes.tags,
      indexes.tagTranslations,
    ],
    [
      '_TypeTranslations',
      records.typeTranslationEdges,
      indexes.types,
      indexes.typeTranslations,
    ],
  ] as const) {
    validateEdges({
      name: relation[0],
      edges: relation[1],
      left: relation[2],
      right: relation[3],
      issues,
    })
  }
}

const targetObjectExtensions: Readonly<Record<string, string>> = {
  'application/msword': 'doc',
  'application/pdf': 'pdf',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.oasis.opendocument.spreadsheet': 'ods',
  'application/vnd.oasis.opendocument.text': 'odt',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    'docx',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'text/csv': 'csv',
  'text/plain': 'txt',
  'video/mp4': 'mp4',
}

const targetExtension = (
  mediaType: string,
  row: SourceIdentity,
  issues: Issues,
): string => {
  const extension = targetObjectExtensions[mediaType]
  if (!extension) {
    issues.add(row, {
      severity: 'blocker',
      code: 'invalid-object-evidence',
      path: 'mediaType',
      message:
        'Calendar source media type has no supported deterministic target representation',
    })
    return 'bin'
  }
  return extension
}

const objectRolePolicy = (
  role: 'cover' | 'gallery' | 'attachment' | 'inline',
): {
  readonly storageArea: CalendarSourceObject['storageArea']
  readonly image: boolean
} => {
  switch (role) {
    case 'cover':
      return { storageArea: 'calendar', image: true }
    case 'gallery':
      return { storageArea: 'galleries', image: true }
    case 'attachment':
      return { storageArea: 'attachments', image: false }
    case 'inline':
      return { storageArea: 'inline', image: true }
  }
}

const validateObjectEvidence = (input: {
  readonly source: CalendarSourceObject
  readonly declaredMediaType: string
  readonly originalName: string
  readonly legacySize: number | null
  readonly createdAt: string
  readonly readyAt: string
  readonly role: 'cover' | 'gallery' | 'attachment' | 'inline'
  readonly row: SourceIdentity
  readonly issues: Issues
}): void => {
  const policy = objectRolePolicy(input.role)
  if (
    input.source.storageArea !== policy.storageArea ||
    input.source.mediaType !== input.declaredMediaType ||
    input.originalName.trim().length === 0 ||
    input.originalName.length > 1_024 ||
    targetObjectExtensions[input.source.mediaType] === undefined ||
    (input.legacySize !== null && input.legacySize !== input.source.byteSize) ||
    new Date(input.readyAt).valueOf() < new Date(input.createdAt).valueOf() ||
    (policy.image &&
      (!input.source.imageVerified ||
        !input.source.mediaType.startsWith('image/') ||
        input.source.width === null ||
        input.source.height === null))
  ) {
    input.issues.add(input.row, {
      severity: 'blocker',
      code: 'invalid-object-evidence',
      path: 'sourceObject',
      message:
        'Calendar object path, MIME, size, or decoded-image evidence disagrees with its source role',
    })
  }
}

const mappingEvidence = (
  entityType: string,
  legacyId: string,
  disposition: string,
): CalendarPlanRecord =>
  record(targetIdentity(`CalendarEvidence:${entityType}`, legacyId), {
    kind: 'calendar-mapping-evidence',
    sourceEntityType: entityType,
    sourceLegacyId: legacyId,
    disposition,
  })

const mappingMap = (
  mappings: readonly { readonly legacyId: string; readonly targetId: string }[],
): ReadonlyMap<string, string> =>
  new Map(mappings.map(({ legacyId, targetId }) => [legacyId, targetId]))

const addReference = (
  references: Map<string, CalendarReferenceRequirement>,
  reference: CalendarReferenceRequirement,
): void => {
  references.set(`${reference.kind}:${reference.legacyId}`, reference)
}

const timestampEvidence = (input: {
  readonly source: VerifiedCalendarSourceExport
  readonly decisions: CalendarTransformDecisions
  readonly issues: Issues
  readonly used: Set<string>
}): void => {
  const approvals = new Map(
    input.decisions.ambiguousTimestampApprovals.map((value) => [
      value.path,
      value,
    ]),
  )
  const inspect = (
    value: CalendarMysqlDateTime,
    path: string,
    row: SourceIdentity,
  ): void => {
    if (
      !calendarMysqlTimestampIsAmbiguous(
        value,
        input.source.source.manifest.sourceTimezone,
      )
    ) {
      return
    }
    const approval = approvals.get(path)
    if (approval?.raw === value.raw && approval.instant === value.instant) {
      input.used.add(`timestamp:${path}`)
      return
    }
    input.issues.add(row, {
      severity: 'blocker',
      code: 'ambiguous-timestamp',
      path,
      message:
        'Calendar local timestamp is DST-ambiguous without an exact reviewed instant approval',
    })
  }
  const groups = [
    ['Event', input.source.source.records.events],
    ['Type', input.source.source.records.types],
    ['TypeTranslation', input.source.source.records.typeTranslations],
    ['Tag', input.source.source.records.tags],
    ['TagTranslation', input.source.source.records.tagTranslations],
    ['File', input.source.source.records.files],
    ['GeocodingAddress', input.source.source.records.addresses],
    ['Gallery', input.source.source.records.galleries],
    ['GalleryItem', input.source.source.records.galleryItems],
    [
      'GalleryItemTranslation',
      input.source.source.records.galleryItemTranslations,
    ],
    ['Attachment', input.source.source.records.attachments],
  ] as const
  for (const [entityType, rows] of groups) {
    for (const row of rows) {
      inspect(
        row.createdAt,
        `${entityType}/${row.id}/createdAt`,
        identity(entityType, row.id),
      )
      inspect(
        row.updatedAt,
        `${entityType}/${row.id}/updatedAt`,
        identity(entityType, row.id),
      )
    }
  }
  for (const event of input.source.source.records.events) {
    inspect(
      event.startDate,
      `Event/${event.id}/startDate`,
      identity('Event', event.id),
    )
    inspect(
      event.endDate,
      `Event/${event.id}/endDate`,
      identity('Event', event.id),
    )
  }
}

type TranslationKind = 'type' | 'tag' | 'gallery-item'

const selectTranslation = <
  Translation extends { id: string; lang: string },
>(input: {
  readonly kind: TranslationKind
  readonly ownerId: string
  readonly translations: readonly Translation[]
  readonly decisions: CalendarTransformDecisions
  readonly aliases: ReadonlySet<string>
  readonly used: Set<string>
  readonly issues: Issues
  readonly required: boolean
}): Translation | null => {
  if (input.translations.length === 0 && !input.required) return null
  const sourceRow = identity(
    input.kind === 'gallery-item' ? 'GalleryItem' : input.kind,
    input.ownerId,
  )
  const normalizedLanguages = new Map<string, number>()
  for (const { lang } of input.translations) {
    const normalized = lang.toLowerCase().replaceAll('_', '-')
    normalizedLanguages.set(
      normalized,
      (normalizedLanguages.get(normalized) ?? 0) + 1,
    )
  }
  for (const [language, count] of normalizedLanguages) {
    if (count < 2) continue
    input.issues.add(sourceRow, {
      severity: 'blocker',
      code: 'invalid-graph',
      path: 'translations',
      message: `Calendar row has ${count} translations for normalized language ${language}`,
    })
  }
  const candidates = input.translations.filter(({ lang }) =>
    input.aliases.has(lang.toLowerCase().replaceAll('_', '-')),
  )
  const decision = input.decisions.translationSelections.find(
    ({ kind, ownerId }) => kind === input.kind && ownerId === input.ownerId,
  )
  if (decision) {
    const selected = input.translations.find(
      ({ id }) => id === decision.translationId,
    )
    if (!selected || !candidates.some(({ id }) => id === selected.id)) {
      input.issues.add(sourceRow, {
        severity: 'blocker',
        code: 'decision-conflict',
        path: 'translations',
        message:
          'Reviewed Calendar translation selection is absent or not Ukrainian',
      })
      return selected ?? null
    }
    input.used.add(`translation:${input.kind}:${input.ownerId}`)
    return selected
  }
  if (candidates.length !== 1) {
    input.issues.add(sourceRow, {
      severity: 'blocker',
      code: 'invalid-graph',
      path: 'translations',
      message:
        candidates.length === 0
          ? 'Calendar row has no reviewed Ukrainian translation'
          : 'Calendar row has ambiguous Ukrainian translations',
    })
    return candidates[0] ?? null
  }
  return candidates[0] ?? null
}

const addressValue = (input: {
  readonly address: CalendarSourceRecords['addresses'][number]
  readonly decisions: CalendarTransformDecisions
  readonly used: Set<string>
  readonly issues: Issues
}): CalendarAddressValue => {
  const row = identity('GeocodingAddress', input.address.id)
  const label = input.decisions.addressLabels.find(
    ({ addressId }) => addressId === input.address.id,
  )
  if (!label) {
    input.issues.add(row, {
      severity: 'blocker',
      code: 'invalid-address',
      path: 'displayLabel',
      message:
        'Legacy Calendar address has no source display label and requires a reviewed target label',
    })
  } else {
    input.used.add(`address:${input.address.id}`)
  }
  const value: CalendarAddressValue = {
    displayLabel: label?.displayLabel ?? 'Невизначена адреса',
    country: exactText(
      input.address.country,
      200,
      row,
      'country',
      input.issues,
    ),
    countryCode: exactText(
      input.address.countryCode,
      2,
      row,
      'countryCode',
      input.issues,
    ),
    region: exactText(input.address.state, 300, row, 'state', input.issues),
    district: exactText(
      input.address.district,
      300,
      row,
      'district',
      input.issues,
    ),
    locality: exactText(input.address.city, 300, row, 'city', input.issues),
    street: exactText(input.address.street, 300, row, 'street', input.issues),
    building: exactText(
      input.address.building,
      80,
      row,
      'building',
      input.issues,
    ),
    apartment: exactText(
      input.address.apartment,
      80,
      row,
      'apartment',
      input.issues,
    ),
    postcode: exactText(
      input.address.postcode,
      20,
      row,
      'postcode',
      input.issues,
    ),
    latitude: input.address.lat,
    longitude: input.address.lon,
  }
  if (!calendarAddressSchema.safeParse(value).success) {
    input.issues.add(row, {
      severity: 'blocker',
      code: 'invalid-address',
      path: 'address',
      message:
        'Calendar coordinates or normalized address fields do not fit the target value object',
    })
  }
  return value
}

const registrationUrl = (input: {
  readonly event: CalendarSourceRecords['events'][number]
  readonly decisions: CalendarTransformDecisions
  readonly used: Set<string>
  readonly issues: Issues
}): string | null => {
  if (input.event.signupForm === null) return null
  const direct = calendarExternalUrlSchema.safeParse(input.event.signupForm)
  const resolution = input.decisions.registrationUrlReplacements.find(
    ({ eventId }) => eventId === input.event.id,
  )
  if (direct.success && direct.data === input.event.signupForm && !resolution) {
    return direct.data
  }
  if (resolution?.sourceValue !== input.event.signupForm) {
    input.issues.add(identity('Event', input.event.id), {
      severity: 'blocker',
      code: resolution ? 'decision-conflict' : 'invalid-target-value',
      path: 'signupForm',
      message: resolution
        ? 'Reviewed Calendar registration URL does not match source bytes'
        : 'Calendar registration URL requires a reviewed replacement',
    })
    return null
  }
  input.used.add(`registration:${input.event.id}`)
  const target =
    resolution.targetValue === null
      ? null
      : calendarExternalUrlSchema.safeParse(resolution.targetValue)
  if (
    target !== null &&
    (!target.success || target.data !== resolution.targetValue)
  ) {
    input.issues.add(identity('Event', input.event.id), {
      severity: 'blocker',
      code: 'decision-conflict',
      path: 'signupForm',
      message: 'Reviewed Calendar registration URL is not target-safe',
    })
  }
  return resolution.targetValue
}

const eventSlug = (input: {
  readonly event: CalendarSourceRecords['events'][number]
  readonly decisions: CalendarTransformDecisions
  readonly used: Set<string>
  readonly issues: Issues
}): string => {
  const valid = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/u.test(input.event.slug)
  const resolution = input.decisions.slugResolutions.find(
    ({ eventId }) => eventId === input.event.id,
  )
  if (valid && input.event.slug.length <= 300 && !resolution) {
    return input.event.slug
  }
  if (
    !resolution ||
    resolution.sourceSlug !== input.event.slug ||
    resolution.redirectFrom !== input.event.slug ||
    !/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/u.test(resolution.targetSlug)
  ) {
    input.issues.add(identity('Event', input.event.id), {
      severity: 'blocker',
      code: resolution ? 'decision-conflict' : 'invalid-target-value',
      path: 'slug',
      message: resolution
        ? 'Reviewed Calendar slug resolution conflicts with source or target syntax'
        : 'Calendar slug cannot be preserved and has no reviewed resolution',
    })
    return input.event.slug.slice(0, 300) || 'invalid-calendar-slug'
  }
  input.used.add(`slug:${input.event.id}`)
  return resolution.targetSlug
}

const cardinality = (
  edges: readonly Edge[],
  row: SourceIdentity,
  path: string,
  required: boolean,
  issues: Issues,
): Edge | null => {
  if (edges.length === 1) return edges[0] ?? null
  if (edges.length === 0 && !required) return null
  issues.add(row, {
    severity: 'blocker',
    code: 'invalid-graph',
    path,
    message: `Calendar ${path} relation cardinality is ${edges.length}`,
  })
  return edges[0] ?? null
}

export const buildCalendarPlan = (input: {
  readonly source: VerifiedCalendarSourceExport
  readonly decisions: CalendarTransformDecisions
  readonly targetIdFor: TargetIdFor
}): CalendarPlan => {
  const source = input.source.source
  const records = source.records
  const issues = new Issues()
  const used = new Set<string>()
  const targetRecords: CalendarPlanRecord[] = []
  const plannedObjects = new Map<string, CalendarPlannedObject>()
  const references = new Map<string, CalendarReferenceRequirement>()

  const events = uniqueIndex(records.events, ({ id }) => id, 'Event', issues)
  const types = uniqueIndex(records.types, ({ id }) => id, 'Type', issues)
  const typeTranslations = uniqueIndex(
    records.typeTranslations,
    ({ id }) => id,
    'TypeTranslation',
    issues,
  )
  const tags = uniqueIndex(records.tags, ({ id }) => id, 'Tag', issues)
  const tagTranslations = uniqueIndex(
    records.tagTranslations,
    ({ id }) => id,
    'TagTranslation',
    issues,
  )
  const files = uniqueIndex(records.files, ({ id }) => id, 'File', issues)
  const addresses = uniqueIndex(
    records.addresses,
    ({ id }) => id,
    'GeocodingAddress',
    issues,
  )
  const galleries = uniqueIndex(
    records.galleries,
    ({ id }) => id,
    'Gallery',
    issues,
  )
  const galleryItems = uniqueIndex(
    records.galleryItems,
    ({ id }) => id,
    'GalleryItem',
    issues,
  )
  const galleryItemTranslations = uniqueIndex(
    records.galleryItemTranslations,
    ({ id }) => id,
    'GalleryItemTranslation',
    issues,
  )
  const attachments = uniqueIndex(
    records.attachments,
    ({ id }) => id,
    'Attachment',
    issues,
  )
  validateRelationGraph(
    records,
    {
      events,
      types,
      tags,
      typeTranslations,
      tagTranslations,
      files,
      addresses,
      galleries,
      galleryItems,
      galleryItemTranslations,
      attachments,
    },
    issues,
  )
  timestampEvidence({
    source: input.source,
    decisions: input.decisions,
    issues,
    used,
  })

  const aliases = new Set(
    input.decisions.localeAliases.map((value) =>
      value.toLowerCase().replaceAll('_', '-'),
    ),
  )
  const typeTranslationEdges = edgeIndex(records.typeTranslationEdges)
  const tagTranslationEdges = edgeIndex(records.tagTranslationEdges)
  const galleryTranslationEdges = edgeIndex(records.galleryItemTranslationEdges)

  const dictionarySlugOwners = new Map<string, string>()
  const addDictionary = (
    kind: 'type' | 'tag',
    value: CalendarSourceRecords['types'][number],
    translationMap: ReadonlyMap<
      string,
      CalendarSourceRecords['typeTranslations'][number]
    >,
    translationEdges: ReadonlyMap<string, readonly Edge[]>,
  ): void => {
    const row = identity(kind === 'type' ? 'Type' : 'Tag', value.id)
    const related = (translationEdges.get(value.id) ?? []).flatMap(({ b }) => {
      const translation = translationMap.get(b)
      return translation ? [translation] : []
    })
    const selected = selectTranslation({
      kind,
      ownerId: value.id,
      translations: related,
      decisions: input.decisions,
      aliases,
      used,
      issues,
      required: true,
    })
    const slug = requiredText(value.slug, 300, row, 'slug', issues)
    if (!/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/u.test(slug)) {
      issues.add(row, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'slug',
        message: 'Calendar dictionary slug does not fit target syntax',
      })
    }
    const prior = dictionarySlugOwners.get(`${kind}:${slug}`)
    if (prior) {
      issues.add(row, {
        severity: 'blocker',
        code: 'duplicate-target-value',
        path: 'slug',
        message: `Calendar dictionary slug conflicts with ${prior}`,
      })
    }
    dictionarySlugOwners.set(`${kind}:${slug}`, value.id)
    const label = requiredText(selected?.label ?? '', 100, row, 'label', issues)
    const color = requiredText(value.color, 7, row, 'color', issues)
    if (!/^#[0-9a-f]{6}$/u.test(color)) {
      issues.add(row, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'color',
        message: 'Calendar dictionary color is not lowercase six-digit hex',
      })
    }
    targetRecords.push(
      record(
        targetIdentity(
          kind === 'type' ? 'CalendarType' : 'CalendarTag',
          value.id,
        ),
        {
          kind: kind === 'type' ? 'calendar-type' : 'calendar-tag',
          slug,
          label,
          color,
          isActive: value.status === 'ACTIVE',
          createdAt: canonicalCalendarInstant(value.createdAt),
          updatedAt: canonicalCalendarInstant(value.updatedAt),
        },
      ),
    )
    for (const translation of related) {
      targetRecords.push(
        mappingEvidence(
          kind === 'type' ? 'TypeTranslation' : 'TagTranslation',
          translation.id,
          translation.id === selected?.id
            ? 'selected-ukrainian-scalar'
            : 'retained-source-evidence-only',
        ),
      )
    }
  }

  for (const value of records.types) {
    addDictionary('type', value, typeTranslations, typeTranslationEdges)
  }
  for (const value of records.tags) {
    addDictionary('tag', value, tagTranslations, tagTranslationEdges)
  }

  const eventTypeEdges = edgeIndex(records.eventTypeEdges)
  const eventTagEdges = edgeIndex(records.eventTagEdges)
  const eventPhotoEdges = edgeIndex(records.eventPhotoEdges)
  const eventGalleryEdges = edgeIndex(records.eventGalleryEdges)
  const eventLocationEdges = edgeIndex(records.eventLocationEdges)
  const eventAttachmentEdges = edgeIndex(records.eventAttachmentEdges)
  const attachmentFileEdges = edgeIndex(records.attachmentFileEdges)
  const galleryItemEdges = edgeIndex(records.galleryItemEdges)
  const fileEdgesByGalleryItem = new Map<string, Edge[]>()
  for (const edge of records.galleryItemFileEdges) {
    const values = fileEdgesByGalleryItem.get(edge.b) ?? []
    values.push(edge)
    fileEdgesByGalleryItem.set(edge.b, values)
  }
  const communityMappings = mappingMap(
    input.decisions.communityStructureMappings,
  )
  const enterpriseMappings = mappingMap(input.decisions.enterpriseMappings)
  const territorialMappings = new Map(
    input.decisions.territorialUnitMappings.map((value) => [
      value.legacyId,
      value,
    ]),
  )
  const newsMappings = mappingMap(input.decisions.newsTagMappings)
  const documentMappings = mappingMap(input.decisions.documentTagMappings)
  const eventSlugOwners = new Map<string, string>()
  const eventSlugsById = new Map<string, string>()
  const referencedFiles = new Map<
    string,
    Set<'cover' | 'gallery' | 'attachment'>
  >()
  const markFile = (
    fileId: string,
    role: 'cover' | 'gallery' | 'attachment',
  ): void => {
    const roles = referencedFiles.get(fileId) ?? new Set()
    roles.add(role)
    referencedFiles.set(fileId, roles)
  }
  const objectIdForFile = (
    fileId: string,
    role: 'cover' | 'gallery' | 'attachment',
  ): string | null => {
    markFile(fileId, role)
    const file = files.get(fileId)
    if (!file) return null
    const row = identity('File', file.id)
    if (!file.sourceObject) {
      issues.add(row, {
        severity: 'blocker',
        code: 'missing-object-evidence',
        path: 'sourceObject',
        message: 'Referenced Calendar File has no captured byte evidence',
      })
      return null
    }
    validateObjectEvidence({
      source: file.sourceObject,
      declaredMediaType: file.mimetype,
      originalName: file.filename,
      legacySize: file.legacySize,
      createdAt: canonicalCalendarInstant(file.createdAt),
      readyAt: canonicalCalendarInstant(file.updatedAt),
      role,
      row,
      issues,
    })
    const objectId = input.targetIdFor(
      targetIdentity('CalendarFileObject', file.id),
    )
    const objectKey = `originals/${source.manifest.municipalityId}/calendar/${objectId}.${targetExtension(file.sourceObject.mediaType, row, issues)}`
    const existing = plannedObjects.get(file.id)
    const planned: CalendarPlannedObject = {
      source: {
        storageArea: file.sourceObject.storageArea,
        objectKey: file.sourceObject.objectKey,
        byteSize: file.sourceObject.byteSize,
        sha256: file.sourceObject.sha256,
        mediaType: file.sourceObject.mediaType,
      },
      target: {
        municipalityId: source.manifest.municipalityId,
        objectId,
        objectKey,
        mediaType: file.sourceObject.mediaType,
      },
    }
    if (
      existing &&
      checksumJson(existing as unknown as JsonValue) !==
        checksumJson(planned as unknown as JsonValue)
    ) {
      issues.add(row, {
        severity: 'blocker',
        code: 'invalid-object-evidence',
        path: 'sourceObject',
        message:
          'One Calendar File is referenced through incompatible namespaces',
      })
    }
    if (!existing) {
      plannedObjects.set(file.id, planned)
      targetRecords.push(
        record(targetIdentity('CalendarFileObject', file.id), {
          kind: 'calendar-stored-object',
          sourceKind: 'file',
          originalName: file.filename,
          mediaType: file.sourceObject.mediaType,
          sizeBytes: file.sourceObject.byteSize,
          sha256: file.sourceObject.sha256,
          objectKey,
          createdAt: canonicalCalendarInstant(file.createdAt),
          readyAt: canonicalCalendarInstant(file.updatedAt),
        }),
      )
    }
    return objectId
  }

  const organizerCounts = { communityStructure: 0, enterprise: 0, none: 0 }
  for (const event of records.events) {
    const row = identity('Event', event.id)
    const typeEdge = cardinality(
      eventTypeEdges.get(event.id) ?? [],
      row,
      'type',
      true,
      issues,
    )
    const typeId = typeEdge
      ? input.targetIdFor(targetIdentity('CalendarType', typeEdge.b))
      : input.targetIdFor(targetIdentity('CalendarMissingType', event.id))
    const slug = eventSlug({ event, decisions: input.decisions, used, issues })
    const slugOwner = eventSlugOwners.get(slug)
    if (slugOwner) {
      issues.add(row, {
        severity: 'blocker',
        code: 'duplicate-target-value',
        path: 'slug',
        message: `Calendar Event slug conflicts with ${slugOwner}`,
      })
    }
    eventSlugOwners.set(slug, event.id)
    eventSlugsById.set(event.id, slug)
    const title = requiredText(event.title, 100, row, 'title', issues)
    const startAt = canonicalCalendarInstant(event.startDate)
    const endAt = canonicalCalendarInstant(event.endDate)
    if (new Date(endAt).valueOf() < new Date(startAt).valueOf()) {
      issues.add(row, {
        severity: 'blocker',
        code: 'invalid-target-value',
        path: 'endDate',
        message: 'Calendar Event ends before it starts',
      })
    }

    let communityStructureUnitId: string | null = null
    let enterpriseId: string | null = null
    if (event.organizer === null) {
      organizerCounts.none += 1
      if (event.organizerType !== null) {
        issues.add(row, {
          severity: 'blocker',
          code: 'invalid-reference',
          path: 'organizerType',
          message: 'Calendar organizer type is set without an organizer ID',
        })
      }
    } else if (
      event.organizer.length === 0 ||
      event.organizer.trim() !== event.organizer
    ) {
      organizerCounts.none += 1
      issues.add(row, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'organizer',
        message: 'Calendar organizer ID is blank or contains outer whitespace',
      })
    } else if (
      event.organizerType === null ||
      event.organizerType === 'CcStructureUnit'
    ) {
      organizerCounts.communityStructure += 1
      communityStructureUnitId = communityMappings.get(event.organizer) ?? null
      if (!communityStructureUnitId) {
        issues.add(row, {
          severity: 'blocker',
          code: 'missing-reference-mapping',
          path: 'organizer',
          message:
            'Calendar Community Structure organizer has no stable mapping',
        })
      } else {
        used.add(`community:${event.organizer}`)
        addReference(references, {
          kind: 'community-structure',
          legacyId: event.organizer,
          targetId: communityStructureUnitId,
        })
      }
    } else if (event.organizerType === 'EnterprisesRegistryEnterprise') {
      organizerCounts.enterprise += 1
      enterpriseId = enterpriseMappings.get(event.organizer) ?? null
      if (!enterpriseId) {
        issues.add(row, {
          severity: 'blocker',
          code: 'missing-reference-mapping',
          path: 'organizer',
          message: 'Calendar Enterprise organizer has no stable mapping',
        })
      } else {
        used.add(`enterprise:${event.organizer}`)
        addReference(references, {
          kind: 'enterprise',
          legacyId: event.organizer,
          targetId: enterpriseId,
        })
      }
    } else {
      organizerCounts.none += 1
      issues.add(row, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'organizerType',
        message: 'Calendar organizer discriminator is unknown',
      })
    }

    let territorialUnitId: string | null = null
    if (
      event.unitId !== null &&
      (event.unitId.length === 0 || event.unitId.trim() !== event.unitId)
    ) {
      issues.add(row, {
        severity: 'blocker',
        code: 'invalid-reference',
        path: 'unitId',
        message:
          'Calendar territorial-unit ID is blank or contains outer whitespace',
      })
    } else if (event.unitId !== null) {
      const mapped = territorialMappings.get(event.unitId)
      territorialUnitId = mapped?.targetId ?? null
      if (!mapped) {
        issues.add(row, {
          severity: 'blocker',
          code: 'missing-reference-mapping',
          path: 'unitId',
          message:
            'Calendar territorial unit has no municipality-owned mapping',
        })
      } else {
        used.add(`territorial:${event.unitId}`)
        addReference(references, {
          kind: 'territorial-unit',
          legacyId: event.unitId,
          targetId: mapped.targetId,
          targetLabel: mapped.targetLabel,
        })
      }
    }

    const mappedFeatureTag = (
      kind: 'news-tag' | 'document-tag',
      legacyId: string | null,
      mappings: ReadonlyMap<string, string>,
    ): string | null => {
      if (legacyId === null) return null
      if (legacyId.length === 0 || legacyId.trim() !== legacyId) {
        issues.add(row, {
          severity: 'blocker',
          code: 'invalid-reference',
          path: kind === 'news-tag' ? 'newsTagId' : 'documentsTagId',
          message: `Calendar ${kind} source ID is blank or contains outer whitespace`,
        })
        return null
      }
      const targetId = mappings.get(legacyId) ?? null
      if (!targetId) {
        issues.add(row, {
          severity: 'blocker',
          code: 'missing-reference-mapping',
          path: kind === 'news-tag' ? 'newsTagId' : 'documentsTagId',
          message: `Calendar ${kind} has no stable owning-feature mapping`,
        })
        return null
      }
      used.add(`${kind}:${legacyId}`)
      addReference(references, { kind, legacyId, targetId })
      return targetId
    }
    const newsTagId = mappedFeatureTag(
      'news-tag',
      event.newsTagId,
      newsMappings,
    )
    const documentTagId = mappedFeatureTag(
      'document-tag',
      event.documentsTagId,
      documentMappings,
    )

    const locationEdge = cardinality(
      eventLocationEdges.get(event.id) ?? [],
      row,
      'location',
      false,
      issues,
    )
    const address = locationEdge ? addresses.get(locationEdge.b) : undefined
    const targetAddress = address
      ? addressValue({ address, decisions: input.decisions, used, issues })
      : null
    if (address) {
      targetRecords.push(
        mappingEvidence(
          'GeocodingAddress',
          address.id,
          'embedded-target-value-city-id-evidence-only',
        ),
      )
    }

    const photoEdge = cardinality(
      eventPhotoEdges.get(event.id) ?? [],
      row,
      'photo',
      false,
      issues,
    )
    const coverObjectId = photoEdge
      ? objectIdForFile(photoEdge.b, 'cover')
      : null
    const inlineAssets = records.inlineAssets.filter(
      ({ eventId }) => eventId === event.id,
    )
    const replacement = input.decisions.richTextReplacements.find(
      ({ eventId }) => eventId === event.id,
    )
    if (replacement) used.add(`rich-text:${event.id}`)
    const body = convertCalendarDescription({
      event,
      inlineAssets: inlineAssets.map((asset) => ({
        ...asset,
        targetObjectId: input.targetIdFor(
          targetIdentity('CalendarInlineAssetObject', asset.id),
        ),
      })),
      replacement,
      addIssue: (issue) => issues.add(row, issue),
    })

    targetRecords.push(
      record(targetIdentity('CalendarEvent', event.id), {
        kind: 'calendar-event',
        state: event.status === 'ACTIVE' ? 'published' : 'draft',
        slug,
        typeId,
        sortOrder: event.sort,
        title,
        startAt,
        endAt,
        communityStructureUnitId,
        enterpriseId,
        territorialUnitId,
        address: targetAddress,
        sourceAddressCityId: address?.cityId ?? null,
        registrationUrl: registrationUrl({
          event,
          decisions: input.decisions,
          used,
          issues,
        }),
        body: body.body as unknown as JsonValue,
        bodyHtml: body.bodyHtml,
        sourceDescriptionSha256: body.sourceDescriptionSha256,
        coverObjectId,
        newsTagId,
        documentTagId,
        createdAt: canonicalCalendarInstant(event.createdAt),
        updatedAt: canonicalCalendarInstant(event.updatedAt),
        archivedAt: null,
      }),
    )

    const tagsForEvent = eventTagEdges.get(event.id) ?? []
    if (tagsForEvent.length > 5) {
      issues.add(row, {
        severity: 'warning',
        code: 'ui-cardinality-warning',
        path: 'tags',
        message:
          'Calendar Event exceeds the old editor cap of five Tags; every edge is preserved',
      })
    }
    for (const edge of tagsForEvent) {
      targetRecords.push(
        record(relationIdentity('CalendarEventTag', edge.a, edge.b), {
          kind: 'calendar-event-tag',
          eventId: input.targetIdFor(targetIdentity('CalendarEvent', edge.a)),
          tagId: input.targetIdFor(targetIdentity('CalendarTag', edge.b)),
        }),
      )
    }

    const galleryEdge = cardinality(
      eventGalleryEdges.get(event.id) ?? [],
      row,
      'gallery',
      false,
      issues,
    )
    if (galleryEdge) {
      targetRecords.push(
        mappingEvidence(
          'Gallery',
          galleryEdge.b,
          'flattened-into-event-gallery-items',
        ),
      )
      const items = (galleryItemEdges.get(galleryEdge.b) ?? [])
        .map((edge) => ({ edge, item: galleryItems.get(edge.b) }))
        .filter(
          (
            value,
          ): value is {
            readonly edge: Edge
            readonly item: CalendarSourceRecords['galleryItems'][number]
          } => value.item !== undefined,
        )
        .sort(
          (left, right) =>
            `${left.edge.a}:${left.edge.b}`.localeCompare(
              `${right.edge.a}:${right.edge.b}`,
            ) ||
            canonicalCalendarInstant(left.item.createdAt).localeCompare(
              canonicalCalendarInstant(right.item.createdAt),
            ) ||
            left.item.id.localeCompare(right.item.id),
        )
      items.forEach(({ item }, sortOrder) => {
        const itemRow = identity('GalleryItem', item.id)
        const imageEdge = cardinality(
          fileEdgesByGalleryItem.get(item.id) ?? [],
          itemRow,
          'image',
          true,
          issues,
        )
        const objectId = imageEdge
          ? objectIdForFile(imageEdge.a, 'gallery')
          : null
        const translated = (galleryTranslationEdges.get(item.id) ?? []).flatMap(
          ({ b }) => {
            const translation = galleryItemTranslations.get(b)
            return translation ? [translation] : []
          },
        )
        const selected = selectTranslation({
          kind: 'gallery-item',
          ownerId: item.id,
          translations: translated,
          decisions: input.decisions,
          aliases,
          used,
          issues,
          required: false,
        })
        for (const translation of translated) {
          targetRecords.push(
            mappingEvidence(
              'GalleryItemTranslation',
              translation.id,
              translation.id === selected?.id
                ? 'selected-ukrainian-caption'
                : 'retained-source-evidence-only',
            ),
          )
        }
        if (!objectId) return
        targetRecords.push(
          record(targetIdentity('CalendarGalleryItem', item.id), {
            kind: 'calendar-gallery-item',
            eventId: input.targetIdFor(
              targetIdentity('CalendarEvent', event.id),
            ),
            objectId,
            caption: selected
              ? exactText(selected.title, 300, itemRow, 'caption', issues)
              : null,
            sortOrder,
            createdAt: canonicalCalendarInstant(item.createdAt),
            updatedAt: canonicalCalendarInstant(item.updatedAt),
          }),
        )
      })
    }

    const attachmentsForEvent = (eventAttachmentEdges.get(event.id) ?? [])
      .map((edge) => ({ edge, attachment: attachments.get(edge.b) }))
      .filter(
        (
          value,
        ): value is {
          readonly edge: Edge
          readonly attachment: CalendarSourceRecords['attachments'][number]
        } => value.attachment !== undefined,
      )
      .sort(
        (left, right) =>
          `${left.edge.a}:${left.edge.b}`.localeCompare(
            `${right.edge.a}:${right.edge.b}`,
          ) ||
          canonicalCalendarInstant(left.attachment.createdAt).localeCompare(
            canonicalCalendarInstant(right.attachment.createdAt),
          ) ||
          left.attachment.id.localeCompare(right.attachment.id),
      )
    attachmentsForEvent.forEach(({ attachment }, sortOrder) => {
      const attachmentRow = identity('Attachment', attachment.id)
      const fileEdge = cardinality(
        attachmentFileEdges.get(attachment.id) ?? [],
        attachmentRow,
        'file',
        true,
        issues,
      )
      const objectId = fileEdge
        ? objectIdForFile(fileEdge.b, 'attachment')
        : null
      if (!objectId) return
      targetRecords.push(
        record(targetIdentity('CalendarAttachment', attachment.id), {
          kind: 'calendar-attachment',
          eventId: input.targetIdFor(targetIdentity('CalendarEvent', event.id)),
          objectId,
          title: exactText(
            attachment.title,
            300,
            attachmentRow,
            'title',
            issues,
          ),
          sortOrder,
          createdAt: canonicalCalendarInstant(attachment.createdAt),
          updatedAt: canonicalCalendarInstant(attachment.updatedAt),
        }),
      )
    })

    for (const asset of inlineAssets) {
      const assetRow = identity('InlineAsset', asset.id)
      validateObjectEvidence({
        source: asset.sourceObject,
        declaredMediaType: asset.sourceObject.mediaType,
        originalName: asset.filename,
        legacySize: asset.sourceObject.byteSize,
        createdAt: canonicalCalendarInstant(event.createdAt),
        readyAt: canonicalCalendarInstant(event.updatedAt),
        role: 'inline',
        row: assetRow,
        issues,
      })
      const objectId = input.targetIdFor(
        targetIdentity('CalendarInlineAssetObject', asset.id),
      )
      const objectKey = `originals/${source.manifest.municipalityId}/calendar/${objectId}.${targetExtension(asset.sourceObject.mediaType, assetRow, issues)}`
      plannedObjects.set(`inline:${asset.id}`, {
        source: {
          storageArea: asset.sourceObject.storageArea,
          objectKey: asset.sourceObject.objectKey,
          byteSize: asset.sourceObject.byteSize,
          sha256: asset.sourceObject.sha256,
          mediaType: asset.sourceObject.mediaType,
        },
        target: {
          municipalityId: source.manifest.municipalityId,
          objectId,
          objectKey,
          mediaType: asset.sourceObject.mediaType,
        },
      })
      targetRecords.push(
        record(targetIdentity('CalendarInlineAssetObject', asset.id), {
          kind: 'calendar-stored-object',
          sourceKind: 'inline-asset',
          originalName: asset.filename,
          mediaType: asset.sourceObject.mediaType,
          sizeBytes: asset.sourceObject.byteSize,
          sha256: asset.sourceObject.sha256,
          objectKey,
          createdAt: canonicalCalendarInstant(event.createdAt),
          readyAt: canonicalCalendarInstant(event.updatedAt),
        }),
        record(relationIdentity('CalendarInlineImage', event.id, asset.id), {
          kind: 'calendar-inline-image',
          eventId: input.targetIdFor(targetIdentity('CalendarEvent', event.id)),
          objectId,
        }),
      )
    }
  }

  const representedAddresses = new Set(
    records.eventLocationEdges.map(({ b }) => b),
  )
  const representedGalleries = new Set(
    records.eventGalleryEdges.map(({ b }) => b),
  )
  const representedGalleryItems = new Set(
    records.galleryItemEdges.map(({ b }) => b),
  )
  const representedAttachments = new Set(
    records.eventAttachmentEdges.map(({ b }) => b),
  )
  const representedTypeTranslations = new Set(
    records.typeTranslationEdges.map(({ b }) => b),
  )
  const representedTagTranslations = new Set(
    records.tagTranslationEdges.map(({ b }) => b),
  )
  const representedGalleryItemTranslations = new Set(
    records.galleryItemTranslationEdges.map(({ b }) => b),
  )
  for (const [entityType, rows, represented] of [
    ['GeocodingAddress', records.addresses, representedAddresses],
    ['Gallery', records.galleries, representedGalleries],
    ['GalleryItem', records.galleryItems, representedGalleryItems],
    ['Attachment', records.attachments, representedAttachments],
  ] as const) {
    for (const value of rows) {
      if (represented.has(value.id)) continue
      issues.add(identity(entityType, value.id), {
        severity: 'blocker',
        code: 'target-model-gap',
        path: 'relation',
        message: `Orphan Calendar ${entityType} row has no lossless target representation`,
      })
    }
  }
  for (const [entityType, rows, represented] of [
    ['TypeTranslation', records.typeTranslations, representedTypeTranslations],
    ['TagTranslation', records.tagTranslations, representedTagTranslations],
    [
      'GalleryItemTranslation',
      records.galleryItemTranslations,
      representedGalleryItemTranslations,
    ],
  ] as const) {
    for (const value of rows) {
      if (represented.has(value.id)) continue
      targetRecords.push(
        mappingEvidence(
          entityType,
          value.id,
          'orphan-source-row-retained-as-checksummed-evidence-only',
        ),
      )
      issues.add(identity(entityType, value.id), {
        severity: 'warning',
        code: 'invalid-graph',
        path: 'relation',
        message: `Orphan Calendar ${entityType} has no owning source relation and is retained as evidence only`,
      })
    }
  }
  for (const asset of records.inlineAssets) {
    if (events.has(asset.eventId)) continue
    issues.add(identity('InlineAsset', asset.id), {
      severity: 'blocker',
      code: 'invalid-graph',
      path: 'eventId',
      message: 'Calendar inline-image evidence references a missing Event',
    })
  }
  for (const file of records.files) {
    if (referencedFiles.has(file.id)) continue
    targetRecords.push(
      mappingEvidence('File', file.id, 'unreferenced-source-evidence-only'),
    )
    issues.add(identity('File', file.id), {
      severity: 'warning',
      code: 'invalid-object-evidence',
      path: 'relation',
      message:
        'Unreferenced Calendar File is retained as mapping evidence only',
    })
  }

  for (const decision of input.decisions.translationSelections) {
    if (!used.has(`translation:${decision.kind}:${decision.ownerId}`)) {
      issues.add(identity('Decision', `${decision.kind}:${decision.ownerId}`), {
        severity: 'blocker',
        code: 'unused-decision',
        path: 'translationSelections',
        message: 'Calendar translation decision was not consumed',
      })
    }
  }
  for (const [prefix, mappings] of [
    ['community', input.decisions.communityStructureMappings],
    ['enterprise', input.decisions.enterpriseMappings],
    ['territorial', input.decisions.territorialUnitMappings],
    ['news-tag', input.decisions.newsTagMappings],
    ['document-tag', input.decisions.documentTagMappings],
  ] as const) {
    for (const mapping of mappings) {
      if (used.has(`${prefix}:${mapping.legacyId}`)) continue
      issues.add(identity('Decision', `${prefix}:${mapping.legacyId}`), {
        severity: 'blocker',
        code: 'unused-decision',
        path: `${prefix}Mappings`,
        message: 'Calendar reference mapping was not consumed',
      })
    }
  }
  for (const label of input.decisions.addressLabels) {
    if (used.has(`address:${label.addressId}`)) continue
    issues.add(identity('Decision', label.addressId), {
      severity: 'blocker',
      code: 'unused-decision',
      path: 'addressLabels',
      message: 'Calendar address-label decision was not consumed',
    })
  }
  for (const replacement of input.decisions.richTextReplacements) {
    if (used.has(`rich-text:${replacement.eventId}`)) continue
    issues.add(identity('Decision', replacement.eventId), {
      severity: 'blocker',
      code: 'unused-decision',
      path: 'richTextReplacements',
      message: 'Calendar rich-text decision was not consumed',
    })
  }
  for (const approval of input.decisions.ambiguousTimestampApprovals) {
    if (used.has(`timestamp:${approval.path}`)) continue
    issues.add(identity('Decision', approval.path), {
      severity: 'blocker',
      code: 'unused-decision',
      path: 'ambiguousTimestampApprovals',
      message: 'Calendar ambiguous-timestamp approval was not consumed',
    })
  }
  for (const resolution of input.decisions.registrationUrlReplacements) {
    if (used.has(`registration:${resolution.eventId}`)) continue
    issues.add(identity('Decision', resolution.eventId), {
      severity: 'blocker',
      code: 'unused-decision',
      path: 'registrationUrlReplacements',
      message: 'Calendar registration URL decision was not consumed',
    })
  }
  for (const resolution of input.decisions.slugResolutions) {
    if (used.has(`slug:${resolution.eventId}`)) continue
    issues.add(identity('Decision', resolution.eventId), {
      severity: 'blocker',
      code: 'unused-decision',
      path: 'slugResolutions',
      message: 'Calendar slug decision was not consumed',
    })
  }

  const uniqueTargetRecords: CalendarPlanRecord[] = []
  const recordValuesByIdentity = new Map<string, string>()
  for (const planned of targetRecords) {
    const key = JSON.stringify([
      planned.identity.entityType,
      planned.identity.legacyId,
    ])
    const valueChecksum = checksumJson(planned.value as unknown as JsonValue)
    const previous = recordValuesByIdentity.get(key)
    if (previous === undefined) {
      recordValuesByIdentity.set(key, valueChecksum)
      uniqueTargetRecords.push(planned)
      continue
    }
    if (previous !== valueChecksum) {
      issues.add(
        identity(planned.identity.entityType, planned.identity.legacyId),
        {
          severity: 'blocker',
          code: 'duplicate-target-value',
          path: 'plannedRecord',
          message:
            'One Calendar source identity resolves to conflicting target values',
        },
      )
    }
  }
  targetRecords.splice(0, targetRecords.length, ...uniqueTargetRecords)

  const phase = (value: CalendarMigrationValue): number => {
    switch (value.kind) {
      case 'calendar-mapping-evidence':
        return 0
      case 'calendar-type':
      case 'calendar-tag':
        return 1
      case 'calendar-stored-object':
        return 2
      case 'calendar-event':
        return 3
      case 'calendar-event-tag':
      case 'calendar-gallery-item':
      case 'calendar-attachment':
      case 'calendar-inline-image':
        return 4
    }
  }
  targetRecords.sort(
    (left, right) =>
      phase(left.value) - phase(right.value) ||
      left.identity.entityType.localeCompare(right.identity.entityType) ||
      left.identity.legacyId.localeCompare(right.identity.legacyId),
  )
  const objects = [...plannedObjects.values()].sort((left, right) =>
    left.target.objectId.localeCompare(right.target.objectId),
  )
  const sortedReferences = [...references.values()].sort((left, right) =>
    `${left.kind}:${left.legacyId}`.localeCompare(
      `${right.kind}:${right.legacyId}`,
    ),
  )
  const sortedIssues = [...issues.values].sort((left, right) =>
    `${left.severity}:${left.entityType}:${left.legacyId}:${left.path}:${left.code}`.localeCompare(
      `${right.severity}:${right.entityType}:${right.legacyId}:${right.path}:${right.code}`,
    ),
  )
  const kinds: CalendarMigrationValue['kind'][] = [
    'calendar-mapping-evidence',
    'calendar-type',
    'calendar-tag',
    'calendar-stored-object',
    'calendar-event',
    'calendar-event-tag',
    'calendar-gallery-item',
    'calendar-attachment',
    'calendar-inline-image',
  ]
  const counts = Object.fromEntries(
    kinds.map((kind) => [
      kind,
      targetRecords.filter(({ value }) => value.kind === kind).length,
    ]),
  ) as Readonly<Record<CalendarMigrationValue['kind'], number>>
  const publicRoutes =
    source.manifest.featureAssignment === 'active'
      ? records.events
          .filter(({ status }) => status === 'ACTIVE')
          .map(({ id }) => `/calendar/${eventSlugsById.get(id) ?? ''}`)
          .sort()
      : []
  const legacyRedirects = input.decisions.slugResolutions.flatMap(
    (resolution) => {
      const event = records.events.find(({ id }) => id === resolution.eventId)
      if (!event) return []
      return [
        {
          id: input.targetIdFor(
            targetIdentity(
              'PlatformLegacyRedirect',
              `Event:${resolution.eventId}:${resolution.redirectFrom}`,
            ),
          ),
          municipalityId: source.manifest.municipalityId,
          featureKey: 'calendar' as const,
          fromPath: `/calendar/${encodeURIComponent(resolution.redirectFrom)}`,
          toPath: `/calendar/${resolution.targetSlug}`,
          createdAt: canonicalCalendarInstant(event.createdAt),
          updatedAt: canonicalCalendarInstant(event.updatedAt),
        },
      ]
    },
  )
  return {
    featureEnabled: source.manifest.featureAssignment === 'active',
    sourceAdapter: selectCalendarSourceAdapter(source.manifest.sourceVersion),
    coreAssignment: source.manifest.coreAssignment,
    records: targetRecords,
    objects,
    references: sortedReferences,
    issues: sortedIssues,
    counts,
    sourceCounts: source.manifest.sourceCounts,
    statusCounts: {
      sourceActive: records.events.filter(({ status }) => status === 'ACTIVE')
        .length,
      sourceInactive: records.events.filter(
        ({ status }) => status === 'INACTIVE',
      ).length,
      targetPublished: counts['calendar-event']
        ? targetRecords.filter(
            ({ value }) =>
              value.kind === 'calendar-event' && value.state === 'published',
          ).length
        : 0,
      targetDraft: targetRecords.filter(
        ({ value }) =>
          value.kind === 'calendar-event' && value.state === 'draft',
      ).length,
      targetArchived: 0,
    },
    mediaCounts: {
      cover: records.eventPhotoEdges.length,
      gallery: records.galleryItemFileEdges.length,
      attachment: records.attachmentFileEdges.length,
      inline: records.inlineAssets.length,
      distinctObjects: objects.length,
    },
    organizerCounts,
    publicRoutes,
    legacyRedirects,
    sourceInventoryChecksum: checksumJson({
      sourceCounts: source.manifest.sourceCounts,
      tableChecksums: source.manifest.tableChecksums,
      recordsChecksum: source.manifest.recordsChecksum,
      objectsChecksum: source.manifest.objectsChecksum,
      physicalDatabaseFingerprint: source.manifest.physicalDatabaseFingerprint,
    }),
  }
}
