import { createHash } from 'node:crypto'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import type { CommunityStructureTransformDecisions } from './community-structure-decisions'
import type {
  CommunityStructureObjectTransfer,
  CommunityStructureSourceObjectReader,
} from './community-structure-object-transfer'
import {
  communityStructureDatamodelBlobFingerprints,
  communityStructureLogicalTableNamesByFamily,
  communityStructurePhysicalTableNamesByVariant,
  communityStructureSchemaFingerprintByFamily,
  communityStructureSchemaInventoryByFamily,
} from './community-structure-schema-inventory'
import {
  type CommunityStructurePhysicalTable,
  type CommunityStructureSourceExport,
  type CommunityStructureSourceRecords,
  canonicalCommunityStructurePhysicalDatabaseFingerprint,
  canonicalCommunityStructurePhysicalTableFingerprints,
  checksumCommunityStructureSourceObjects,
  checksumCommunityStructureSourceRecords,
  checksumCommunityStructureSourceTables,
  expectedCommunityStructureSourceCounts,
  parseCommunityStructureSourceExportJson,
  type VerifiedCommunityStructureSourceExport,
} from './community-structure-source'
import {
  type SupportedCommunityStructureSourceVersion,
  selectCommunityStructureSourceAdapter,
} from './community-structure-version'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const targetConvocationId = '31000000-0000-4000-8000-000000000001'
const targetDocumentIds = [
  '32000000-0000-4000-8000-000000000001',
  '32000000-0000-4000-8000-000000000002',
] as const
const richObjectBytes = new Map<string, Uint8Array>([
  [
    'legacy/cc-structure/photos/head.png',
    Uint8Array.from(
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        'base64',
      ),
    ),
  ],
  ...[
    'files/first.pdf',
    'files/second.pdf',
    'reports/modern.pdf',
    'reports/old-first.pdf',
    'reports/old-second.pdf',
  ].map(
    (path) =>
      [
        `legacy/cc-structure/${path}`,
        new TextEncoder().encode(`%PDF-1.4\n% Fictional ${path}\n%%EOF`),
      ] as const,
  ),
  [
    'legacy/cc-structure/files/unreferenced.txt',
    new TextEncoder().encode('Fictional unreferenced legacy object evidence'),
  ],
])
const createdAt = {
  raw: '2025-01-15 12:00:00.123456',
  instant: '2025-01-15T10:00:00.123456Z',
} as const
const updatedAt = {
  raw: '2025-01-16 12:00:00.654321',
  instant: '2025-01-16T10:00:00.654321Z',
} as const
const timestamps = { createdAt, updatedAt } as const

const sortEntities = <
  Row extends { readonly id?: string; readonly entityId?: string },
>(
  rows: readonly Row[],
): Row[] =>
  [...rows].sort((left, right) =>
    (left.id ?? left.entityId ?? '').localeCompare(
      right.id ?? right.entityId ?? '',
    ),
  )
const sortEdges = <Row extends { readonly a: string; readonly b: string }>(
  rows: readonly Row[],
): Row[] =>
  [...rows].sort(
    (left, right) =>
      left.a.localeCompare(right.a) || left.b.localeCompare(right.b),
  )
const sortScalars = <
  Row extends {
    readonly nodeId: string
    readonly position: number
    readonly value: string
  },
>(
  rows: readonly Row[],
): Row[] =>
  [...rows].sort(
    (left, right) =>
      left.nodeId.localeCompare(right.nodeId) ||
      left.position - right.position ||
      left.value.localeCompare(right.value),
  )

const recordsFor = (
  version: SupportedCommunityStructureSourceVersion,
  richGraph: boolean,
): CommunityStructureSourceRecords => {
  const adapter = selectCommunityStructureSourceAdapter(version)
  const hasDictionaries = adapter.schemaFamily !== 'serving-beta15'
  const hasDocumentsConvocation =
    adapter.schemaFamily === 'serving-beta20' ||
    adapter.schemaFamily === 'serving-beta21'
  const isBeta20 = adapter.schemaFamily === 'serving-beta20'
  const base: CommunityStructureSourceRecords = {
    units: sortEntities([
      {
        id: 'unit-department',
        order: 20,
        slug: 'vykonavchyi-komitet',
        type: 'DEPARTMENT',
        status: 'ACTIVE',
        isManager: null,
        isDeputat: null,
        isDeputyCorps: null,
        resigned: null,
        displayIfResigned: null,
        displayInTree: true,
        birthDate: null,
        edrpou: '00000000',
        cityId: null,
        ...timestamps,
      },
      {
        id: 'unit-deputy',
        order: 30,
        slug: 'sofiia-arkhivna',
        type: 'PERSON',
        status: 'ACTIVE',
        isManager: null,
        isDeputat: true,
        isDeputyCorps: true,
        resigned: true,
        displayIfResigned: true,
        displayInTree: true,
        birthDate: null,
        edrpou: null,
        cityId: null,
        ...timestamps,
      },
      {
        id: 'unit-head',
        order: 10,
        slug: 'olena-prykladenko',
        type: 'PERSON',
        status: 'ACTIVE',
        isManager: true,
        isDeputat: null,
        isDeputyCorps: null,
        resigned: false,
        displayIfResigned: false,
        displayInTree: true,
        birthDate: {
          raw: '1980-02-03 00:00:00',
          instant: '1980-02-02T21:00:00.000Z',
        },
        edrpou: null,
        cityId: null,
        ...timestamps,
      },
    ]),
    unitTranslations: sortEntities([
      {
        id: 'translation-department-uk',
        lang: 'uk',
        name: null,
        surname: null,
        patronymic: null,
        education: null,
        position: null,
        title: 'Вигаданий виконавчий комітет',
        staffLabel: 'Посадові особи',
        description: 'Тестовий структурний підрозділ.',
        activity: null,
        ...timestamps,
      },
      {
        id: 'translation-deputy-uk',
        lang: 'uk',
        name: 'Софія',
        surname: 'Архівна',
        patronymic: null,
        education: null,
        position: 'Депутатка вигаданого округу',
        title: null,
        staffLabel: null,
        description: null,
        activity: null,
        ...timestamps,
      },
      {
        id: 'translation-head-uk',
        lang: 'uk',
        name: 'Олена',
        surname: 'Прикладенко',
        patronymic: 'Тестівна',
        education: 'Вигадана освіта.',
        position: 'Голова вигаданої громади',
        title: null,
        staffLabel: null,
        description: null,
        activity: null,
        ...timestamps,
      },
    ]),
    schedules: [
      {
        id: 'schedule-department',
        dayOfWeek: null,
        workingDays: 'Пн–Пт',
        ...timestamps,
      },
    ],
    activities: [{ id: 'activity-head', ...timestamps }],
    activityTranslations: [
      {
        id: 'activity-head-uk',
        lang: 'uk',
        name: 'Тестова діяльність',
        description: 'Керує вигаданими процесами.',
        ...timestamps,
      },
    ],
    authorities: [{ id: 'authority-head', order: 1, ...timestamps }],
    authorityTranslations: [
      {
        id: 'authority-head-uk',
        lang: 'uk',
        name: 'Повноваження:',
        description: 'представляє тестову громаду.',
        ...timestamps,
      },
    ],
    geocodingAddresses: [
      {
        id: 'address-department',
        lat: '49.123456',
        lon: '24.654321',
        postcode: '00000',
        country: 'Україна',
        countryCode: 'ua',
        city: 'Вигадане',
        state: 'Тестова область',
        district: null,
        street: 'вул. Прикладна',
        building: '1',
        apartment: null,
        ...timestamps,
      },
    ],
    districts: [{ id: 'district-seven', number: 7, ...timestamps }],
    districtAddresses: [{ id: 'district-address-seven', ...timestamps }],
    districtAddressTranslations: [
      {
        id: 'district-address-seven-uk',
        lang: 'uk',
        address: 'вул. Макетна, 7',
        ...timestamps,
      },
    ],
    parties: hasDictionaries
      ? [
          {
            id: 'party-fictional',
            title: 'Вигадана тестова партія',
            ...timestamps,
          },
        ]
      : [],
    commissions: hasDictionaries
      ? [
          {
            id: 'commission-fictional',
            title: 'Комісія з тестових даних',
            ...timestamps,
          },
        ]
      : [],
    documentsConvocations: hasDocumentsConvocation
      ? [
          {
            entityId: 'documents-convocation-local',
            id: targetConvocationId,
            ...timestamps,
          },
        ]
      : [],
    documentsDocuments: [],
    files: [],
    unitAttachments: [],
    attachments: [],
    reports: [],
    reportItems: [],
    reportItemTranslations: [],
    scalarLists: {
      unitPhones: sortScalars([
        { nodeId: 'unit-department', position: 0, value: '+380 00 000 20 01' },
      ]),
      unitEmails: sortScalars([
        {
          nodeId: 'unit-department',
          position: 0,
          value: 'office@example.test',
        },
      ]),
      unitConvocations: sortScalars([
        { nodeId: 'unit-deputy', position: 0, value: 'I тестове скликання' },
      ]),
      scheduleWorkingTime: sortScalars([
        { nodeId: 'schedule-department', position: 0, value: '09:00–17:00' },
      ]),
    },
    relations: {
      unitActivities: sortEdges([{ a: 'activity-head', b: 'unit-head' }]),
      activityTranslations: sortEdges([
        { a: 'activity-head', b: 'activity-head-uk' },
      ]),
      unitReportAttachments: [],
      attachmentFiles: [],
      unitAuthorities: sortEdges([{ a: 'authority-head', b: 'unit-head' }]),
      authorityTranslations: sortEdges([
        { a: 'authority-head', b: 'authority-head-uk' },
      ]),
      unitDistrict: sortEdges([{ a: 'district-seven', b: 'unit-deputy' }]),
      unitDistricts: sortEdges([{ a: 'district-seven', b: 'unit-deputy' }]),
      districtAddresses: sortEdges([
        { a: 'district-seven', b: 'district-address-seven' },
      ]),
      districtAddressTranslations: sortEdges([
        { a: 'district-address-seven', b: 'district-address-seven-uk' },
      ]),
      unitPhotos: [],
      unitAttachmentFiles: [],
      unitAddresses: sortEdges([
        { a: 'address-department', b: 'unit-department' },
      ]),
      unitSchedules: sortEdges([
        { a: 'schedule-department', b: 'unit-department' },
      ]),
      unitManagers: sortEdges([{ a: 'unit-deputy', b: 'unit-department' }]),
      departmentManagers: sortEdges([{ a: 'unit-department', b: 'unit-head' }]),
      unitDocuments: [],
      unitTranslations: sortEdges([
        { a: 'unit-department', b: 'translation-department-uk' },
        { a: 'unit-deputy', b: 'translation-deputy-uk' },
        { a: 'unit-head', b: 'translation-head-uk' },
      ]),
      unitAttachments: [],
      reportsItems: [],
      unitReports: [],
      reportItemFiles: [],
      reportItemTranslations: [],
      unitParties: hasDictionaries
        ? sortEdges([{ a: 'party-fictional', b: 'unit-deputy' }])
        : [],
      unitCommissions: hasDictionaries
        ? sortEdges([{ a: 'commission-fictional', b: 'unit-deputy' }])
        : [],
      unitDocumentsConvocations:
        hasDocumentsConvocation && !isBeta20
          ? sortEdges([{ a: 'documents-convocation-local', b: 'unit-deputy' }])
          : [],
      unitsDocumentsConvocations:
        hasDocumentsConvocation && isBeta20
          ? sortEdges([{ a: 'documents-convocation-local', b: 'unit-deputy' }])
          : [],
    },
  }
  if (!richGraph) return base

  const mediaTimestamps = (second: number) => ({
    createdAt: {
      raw: `2025-01-15 12:00:${String(second).padStart(2, '0')}.000000`,
      instant: `2025-01-15T10:00:${String(second).padStart(2, '0')}.000000Z`,
    },
    updatedAt: {
      raw: `2025-01-16 12:00:${String(second).padStart(2, '0')}.000000`,
      instant: `2025-01-16T10:00:${String(second).padStart(2, '0')}.000000Z`,
    },
  })
  const file = (input: {
    readonly id: string
    readonly path: string
    readonly filename: string
    readonly mediaType: string
    readonly roles: readonly ('file' | 'photo' | 'report' | 'report-item')[]
    readonly second: number
  }): CommunityStructureSourceRecords['files'][number] => {
    const bytes = richObjectBytes.get(input.path)
    if (!bytes)
      throw new Error(`Missing fictional object bytes for ${input.path}`)
    return {
      id: input.id,
      path: input.path,
      filename: input.filename,
      mimetype: input.mediaType,
      encoding: '7bit',
      size: bytes.byteLength,
      sourceObject: {
        storageArea: 'cc-structure',
        objectKey: input.path,
        sourcePath: input.path,
        roles: [...input.roles].sort(),
        byteSize: bytes.byteLength,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        mediaType: input.mediaType,
        contentVerified: true,
      },
      ...mediaTimestamps(input.second),
    }
  }
  return {
    ...base,
    documentsDocuments: sortEntities([
      {
        entityId: 'documents-document-first-local',
        id: 'legacy-document-first',
        ...mediaTimestamps(1),
      },
      {
        entityId: 'documents-document-second-local',
        id: 'legacy-document-second',
        ...mediaTimestamps(2),
      },
    ]),
    files: sortEntities([
      file({
        id: 'file-photo',
        path: 'legacy/cc-structure/photos/head.png',
        filename: 'head.png',
        mediaType: 'image/png',
        roles: ['photo'],
        second: 1,
      }),
      file({
        id: 'file-unit-first',
        path: 'legacy/cc-structure/files/first.pdf',
        filename: 'first.pdf',
        mediaType: 'application/pdf',
        roles: ['file'],
        second: 4,
      }),
      file({
        id: 'file-unit-second',
        path: 'legacy/cc-structure/files/second.pdf',
        filename: 'second.pdf',
        mediaType: 'application/pdf',
        roles: ['file'],
        second: 3,
      }),
      file({
        id: 'file-report-modern',
        path: 'legacy/cc-structure/reports/modern.pdf',
        filename: 'modern.pdf',
        mediaType: 'application/pdf',
        roles: ['report'],
        second: 5,
      }),
      file({
        id: 'file-report-old-first',
        path: 'legacy/cc-structure/reports/old-first.pdf',
        filename: 'old-first.pdf',
        mediaType: 'application/pdf',
        roles: ['report-item'],
        second: 6,
      }),
      file({
        id: 'file-report-old-second',
        path: 'legacy/cc-structure/reports/old-second.pdf',
        filename: 'old-second.pdf',
        mediaType: 'application/pdf',
        roles: ['report-item'],
        second: 7,
      }),
      file({
        id: 'file-unreferenced',
        path: 'legacy/cc-structure/files/unreferenced.txt',
        filename: 'unreferenced.txt',
        mediaType: 'text/plain',
        roles: [],
        second: 8,
      }),
    ]),
    unitAttachments: sortEntities([
      { id: 'unit-attachment-first', ...mediaTimestamps(4) },
      { id: 'unit-attachment-second', ...mediaTimestamps(3) },
    ]),
    attachments: sortEntities([
      {
        id: 'attachment-modern',
        title: 'Сучасний звіт',
        ...mediaTimestamps(5),
      },
    ]),
    reports: sortEntities([{ id: 'report-old', ...mediaTimestamps(6) }]),
    reportItems: sortEntities([
      { id: 'report-item-first', ...mediaTimestamps(6) },
      { id: 'report-item-second', ...mediaTimestamps(7) },
    ]),
    reportItemTranslations: sortEntities([
      {
        id: 'report-item-first-uk',
        lang: 'uk',
        title: 'Архівний звіт 1',
        ...mediaTimestamps(6),
      },
      {
        id: 'report-item-second-uk',
        lang: 'uk',
        title: 'Архівний звіт 2',
        ...mediaTimestamps(7),
      },
    ]),
    relations: {
      ...base.relations,
      unitReportAttachments: sortEdges([
        { a: 'attachment-modern', b: 'unit-department' },
      ]),
      attachmentFiles: sortEdges([
        { a: 'attachment-modern', b: 'file-report-modern' },
      ]),
      unitPhotos: sortEdges([{ a: 'file-photo', b: 'unit-head' }]),
      unitAttachmentFiles: sortEdges([
        { a: 'file-unit-first', b: 'unit-attachment-first' },
        { a: 'file-unit-second', b: 'unit-attachment-second' },
      ]),
      unitDocuments: sortEdges([
        { a: 'documents-document-first-local', b: 'unit-department' },
        { a: 'documents-document-second-local', b: 'unit-department' },
      ]),
      unitAttachments: sortEdges([
        { a: 'unit-department', b: 'unit-attachment-first' },
        { a: 'unit-department', b: 'unit-attachment-second' },
      ]),
      reportsItems: sortEdges([
        { a: 'report-old', b: 'report-item-first' },
        { a: 'report-old', b: 'report-item-second' },
      ]),
      unitReports: sortEdges([{ a: 'report-old', b: 'unit-department' }]),
      reportItemFiles: sortEdges([
        { a: 'file-report-old-first', b: 'report-item-first' },
        { a: 'file-report-old-second', b: 'report-item-second' },
      ]),
      reportItemTranslations: sortEdges([
        { a: 'report-item-first', b: 'report-item-first-uk' },
        { a: 'report-item-second', b: 'report-item-second-uk' },
      ]),
    },
  }
}

const schemaVariantFor = (
  version: SupportedCommunityStructureSourceVersion,
) => {
  const family = selectCommunityStructureSourceAdapter(version).schemaFamily
  if (family === 'serving-beta15') return 'beta15-base' as const
  if (family === 'serving-beta17') return 'beta17-dictionaries' as const
  if (family === 'serving-beta20')
    return 'beta20-dual-convocation-relations' as const
  return 'beta21-clean' as const
}

const physicalTablesFor = (
  version: SupportedCommunityStructureSourceVersion,
): Readonly<Record<string, CommunityStructurePhysicalTable>> => {
  const adapter = selectCommunityStructureSourceAdapter(version)
  const variant = schemaVariantFor(version)
  const inventory = communityStructureSchemaInventoryByFamily[
    adapter.schemaFamily
  ] as unknown as {
    readonly tables: Readonly<Record<string, readonly string[]>>
    readonly nullableColumns: Readonly<Record<string, readonly string[]>>
    readonly relationOrientation: Readonly<Record<string, string>>
  }
  const tableNames = communityStructurePhysicalTableNamesByVariant[variant]
  return Object.fromEntries(
    tableNames.map((tableName) => {
      const columns = inventory.tables[tableName] ?? ['A', 'B']
      const identityColumns = tableName.startsWith('_')
        ? ['A', 'B']
        : tableName.includes('_')
          ? ['nodeId', 'position']
          : tableName === 'DocumentsDocument' ||
              tableName === 'DocumentsConvocation'
            ? ['entityId']
            : ['id']
      const indexes: CommunityStructurePhysicalTable['indexes'][number][] = [
        {
          name: 'PRIMARY',
          kind: 'primary',
          columns: identityColumns.map((name, index) => ({
            name,
            position: index + 1,
            prefixLength: null,
            descending: false,
          })),
        },
      ]
      if (
        tableName === 'DocumentsDocument' ||
        tableName === 'DocumentsConvocation'
      ) {
        indexes.push({
          name: 'external_id_unique',
          kind: 'unique',
          columns: [
            {
              name: 'id',
              position: 1,
              prefixLength: null,
              descending: false,
            },
          ],
        })
      }
      const foreignKeys = Object.entries(inventory.relationOrientation)
        .flatMap(([key, reference]) => {
          const separator = key.lastIndexOf('.')
          if (key.slice(0, separator) !== tableName) return []
          const targetSeparator = reference.lastIndexOf('.')
          return [
            {
              name: `${tableName}_${key.slice(separator + 1)}_fk`,
              columns: [key.slice(separator + 1)],
              referencedTable: reference.slice(0, targetSeparator),
              referencedColumns: [reference.slice(targetSeparator + 1)],
              updateRule: 'CASCADE',
              deleteRule: 'CASCADE',
            },
          ]
        })
        .sort((left, right) =>
          left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
        )
      return [
        tableName,
        {
          engine: 'InnoDB',
          collation: 'utf8mb4_unicode_ci',
          columns: columns.map((name, index) => ({
            name,
            ordinalPosition: index + 1,
            databaseType:
              name === 'position' || name === 'order' ? 'int' : 'varchar(191)',
            nullable: (inventory.nullableColumns[tableName] ?? []).includes(
              name,
            ),
            defaultExpression: null,
            extra: null,
            collation: 'utf8mb4_unicode_ci',
          })),
          indexes: indexes.sort((left, right) =>
            left.name < right.name ? -1 : left.name > right.name ? 1 : 0,
          ),
          foreignKeys,
        } satisfies CommunityStructurePhysicalTable,
      ] as const
    }),
  )
}

const exportFor = (
  version: SupportedCommunityStructureSourceVersion,
  featureAssignment: 'active' | 'inactive',
  richGraph: boolean,
): CommunityStructureSourceExport => {
  const adapter = selectCommunityStructureSourceAdapter(version)
  const schemaVariant = schemaVariantFor(version)
  const records = recordsFor(version, richGraph)
  const physicalTables = physicalTablesFor(version)
  const physicalTableFingerprints =
    canonicalCommunityStructurePhysicalTableFingerprints(physicalTables)
  const tableNames = [
    ...communityStructurePhysicalTableNamesByVariant[schemaVariant],
  ]
  const allTableChecksums = checksumCommunityStructureSourceTables(records)
  const sourceTableChecksums = Object.fromEntries(
    tableNames.map((name) => [name, allTableChecksums[name] as string]),
  )
  return {
    manifest: {
      format: 'dosvit-community-structure-export/v1',
      snapshotKind: 'full',
      collectorVersion: 'fixture/1',
      snapshotIsolation: 'REPEATABLE READ',
      municipalityId,
      featureAssignment,
      coreAssignment: {
        assignmentId: 9001,
        applicationVersionId: adapter.applicationVersionId,
        applicationRegistrationId: adapter.applicationRegistrationId,
        slug: 'cc-structure',
        status: featureAssignment,
        favorite: true,
        createdAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2025-01-16T10:00:00.000Z',
      },
      rolloutHistory: [],
      sourceDatabase: 'legacy_cc_structure_fixture',
      sourceVersion: version,
      sourceCommit: adapter.commit,
      sourceRootTree: adapter.rootTree,
      capturedAt: '2025-01-17T10:00:00.000Z',
      sourceTimezone: 'Europe/Kyiv',
      mysqlSessionTimeZone: '+02:00',
      datamodelTreeFingerprint: adapter.datamodelTree,
      datamodelBlobFingerprints:
        communityStructureDatamodelBlobFingerprints[version],
      schemaFamily: adapter.schemaFamily,
      schemaVariant,
      schemaFingerprint:
        communityStructureSchemaFingerprintByFamily[adapter.schemaFamily],
      logicalTableNames: [
        ...communityStructureLogicalTableNamesByFamily[adapter.schemaFamily],
      ],
      physicalDatabaseFingerprint:
        canonicalCommunityStructurePhysicalDatabaseFingerprint(
          physicalTableFingerprints,
        ),
      physicalTableFingerprints,
      physicalTables,
      tableNames,
      abandonedPrefixedTables: [],
      migrationMetadataTables: [],
      unexpectedBusinessTables: [],
      sourceCounts: expectedCommunityStructureSourceCounts(records),
      sourceTableChecksums,
      recordsChecksum: checksumCommunityStructureSourceRecords(records),
      objectsChecksum: checksumCommunityStructureSourceObjects(records),
    },
    records,
  }
}

const decisionsFor = (
  source: VerifiedCommunityStructureSourceExport,
): CommunityStructureTransformDecisions => {
  const family = source.adapter.schemaFamily
  const hasDictionaries = family !== 'serving-beta15'
  const hasDocuments =
    family === 'serving-beta20' || family === 'serving-beta21'
  const unreferencedFile = source.source.records.files.find(
    ({ id }) => id === 'file-unreferenced',
  )
  const common = {
    expectedSourceResigned: true,
    expectedDisplayIfResigned: true,
    sourceSingularDistrictIds: ['district-seven'],
    sourcePluralDistrictIds: ['district-seven'],
    sourcePartyIds: hasDictionaries ? ['party-fictional'] : [],
    sourceCommissionIds: hasDictionaries ? ['commission-fictional'] : [],
    displayAfterEnd: true,
  }
  return {
    format: 'dosvit-community-structure-decisions/v1',
    municipalityId,
    sourceDatabase: source.source.manifest.sourceDatabase,
    sourceVersion: source.adapter.version,
    sourceExportChecksum: source.rawChecksum,
    physicalDatabaseFingerprint:
      source.source.manifest.physicalDatabaseFingerprint,
    sourceTimezone: source.source.manifest.sourceTimezone,
    mysqlSessionTimeZone: source.source.manifest.mysqlSessionTimeZone,
    review: {
      reviewId: `fixture-${source.adapter.version}`,
      changeTicket: 'TEST-COMMUNITY-STRUCTURE-1',
      reviewedAt: '2025-01-18T10:00:00.000Z',
    },
    policies: {
      translation: 'exactly-one-uk-other-locales-evidence-only',
      birthDateVisibility: 'hide-all',
      mysqlDateTime: 'raw-and-source-timezone-instant',
      resignation: 'true-former-otherwise-current',
      unknownTermDates: 'preserve-as-null',
      termTimestamps: 'person-row-timestamps',
      authorityComposition: 'name-space-description',
      deputyCorps: 'retained-in-source-evidence-only',
      websites: 'serving-schema-has-none',
      media: 'verified-bytes-before-ready-metadata',
      fileOrder: 'child-created-at-then-child-id',
      reportOrder: 'child-created-at-then-source-kind-then-child-id',
      documentOrder: 'mirror-created-at-then-entity-id',
      oldReportTranslation: 'exactly-one-uk-other-locales-evidence-only',
    },
    slugResolutions: [],
    cityDispositions: [],
    departmentDescriptionResolutions: [],
    scheduleResolutions: [],
    documentsConvocationMappings: hasDocuments
      ? [
          {
            sourceEntityId: 'documents-convocation-local',
            expectedLocalId: targetConvocationId,
            targetConvocationId,
            targetTitle: 'II тестове скликання',
            reasonCode: 'fixture-exact-documents-reference',
          },
        ]
      : [],
    documentsDocumentMappings: source.source.records.documentsDocuments.map(
      (mirror, index) => ({
        sourceEntityId: mirror.entityId,
        expectedLocalId: mirror.id,
        targetDocumentId:
          targetDocumentIds[index] ??
          (() => {
            throw new Error('Missing fictional target Document ID')
          })(),
        reasonCode: 'fixture-exact-documents-document-reference',
      }),
    ),
    fileDispositions: unreferencedFile
      ? [
          {
            fileId: unreferencedFile.id,
            expectedSourceObjectSha256:
              unreferencedFile.sourceObject?.sha256 ?? null,
            disposition: 'unreferenced-source-evidence-only',
            reasonCode: 'fixture-unreferenced-file-evidence-only',
          },
        ]
      : [],
    electedTerms: [
      {
        termKey: 'head-current',
        personId: 'unit-head',
        role: 'community-head',
        expectedSourceResigned: false,
        expectedDisplayIfResigned: false,
        sourceConvocationValues: [],
        sourceDocumentsConvocationEntityIds: [],
        sourceSingularDistrictIds: [],
        sourcePluralDistrictIds: [],
        sourcePartyIds: [],
        sourceCommissionIds: [],
        targetTitle: 'Голова громади',
        displayAfterEnd: false,
        reasonCode: 'fixture-current-head',
      },
      {
        termKey: 'deputy-scalar',
        personId: 'unit-deputy',
        role: 'deputy',
        ...common,
        sourceConvocationValues: ['I тестове скликання'],
        sourceDocumentsConvocationEntityIds: [],
        targetTitle: 'Депутатка громади',
        reasonCode: 'fixture-former-deputy-scalar-term',
      },
      ...(hasDocuments
        ? [
            {
              termKey: 'deputy-documents',
              personId: 'unit-deputy',
              role: 'deputy' as const,
              expectedSourceResigned: true,
              expectedDisplayIfResigned: true,
              sourceConvocationValues: [],
              sourceDocumentsConvocationEntityIds: [
                'documents-convocation-local',
              ],
              sourceSingularDistrictIds: [],
              sourcePluralDistrictIds: [],
              sourcePartyIds: [],
              sourceCommissionIds: [],
              targetTitle: 'Депутатка громади',
              displayAfterEnd: true,
              reasonCode: 'fixture-former-deputy-documents-term',
            },
          ]
        : []),
    ],
  }
}

export type CommunityStructureMigrationFixture = {
  readonly rawJson: string
  readonly source: VerifiedCommunityStructureSourceExport
  readonly decisions: CommunityStructureTransformDecisions
  readonly municipalityId: string
  readonly municipalityKey: 'vyhadana-hromada'
  readonly targetConvocationId: string
  readonly targetDocumentIds: readonly string[]
  readonly objects: ReadonlyMap<string, Uint8Array>
}

export const createCommunityStructureMigrationFixture = (
  version: SupportedCommunityStructureSourceVersion,
  featureAssignment: 'active' | 'inactive' = 'active',
  richGraph = false,
): CommunityStructureMigrationFixture => {
  const rawJson = JSON.stringify(
    exportFor(version, featureAssignment, richGraph),
  )
  const source = parseCommunityStructureSourceExportJson(rawJson)
  if (source.rawChecksum !== createHash('sha256').update(rawJson).digest('hex'))
    throw new Error('Fixture raw checksum is inconsistent')
  return {
    rawJson,
    source,
    decisions: decisionsFor(source),
    municipalityId,
    municipalityKey: 'vyhadana-hromada',
    targetConvocationId,
    targetDocumentIds,
    objects: richGraph ? richObjectBytes : new Map<string, Uint8Array>(),
  }
}

export const createCommunityStructureRichMigrationFixture = (
  version: SupportedCommunityStructureSourceVersion = '0.8.2-beta.21',
): CommunityStructureMigrationFixture =>
  createCommunityStructureMigrationFixture(version, 'active', true)

export const createFictionalCommunityStructureObjectReader = (
  fixture: CommunityStructureMigrationFixture,
): CommunityStructureSourceObjectReader => ({
  read: async ({ objectKey }) => {
    const bytes = fixture.objects.get(objectKey)
    return bytes ? Uint8Array.from(bytes) : null
  },
})

export const createFictionalCommunityStructureObjectTransfer = (
  fixture: CommunityStructureMigrationFixture,
): {
  readonly transfer: CommunityStructureObjectTransfer
  readonly targetBytes: Map<string, Uint8Array>
  readonly operations: {
    copies: number
    removals: number
  }
} => {
  const targetBytes = new Map<string, Uint8Array>()
  const operations = { copies: 0, removals: 0 }
  return {
    targetBytes,
    operations,
    transfer: {
      reader: createFictionalCommunityStructureObjectReader(fixture),
      copier: {
        inspect: async ({ objectKey }) => {
          const bytes = targetBytes.get(objectKey)
          return bytes
            ? {
                byteSize: bytes.byteLength,
                sha256: createHash('sha256').update(bytes).digest('hex'),
              }
            : null
        },
        copy: async ({ objectKey }, bytes) => {
          operations.copies += 1
          targetBytes.set(objectKey, Uint8Array.from(bytes))
        },
        remove: async ({ objectKey }) => {
          operations.removals += 1
          targetBytes.delete(objectKey)
        },
        inventory: async (namespacePrefix) =>
          [...targetBytes.entries()]
            .filter(([objectKey]) => objectKey.startsWith(namespacePrefix))
            .map(([objectKey, bytes]) => ({
              objectKey,
              byteSize: bytes.byteLength,
              sha256: createHash('sha256').update(bytes).digest('hex'),
            })),
      },
    },
  }
}

export const checksumCommunityStructureMigrationFixture = (
  fixture: CommunityStructureMigrationFixture,
): string =>
  checksumJson({
    rawJson: fixture.rawJson,
    decisions: fixture.decisions,
  } as unknown as JsonValue)
