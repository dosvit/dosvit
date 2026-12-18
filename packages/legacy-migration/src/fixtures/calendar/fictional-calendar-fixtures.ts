import { createHash } from 'node:crypto'
import {
  type CalendarTransformDecisions,
  parseCalendarTransformDecisions,
} from '../../calendar/calendar-decisions'
import {
  type CalendarManifestInput,
  createCalendarManifest,
} from '../../calendar/calendar-migration'
import type {
  CalendarObjectTransfer,
  CalendarSourceObjectReader,
} from '../../calendar/calendar-object-transfer'
import {
  calendarServingBusinessTables,
  calendarServingRelationOrientation,
  calendarServingSchemaFingerprint,
  calendarServingSchemaInventory,
  calendarServingTableEnvelopes,
} from '../../calendar/calendar-schema-inventory'
import {
  calendarSourceTableRows,
  checksumCalendarPhysicalTables,
  checksumCalendarSourceObjects,
  createCalendarSourceCounts,
  parseCalendarSourceExport,
  type VerifiedCalendarSourceExport,
} from '../../calendar/calendar-source'
import type {
  CalendarPhysicalTable,
  CalendarSourceExport,
  CalendarSourceObject,
} from '../../calendar/calendar-source-schema'
import {
  calendarServingCommit,
  calendarServingDatamodelBlobs,
  calendarServingDatamodelTree,
  calendarServingManifestBlob,
  calendarServingRootTree,
  calendarServingVersion,
} from '../../calendar/calendar-version'
import { checksumJson } from '../../canonical-json'
import type { JsonValue } from '../../migration-model'

const defaultMunicipalityId = '00000000-0000-4000-8000-000000000001'
const defaultMunicipalityKey = 'test-hromada'
const capturedAt = '2026-01-15T12:00:00.000Z'

const createdAt = {
  raw: '2025-01-10 11:00:00',
  instant: '2025-01-10T09:00:00.000Z',
} as const
const updatedAt = {
  raw: '2025-01-20 13:30:00',
  instant: '2025-01-20T11:30:00.000Z',
} as const
const publicStartAt = {
  raw: '2025-02-10 10:00:00',
  instant: '2025-02-10T08:00:00.000Z',
} as const
const publicEndAt = {
  raw: '2025-02-10 12:30:00',
  instant: '2025-02-10T10:30:00.000Z',
} as const
const draftStartAt = {
  raw: '2025-02-20 15:00:00',
  instant: '2025-02-20T13:00:00.000Z',
} as const
const draftEndAt = {
  raw: '2025-02-20 16:00:00',
  instant: '2025-02-20T14:00:00.000Z',
} as const

export const fictionalCalendarPngBytes = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  ),
)

export const fictionalCalendarPdfBytes = new TextEncoder().encode(
  '%PDF-1.4\n% Fictional Calendar fixture attachment\n%%EOF',
)

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const objectKeys = {
  attachment: 'fictional/calendar/attachments/program.pdf',
  cover: 'fictional/calendar/covers/community-day.png',
  gallery: 'fictional/calendar/galleries/community-hall.png',
  inline: 'fictional/calendar/inline/meeting-place.png',
} as const

const sourceObject = (input: {
  readonly storageArea: CalendarSourceObject['storageArea']
  readonly objectKey: string
  readonly bytes: Uint8Array
  readonly mediaType: string
  readonly image: boolean
}): CalendarSourceObject => ({
  storageArea: input.storageArea,
  objectKey: input.objectKey,
  byteSize: input.bytes.byteLength,
  sha256: sha256(input.bytes),
  mediaType: input.mediaType,
  contentVerified: true,
  imageVerified: input.image,
  width: input.image ? 1 : null,
  height: input.image ? 1 : null,
})

const timestampFields = {
  createdAt,
  updatedAt,
} as const

const createRecords = (): CalendarSourceExport['records'] => ({
  events: [
    {
      id: 'event-active',
      status: 'ACTIVE',
      slug: 'den-vyhadanoi-hromady',
      sort: 10,
      title: 'День повністю вигаданої громади',
      startDate: publicStartAt,
      endDate: publicEndAt,
      organizerType: 'CcStructureUnit',
      organizer: 'legacy-community-unit-calendar',
      signupForm: 'https://calendar.example.test/community-day',
      description:
        '<h2>Програма</h2><p>Зустріч біля вигаданого центру.</p><p><img src="/legacy/calendar/meeting-place.png" alt="Вигадане місце зустрічі"></p>',
      unitId: 'legacy-territorial-unit-calendar',
      newsTagId: 'legacy-news-tag-calendar',
      documentsTagId: 'legacy-documents-tag-calendar',
      ...timestampFields,
    },
    {
      id: 'event-inactive',
      status: 'INACTIVE',
      slug: 'proiekt-vyhadanoho-yarmarku',
      sort: null,
      title: 'Проєкт повністю вигаданого ярмарку',
      startDate: draftStartAt,
      endDate: draftEndAt,
      organizerType: 'EnterprisesRegistryEnterprise',
      organizer: 'legacy-enterprise-calendar',
      signupForm: null,
      description: '<p>Це неопублікована синтетична подія.</p>',
      unitId: null,
      newsTagId: null,
      documentsTagId: null,
      ...timestampFields,
    },
  ],
  types: [
    {
      id: 'type-active',
      status: 'ACTIVE',
      color: '#2563eb',
      slug: 'hromadska-podiia',
      ...timestampFields,
    },
    {
      id: 'type-inactive',
      status: 'INACTIVE',
      color: '#64748b',
      slug: 'testovyi-arkhiv',
      ...timestampFields,
    },
  ],
  typeTranslations: [
    {
      id: 'type-active-uk',
      lang: 'uk',
      label: 'Подія вигаданої громади',
      ...timestampFields,
    },
    {
      id: 'type-inactive-uk',
      lang: 'uk-UA',
      label: 'Тестовий архів подій',
      ...timestampFields,
    },
  ],
  tags: [
    {
      id: 'tag-active',
      status: 'ACTIVE',
      color: '#16a34a',
      slug: 'vyhadana-hromada',
      ...timestampFields,
    },
    {
      id: 'tag-inactive',
      status: 'INACTIVE',
      color: '#f97316',
      slug: 'testovyi-yarmarok',
      ...timestampFields,
    },
  ],
  tagTranslations: [
    {
      id: 'tag-active-uk',
      lang: 'uk',
      label: 'Вигадана громада',
      ...timestampFields,
    },
    {
      id: 'tag-inactive-uk',
      lang: 'uk-UA',
      label: 'Тестовий ярмарок',
      ...timestampFields,
    },
  ],
  files: [
    {
      id: 'file-attachment',
      path: '/legacy/calendar/program.pdf',
      filename: 'program.pdf',
      mimetype: 'application/pdf',
      encoding: '7bit',
      legacySize: fictionalCalendarPdfBytes.byteLength,
      sourceObject: sourceObject({
        storageArea: 'attachments',
        objectKey: objectKeys.attachment,
        bytes: fictionalCalendarPdfBytes,
        mediaType: 'application/pdf',
        image: false,
      }),
      ...timestampFields,
    },
    {
      id: 'file-cover',
      path: '/legacy/calendar/community-day.png',
      filename: 'community-day.png',
      mimetype: 'image/png',
      encoding: '7bit',
      legacySize: fictionalCalendarPngBytes.byteLength,
      sourceObject: sourceObject({
        storageArea: 'calendar',
        objectKey: objectKeys.cover,
        bytes: fictionalCalendarPngBytes,
        mediaType: 'image/png',
        image: true,
      }),
      ...timestampFields,
    },
    {
      id: 'file-gallery',
      path: '/legacy/calendar/community-hall.png',
      filename: 'community-hall.png',
      mimetype: 'image/png',
      encoding: '7bit',
      legacySize: fictionalCalendarPngBytes.byteLength,
      sourceObject: sourceObject({
        storageArea: 'galleries',
        objectKey: objectKeys.gallery,
        bytes: fictionalCalendarPngBytes,
        mediaType: 'image/png',
        image: true,
      }),
      ...timestampFields,
    },
  ],
  addresses: [
    {
      id: 'address-active',
      lat: 49.001,
      lon: 31.001,
      postcode: '00000',
      country: 'Україна',
      countryCode: 'UA',
      city: 'Неіснуюче місто',
      cityId: 'legacy-city-calendar-evidence',
      state: 'Неіснуюча тестова область',
      district: 'Вигаданий район',
      street: 'вулиця Макетна',
      building: '7',
      apartment: null,
      ...timestampFields,
    },
  ],
  galleries: [{ id: 'gallery-active', ...timestampFields }],
  galleryItems: [{ id: 'gallery-item-active', ...timestampFields }],
  galleryItemTranslations: [
    {
      id: 'gallery-item-active-uk',
      lang: 'uk',
      title: 'Вигадана зала тестової громади',
      ...timestampFields,
    },
  ],
  attachments: [
    {
      id: 'attachment-active',
      title: 'Повністю вигадана програма події',
      ...timestampFields,
    },
  ],
  eventTypeEdges: [
    { a: 'event-active', b: 'type-active' },
    { a: 'event-inactive', b: 'type-inactive' },
  ],
  eventTagEdges: [
    { a: 'event-active', b: 'tag-active' },
    { a: 'event-active', b: 'tag-inactive' },
    { a: 'event-inactive', b: 'tag-inactive' },
  ],
  eventPhotoEdges: [{ a: 'event-active', b: 'file-cover' }],
  eventGalleryEdges: [{ a: 'event-active', b: 'gallery-active' }],
  eventLocationEdges: [{ a: 'event-active', b: 'address-active' }],
  eventAttachmentEdges: [{ a: 'event-active', b: 'attachment-active' }],
  attachmentFileEdges: [{ a: 'attachment-active', b: 'file-attachment' }],
  galleryItemEdges: [{ a: 'gallery-active', b: 'gallery-item-active' }],
  galleryItemFileEdges: [{ a: 'file-gallery', b: 'gallery-item-active' }],
  galleryItemTranslationEdges: [
    { a: 'gallery-item-active', b: 'gallery-item-active-uk' },
  ],
  tagTranslationEdges: [
    { a: 'tag-active', b: 'tag-active-uk' },
    { a: 'tag-inactive', b: 'tag-inactive-uk' },
  ],
  typeTranslationEdges: [
    { a: 'type-active', b: 'type-active-uk' },
    { a: 'type-inactive', b: 'type-inactive-uk' },
  ],
  inlineAssets: [
    {
      id: 'inline-active',
      eventId: 'event-active',
      bodyImageIndex: 0,
      sourceUrl: '/legacy/calendar/meeting-place.png',
      filename: 'meeting-place.png',
      altText: 'Вигадане місце зустрічі',
      sourceObject: sourceObject({
        storageArea: 'inline',
        objectKey: objectKeys.inline,
        bytes: fictionalCalendarPngBytes,
        mediaType: 'image/png',
        image: true,
      }),
    },
  ],
})

const textualColumn = (name: string): boolean =>
  ![
    'createdAt',
    'endDate',
    'lat',
    'lon',
    'size',
    'sort',
    'startDate',
    'updatedAt',
  ].includes(name)

const databaseType = (name: string): string => {
  if (
    name === 'createdAt' ||
    name === 'updatedAt' ||
    name === 'startDate' ||
    name === 'endDate'
  ) {
    return 'datetime(6)'
  }
  if (name === 'lat' || name === 'lon') return 'double'
  if (name === 'sort' || name === 'size') return 'int'
  if (name === 'description') return 'longtext'
  return 'varchar(191)'
}

const indexColumns = (names: readonly string[]) =>
  names.map((name, index) => ({
    name,
    position: index + 1,
    prefixLength: null,
    descending: false,
  }))

const compareNames = (
  left: { readonly name: string },
  right: { readonly name: string },
): number => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0)

const createPhysicalTables = (): CalendarPhysicalTable[] =>
  Object.entries(calendarServingTableEnvelopes)
    .map(([name, envelope]): CalendarPhysicalTable => {
      const nullable = new Set<string>(envelope.nullable)
      const indexes: CalendarPhysicalTable['indexes'][number][] =
        envelope.unique.map((columns) => ({
          name:
            columns.length === 1 && columns[0] === 'id'
              ? 'PRIMARY'
              : `${name}_${columns.join('_')}_key`,
          kind:
            columns.length === 1 && columns[0] === 'id' ? 'primary' : 'unique',
          columns: indexColumns(columns),
        }))
      const foreignKeys: CalendarPhysicalTable['foreignKeys'][number][] =
        Object.entries(calendarServingRelationOrientation)
          .filter(([source]) => source.startsWith(`${name}.`))
          .map(([source, target]) => {
            const sourceColumn = source.slice(name.length + 1)
            const separator = target.lastIndexOf('.')
            return {
              name: `${name}_${sourceColumn}_fkey`,
              columns: [sourceColumn],
              referencedTable: target.slice(0, separator),
              referencedColumns: [target.slice(separator + 1)],
              updateRule: 'CASCADE',
              deleteRule: 'CASCADE',
            }
          })
      return {
        name,
        engine: 'InnoDB',
        collation: 'utf8mb4_unicode_ci',
        columns: envelope.columns.map((columnName, index) => ({
          name: columnName,
          ordinalPosition: index + 1,
          databaseType: databaseType(columnName),
          nullable: nullable.has(columnName),
          defaultExpression: null,
          extra: null,
          collation: textualColumn(columnName) ? 'utf8mb4_unicode_ci' : null,
        })),
        indexes: indexes.sort(compareNames),
        foreignKeys: foreignKeys.sort(compareNames),
      }
    })
    .sort(compareNames)

const createSource = (
  municipalityId: string,
  featureAssignment: 'active' | 'inactive',
): VerifiedCalendarSourceExport => {
  const records = createRecords()
  const physicalTables = createPhysicalTables()
  const tableChecksums = Object.fromEntries(
    Object.entries(calendarSourceTableRows(records)).map(([table, rows]) => [
      table,
      checksumJson(rows as unknown as JsonValue),
    ]),
  )
  const source: CalendarSourceExport = {
    manifest: {
      format: 'dosvit-calendar-export/v1',
      snapshotKind: 'full',
      municipalityId,
      featureAssignment,
      coreAssignment: {
        assignmentId: 801,
        applicationVersionId: 1157,
        slug: 'calendar',
        status: featureAssignment,
        favorite: true,
        migrateFromAssignmentId: null,
        createdAt: '2024-12-01T08:00:00.000Z',
        updatedAt: capturedAt,
      },
      fallbackAssignments: [
        {
          assignmentId: 800,
          applicationVersionId: 1156,
          version: '0.0.1-beta.18',
          status: 'fallback',
        },
      ],
      sourceDatabase: 'calendar_test_hromada_beta20',
      sourceVersion: calendarServingVersion,
      sourceCommit: calendarServingCommit,
      sourceRootTree: calendarServingRootTree,
      datamodelTreeFingerprint: calendarServingDatamodelTree,
      datamodelBlobFingerprints: calendarServingDatamodelBlobs,
      manifestBlobFingerprint: calendarServingManifestBlob,
      schemaFingerprint: calendarServingSchemaFingerprint,
      physicalDatabaseFingerprint:
        checksumCalendarPhysicalTables(physicalTables),
      sourceTimezone: 'Europe/Kyiv',
      mysqlSessionTimeZone: '+02:00',
      timestampPolicy: 'raw-and-source-timezone-instant',
      capturedAt,
      businessTableNames: [...calendarServingBusinessTables],
      metadataTableNames: ['_Migration'],
      unexpectedBusinessTables: [],
      abandonedPrefixedTables: [],
      beta9UnitIdResidueColumns: [],
      beta21AuditEvidenceDetected: false,
      relationAnomalies: [],
      inlineImageScan: {
        bodyImageSourceCount: 1,
        matchedAssetCount: 1,
        unresolvedSourceUrls: [],
      },
      sourceCounts: createCalendarSourceCounts(records),
      tableChecksums,
      recordsChecksum: checksumJson(records as unknown as JsonValue),
      objectsChecksum: checksumCalendarSourceObjects(records),
    },
    schemaInventory: calendarServingSchemaInventory,
    physicalTables,
    records,
  }
  return parseCalendarSourceExport(source)
}

export const fictionalCalendarReferenceTargetIds = {
  communityStructure: '61000000-0000-4000-8000-000000000001',
  enterprise: '62000000-0000-4000-8000-000000000001',
  territorialUnit: '63000000-0000-4000-8000-000000000001',
  newsTag: '64000000-0000-4000-8000-000000000001',
  documentTag: '65000000-0000-4000-8000-000000000001',
} as const

const createDecisions = (
  source: VerifiedCalendarSourceExport,
): CalendarTransformDecisions =>
  parseCalendarTransformDecisions({
    format: 'dosvit-calendar-decisions/v1',
    municipalityId: source.source.manifest.municipalityId,
    sourceDatabase: source.source.manifest.sourceDatabase,
    sourceVersion: calendarServingVersion,
    sourceExportChecksum: source.rawChecksum,
    physicalDatabaseFingerprint:
      source.source.manifest.physicalDatabaseFingerprint,
    sourceTimezone: source.source.manifest.sourceTimezone,
    mysqlSessionTimeZone: source.source.manifest.mysqlSessionTimeZone,
    review: {
      reviewId: 'fictional-calendar-beta20-review-v1',
      changeTicket: 'fictional-calendar-migration',
      reviewedBy: 'fixture-reviewer',
      reviewedAt: capturedAt,
    },
    policies: {
      translation: 'single-reviewed-uk-source-row-other-locales-evidence-only',
      mysqlDateTime: 'raw-source-timezone-and-utc-instant',
      visibility: 'active-published-inactive-draft',
      organizer: 'null-discriminator-community-structure-known-pair-only',
      addressCityId: 'source-evidence-only',
      galleryOrder: 'relation-key-then-child-created-at-then-child-id',
      attachmentOrder: 'relation-key-then-child-created-at-then-child-id',
      media: 'verified-bytes-before-ready-metadata',
      richText: 'allowlisted-html-to-tiptap',
      slug: 'preserve-valid-exact-invalid-requires-redirect-target',
    },
    localeAliases: ['uk', 'uk-ua'],
    translationSelections: [],
    communityStructureMappings: [
      {
        legacyId: 'legacy-community-unit-calendar',
        targetId: fictionalCalendarReferenceTargetIds.communityStructure,
      },
    ],
    enterpriseMappings: [
      {
        legacyId: 'legacy-enterprise-calendar',
        targetId: fictionalCalendarReferenceTargetIds.enterprise,
      },
    ],
    territorialUnitMappings: [
      {
        legacyId: 'legacy-territorial-unit-calendar',
        targetId: fictionalCalendarReferenceTargetIds.territorialUnit,
        targetLabel: 'Неіснуючий територіальний підрозділ',
      },
    ],
    newsTagMappings: [
      {
        legacyId: 'legacy-news-tag-calendar',
        targetId: fictionalCalendarReferenceTargetIds.newsTag,
      },
    ],
    documentTagMappings: [
      {
        legacyId: 'legacy-documents-tag-calendar',
        targetId: fictionalCalendarReferenceTargetIds.documentTag,
      },
    ],
    addressLabels: [
      {
        addressId: 'address-active',
        displayLabel: 'вул. Макетна, 7, Неіснуюче місто',
      },
    ],
    richTextReplacements: [],
    ambiguousTimestampApprovals: [],
    registrationUrlReplacements: [],
    slugResolutions: [],
  })

export type FictionalCalendarFixture = {
  readonly source: VerifiedCalendarSourceExport
  readonly decisions: CalendarTransformDecisions
  readonly manifest: ReturnType<typeof createCalendarManifest>
  readonly objects: ReadonlyMap<string, Uint8Array>
  readonly referenceTargetIds: typeof fictionalCalendarReferenceTargetIds
}

export const createFictionalCalendarFixture = (input?: {
  readonly municipalityId?: string | undefined
  readonly municipalityKey?: string | undefined
  readonly featureAssignment?: 'active' | 'inactive' | undefined
}): FictionalCalendarFixture => {
  const municipalityId = input?.municipalityId ?? defaultMunicipalityId
  const source = createSource(
    municipalityId,
    input?.featureAssignment ?? 'active',
  )
  const manifestInput: CalendarManifestInput = {
    municipalityId,
    municipalityKey: input?.municipalityKey ?? defaultMunicipalityKey,
    sourceDatabase: source.source.manifest.sourceDatabase,
    sourceVersion: calendarServingVersion,
    exportChecksum: source.rawChecksum,
    batchSize: 2,
  }
  return {
    source,
    decisions: createDecisions(source),
    manifest: createCalendarManifest(manifestInput),
    objects: new Map<string, Uint8Array>([
      [objectKeys.attachment, Uint8Array.from(fictionalCalendarPdfBytes)],
      [objectKeys.cover, Uint8Array.from(fictionalCalendarPngBytes)],
      [objectKeys.gallery, Uint8Array.from(fictionalCalendarPngBytes)],
      [objectKeys.inline, Uint8Array.from(fictionalCalendarPngBytes)],
    ]),
    referenceTargetIds: fictionalCalendarReferenceTargetIds,
  }
}

export const createFictionalCalendarObjectReader = (
  fixture: FictionalCalendarFixture,
): CalendarSourceObjectReader => ({
  read: async ({ objectKey }) => {
    const bytes = fixture.objects.get(objectKey)
    return bytes ? Uint8Array.from(bytes) : null
  },
})

export const createFictionalCalendarObjectTransfer = (
  fixture: FictionalCalendarFixture,
): {
  readonly transfer: CalendarObjectTransfer
  readonly targetBytes: Map<string, Uint8Array>
} => {
  const targetBytes = new Map<string, Uint8Array>()
  return {
    targetBytes,
    transfer: {
      reader: createFictionalCalendarObjectReader(fixture),
      copier: {
        inspect: async ({ objectKey }) => {
          const bytes = targetBytes.get(objectKey)
          return bytes
            ? { byteSize: bytes.byteLength, sha256: sha256(bytes) }
            : null
        },
        copy: async ({ objectKey }, bytes) => {
          targetBytes.set(objectKey, Uint8Array.from(bytes))
        },
        remove: async ({ objectKey }) => {
          targetBytes.delete(objectKey)
        },
        inventory: async (namespacePrefix) =>
          [...targetBytes.entries()]
            .filter(([objectKey]) => objectKey.startsWith(namespacePrefix))
            .map(([objectKey, bytes]) => ({
              objectKey,
              byteSize: bytes.byteLength,
              sha256: sha256(bytes),
            })),
      },
    },
  }
}
