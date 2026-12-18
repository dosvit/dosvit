import { createHash } from 'node:crypto'
import {
  type BroadcastsTransformDecisions,
  parseBroadcastsTransformDecisions,
} from '../../broadcasts/broadcasts-decisions'
import {
  type BroadcastsManifestInput,
  createBroadcastsManifest,
} from '../../broadcasts/broadcasts-migration'
import type { BroadcastsSourceObjectReader } from '../../broadcasts/broadcasts-object-transfer'
import {
  type BroadcastsPhysicalTable,
  type BroadcastsSourceExport,
  broadcastsDatamodelBlobFingerprints,
  broadcastsDatamodelTreeFingerprint,
  broadcastsServingSchemaFingerprint,
  broadcastsServingSchemaInventory,
  broadcastsServingTableNames,
  canonicalBroadcastsPhysicalDatabaseFingerprint,
  canonicalBroadcastsPhysicalTableFingerprints,
  checksumBroadcastsSourceObjects,
  checksumBroadcastsSourceRecords,
  expectedBroadcastsSourceCounts,
  parseBroadcastsSourceExportJson,
  type VerifiedBroadcastsSourceExport,
} from '../../broadcasts/broadcasts-source'
import {
  broadcastsReleaseCommits,
  broadcastsReleaseRootTrees,
  type SupportedBroadcastsSourceVersion,
  selectBroadcastsSourceAdapter,
} from '../../broadcasts/broadcasts-version'
import { checksumJson } from '../../canonical-json'

const municipalityConfigurations = {
  '00000000-0000-4000-8000-000000000001': {
    token: 'hromada',
    documentsPrefix: '61000000',
  },
  '00000000-0000-4000-8000-000000000101': {
    token: 'veselka',
    documentsPrefix: '62000000',
  },
  '00000000-0000-4000-8000-000000000201': {
    token: 'obrii',
    documentsPrefix: '63000000',
  },
} as const

const id = (prefix: string, suffix: number): string =>
  `${prefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

export const fictionalBroadcastsPngBytes = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00,
])

export const fictionalBroadcastsJpegBytes = Uint8Array.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff,
  0xd9,
])

const physicalColumn = (
  name: string,
  ordinalPosition: number,
  nullable: boolean,
) => ({
  name,
  ordinalPosition,
  databaseType:
    name === 'id' || name === 'A' || name === 'B' ? 'varchar(25)' : 'text',
  nullable,
  defaultExpression: null,
  extra: null,
  collation: 'utf8mb4_unicode_ci',
})

const entityTable = (
  name: keyof typeof broadcastsServingSchemaInventory.tables,
): BroadcastsPhysicalTable => ({
  engine: 'InnoDB',
  collation: 'utf8mb4_unicode_ci',
  columns: broadcastsServingSchemaInventory.tables[name].map((column, index) =>
    physicalColumn(
      column,
      index + 1,
      new Set<string>(
        broadcastsServingSchemaInventory.nullableColumns[name],
      ).has(column),
    ),
  ),
  indexes: [
    {
      name: 'PRIMARY',
      kind: 'primary',
      columns: [
        { name: 'id', position: 1, prefixLength: null, descending: false },
      ],
    },
  ],
  foreignKeys: [],
})

const relationTable = (
  name: '_AboutTranslation' | '_VideoCover',
  leftTable: 'About' | 'File',
  rightTable: 'AboutTranslation' | 'Video',
): BroadcastsPhysicalTable => ({
  engine: 'InnoDB',
  collation: 'utf8mb4_unicode_ci',
  columns: ['A', 'B'].map((column, index) =>
    physicalColumn(column, index + 1, false),
  ),
  indexes: (
    [
      {
        name: `${name}_AB_unique`,
        kind: 'unique',
        columns: [
          { name: 'A', position: 1, prefixLength: null, descending: false },
          { name: 'B', position: 2, prefixLength: null, descending: false },
        ],
      },
      {
        name: `${name}_B_index`,
        kind: 'ordinary',
        columns: [
          { name: 'B', position: 1, prefixLength: null, descending: false },
        ],
      },
    ] as BroadcastsPhysicalTable['indexes']
  ).sort((left, right) => left.name.localeCompare(right.name)),
  foreignKeys: (
    [
      {
        name: `${name}_A_fk`,
        columns: ['A'],
        referencedTable: leftTable,
        referencedColumns: ['id'],
        updateRule: 'CASCADE',
        deleteRule: 'CASCADE',
      },
      {
        name: `${name}_B_fk`,
        columns: ['B'],
        referencedTable: rightTable,
        referencedColumns: ['id'],
        updateRule: 'CASCADE',
        deleteRule: 'CASCADE',
      },
    ] as BroadcastsPhysicalTable['foreignKeys']
  ).sort((left, right) => left.name.localeCompare(right.name)),
})

export const fictionalBroadcastsPhysicalTables: Readonly<
  Record<string, BroadcastsPhysicalTable>
> = {
  About: entityTable('About'),
  AboutTranslation: entityTable('AboutTranslation'),
  File: entityTable('File'),
  Video: entityTable('Video'),
  _AboutTranslation: relationTable(
    '_AboutTranslation',
    'About',
    'AboutTranslation',
  ),
  _VideoCover: relationTable('_VideoCover', 'File', 'Video'),
}

const makeRecords = (token: string): BroadcastsSourceExport['records'] => {
  const videoPrefix = `${token}-video`
  const aboutPrefix = `${token}-about`
  const translationPrefix = `${token}-translation`
  const filePrefix = `${token}-file`
  const coverKey = `${token}/broadcasts/board-cover.png`
  const orphanKey = `${token}/broadcasts/orphan.jpg`
  return {
    videos: [
      {
        id: `${videoPrefix}-board`,
        status: 'ACTIVE',
        type: 'BOARD_MEETINGS',
        title: 'Вигадане засідання ради',
        description: 'Повністю синтетичний запис для перевірки міграції.',
        duration: '42 хв',
        url: 'https://www.youtube.com/watch?v=TstBoard001',
        videoId: 'TstBoard001',
        session: 7,
        convocation: 'I',
        isPin: false,
        publishedAt: '2025-12-18T11:00:00.000+02:00',
        createdAt: '2025-12-18T09:00:00.000+02:00',
        updatedAt: '2025-12-18T10:00:00.000+02:00',
      },
      {
        id: `${videoPrefix}-draft`,
        status: 'INACTIVE',
        type: 'BOARD_MEETINGS',
        title: 'Вигадана чернетка трансляції',
        description: null,
        duration: null,
        url: null,
        videoId: 'TstBoard002',
        session: null,
        convocation: null,
        isPin: null,
        publishedAt: '2026-01-10T12:00:00.000+02:00',
        createdAt: '2025-12-20T09:00:00.000+02:00',
        updatedAt: '2025-12-20T09:30:00.000+02:00',
      },
      {
        id: `${videoPrefix}-watch`,
        status: 'ACTIVE',
        type: 'SURVEILLANCE',
        title: 'Вигадана оглядова камера',
        description: null,
        duration: null,
        url: 'https://youtu.be/TstWatch001',
        videoId: null,
        session: null,
        convocation: null,
        isPin: true,
        publishedAt: '2025-12-19T14:00:00.000+02:00',
        createdAt: '2025-12-19T12:00:00.000+02:00',
        updatedAt: '2025-12-19T12:30:00.000+02:00',
      },
    ],
    abouts: [
      {
        id: `${aboutPrefix}-board`,
        type: 'BOARD_MEETINGS',
        createdAt: '2025-12-01T09:00:00.000+02:00',
        updatedAt: '2025-12-01T10:00:00.000+02:00',
      },
      {
        id: `${aboutPrefix}-watch`,
        type: 'SURVEILLANCE',
        createdAt: '2025-12-02T09:00:00.000+02:00',
        updatedAt: '2025-12-02T10:00:00.000+02:00',
      },
    ],
    translations: [
      {
        id: `${translationPrefix}-board-uk`,
        lang: 'uk',
        body: '<p>Вигаданий опис засідань ради.</p>',
        createdAt: '2025-12-01T09:05:00.000+02:00',
        updatedAt: '2025-12-01T09:45:00.000+02:00',
      },
      {
        id: `${translationPrefix}-board-en`,
        lang: 'en',
        body: '<p>Fictional council description.</p>',
        createdAt: '2025-12-01T09:06:00.000+02:00',
        updatedAt: '2025-12-01T09:46:00.000+02:00',
      },
      {
        id: `${translationPrefix}-watch-uk`,
        lang: 'uk',
        body: '<p>Вигаданий опис оглядових камер.</p>',
        createdAt: '2025-12-02T09:05:00.000+02:00',
        updatedAt: '2025-12-02T09:45:00.000+02:00',
      },
    ],
    files: [
      {
        id: `${filePrefix}-cover`,
        path: `/legacy/${coverKey}`,
        filename: 'board-cover.png',
        mimetype: 'image/png',
        encoding: '7bit',
        size: fictionalBroadcastsPngBytes.byteLength,
        createdAt: '2025-12-18T09:10:00.000+02:00',
        updatedAt: '2025-12-18T09:11:00.000+02:00',
        sourceObject: {
          storageArea: 'fictional-broadcasts',
          objectKey: coverKey,
          byteSize: fictionalBroadcastsPngBytes.byteLength,
          sha256: sha256(fictionalBroadcastsPngBytes),
          detectedMediaType: 'image/png',
          decodedWidth: 1,
          decodedHeight: 1,
          imageDecodeVerified: true,
          snapshotStable: true,
        },
      },
      {
        id: `${filePrefix}-orphan`,
        path: `/legacy/${orphanKey}`,
        filename: 'orphan.jpg',
        mimetype: 'image/jpeg',
        encoding: '7bit',
        size: fictionalBroadcastsJpegBytes.byteLength,
        createdAt: '2025-12-17T09:10:00.000+02:00',
        updatedAt: '2025-12-17T09:11:00.000+02:00',
        sourceObject: {
          storageArea: 'fictional-broadcasts',
          objectKey: orphanKey,
          byteSize: fictionalBroadcastsJpegBytes.byteLength,
          sha256: sha256(fictionalBroadcastsJpegBytes),
          detectedMediaType: 'image/jpeg',
          decodedWidth: 1,
          decodedHeight: 1,
          imageDecodeVerified: true,
          snapshotStable: true,
        },
      },
    ],
    aboutTranslations: [
      {
        aboutId: `${aboutPrefix}-board`,
        translationId: `${translationPrefix}-board-uk`,
      },
      {
        aboutId: `${aboutPrefix}-board`,
        translationId: `${translationPrefix}-board-en`,
      },
      {
        aboutId: `${aboutPrefix}-watch`,
        translationId: `${translationPrefix}-watch-uk`,
      },
    ],
    videoCovers: [
      { fileId: `${filePrefix}-cover`, videoId: `${videoPrefix}-board` },
    ],
  }
}

export type FictionalBroadcastsFixture = {
  readonly sourceRawJson: string
  readonly source: VerifiedBroadcastsSourceExport
  readonly decisions: BroadcastsTransformDecisions
  readonly manifest: ReturnType<typeof createBroadcastsManifest>
  readonly objectBytes: ReadonlyMap<string, Uint8Array>
}

export const createFictionalBroadcastsFixture = (input: {
  readonly municipalityId: keyof typeof municipalityConfigurations
  readonly municipalityKey?: string | undefined
  readonly sourceVersion?: SupportedBroadcastsSourceVersion | undefined
  readonly featureAssignment?: 'active' | 'inactive' | undefined
}): FictionalBroadcastsFixture => {
  const configuration = municipalityConfigurations[input.municipalityId]
  const version = input.sourceVersion ?? '0.0.4-beta.12'
  const assignment = input.featureAssignment ?? 'active'
  const adapter = selectBroadcastsSourceAdapter(version)
  const records = makeRecords(configuration.token)
  const physicalTableFingerprints =
    canonicalBroadcastsPhysicalTableFingerprints(
      fictionalBroadcastsPhysicalTables,
    )
  const sourceDatabase = `fictional_broadcasts_${configuration.token}`
  const exportValue: BroadcastsSourceExport = {
    manifest: {
      format: 'dosvit-broadcasts-export/v1',
      snapshotKind: 'full',
      collectorVersion: 'fictional-broadcasts-collector/1',
      snapshotIsolation: 'REPEATABLE READ',
      municipalityId: input.municipalityId,
      featureAssignment: assignment,
      coreAssignment: {
        assignmentId: version === '0.0.4-beta.12' ? 91_501 : 110_123,
        applicationVersionId: adapter.applicationVersionId,
        applicationRegistrationId: adapter.applicationRegistrationId,
        slug: 'broadcasts',
        status: assignment,
        favorite: false,
        createdAt: '2024-01-10T08:00:00.000Z',
        updatedAt: '2026-01-10T08:00:00.000Z',
      },
      rolloutHistory:
        version === '0.0.4-beta.13'
          ? [
              {
                assignmentId: 91_501,
                applicationVersionId: 1125,
                version: '0.0.4-beta.12',
                status: 'suspended',
              },
            ]
          : [],
      sourceDatabase,
      sourceVersion: version,
      sourceCommit: broadcastsReleaseCommits[version],
      sourceRootTree: broadcastsReleaseRootTrees[version],
      capturedAt: '2026-01-20T08:00:00.000Z',
      sourceTimezone: 'Europe/Kyiv',
      mysqlSessionTimeZone: '+02:00',
      datamodelTreeFingerprint: broadcastsDatamodelTreeFingerprint,
      datamodelBlobFingerprints: broadcastsDatamodelBlobFingerprints,
      schemaFingerprint: broadcastsServingSchemaFingerprint,
      physicalDatabaseFingerprint:
        canonicalBroadcastsPhysicalDatabaseFingerprint(
          physicalTableFingerprints,
        ),
      physicalTableFingerprints,
      physicalTables: fictionalBroadcastsPhysicalTables,
      tableNames: broadcastsServingTableNames,
      abandonedPrefixedTables: [],
      migrationMetadataTables: [],
      unexpectedBusinessTables: [],
      legacyVideoAuditAvailable: adapter.legacyVideoAuditAvailable,
      sourceCounts: expectedBroadcastsSourceCounts(records),
      recordsChecksum: checksumBroadcastsSourceRecords(records),
      objectsChecksum: checksumBroadcastsSourceObjects(records),
    },
    records,
  }
  const sourceRawJson = JSON.stringify(exportValue)
  const source = parseBroadcastsSourceExportJson(sourceRawJson)
  const boardAbout = `${configuration.token}-about-board`
  const watchAbout = `${configuration.token}-about-watch`
  const boardTranslation = `${configuration.token}-translation-board-uk`
  const boardEnglish = `${configuration.token}-translation-board-en`
  const watchTranslation = `${configuration.token}-translation-watch-uk`
  const decisions = parseBroadcastsTransformDecisions({
    format: 'dosvit-broadcasts-decisions/v1',
    municipalityId: input.municipalityId,
    sourceDatabase,
    sourceVersion: version,
    sourceExportChecksum: source.rawChecksum,
    physicalDatabaseFingerprint:
      source.source.manifest.physicalDatabaseFingerprint,
    sourceTimezone: source.source.manifest.sourceTimezone,
    mysqlSessionTimeZone: source.source.manifest.mysqlSessionTimeZone,
    review: {
      reviewId: `fictional-broadcasts-${configuration.token}`,
      changeTicket: 'TEST-BROADCASTS-001',
      reviewedAt: '2026-01-21T08:00:00.000Z',
    },
    aboutSelections: [
      {
        kind: 'board_meeting',
        sourceAboutId: boardAbout,
        sourceTranslationId: boardTranslation,
        timestampSource: 'about',
        reasonCode: 'selected-reviewed-uk-board-copy',
      },
      {
        kind: 'surveillance',
        sourceAboutId: watchAbout,
        sourceTranslationId: watchTranslation,
        timestampSource: 'translation',
        reasonCode: 'selected-reviewed-uk-surveillance-copy',
      },
    ],
    discardedAboutIds: [],
    discardedTranslationIds: [boardEnglish],
    discardedFileIds: [`${configuration.token}-file-orphan`],
    governanceMappings: [
      {
        videoId: `${configuration.token}-video-board`,
        expectedSession: 7,
        expectedConvocation: 'I',
        targetSessionId: id(configuration.documentsPrefix, 61),
        targetConvocationId: id(configuration.documentsPrefix, 51),
        reasonCode: 'exact-reviewed-documents-fixture-map',
      },
    ],
    youtubeResolutions: [],
    richTextReplacements: [],
  })
  const manifestInput: BroadcastsManifestInput = {
    municipalityId: input.municipalityId,
    municipalityKey: input.municipalityKey ?? configuration.token,
    sourceDatabase,
    sourceVersion: version,
    exportChecksum: source.rawChecksum,
    batchSize: 2,
  }
  const objectBytes = new Map<string, Uint8Array>([
    [
      `fictional-broadcasts\u001f${configuration.token}/broadcasts/board-cover.png`,
      fictionalBroadcastsPngBytes,
    ],
    [
      `fictional-broadcasts\u001f${configuration.token}/broadcasts/orphan.jpg`,
      fictionalBroadcastsJpegBytes,
    ],
  ])
  return {
    sourceRawJson,
    source,
    decisions,
    manifest: createBroadcastsManifest(manifestInput),
    objectBytes,
  }
}

export const createFictionalBroadcastsObjectReader = (
  fixture: FictionalBroadcastsFixture,
): BroadcastsSourceObjectReader => ({
  read: async ({ storageArea, objectKey }) => {
    const bytes = fixture.objectBytes.get(`${storageArea}\u001f${objectKey}`)
    return bytes ? Uint8Array.from(bytes) : null
  },
})

export const checksumFictionalBroadcastsFixture = (
  fixture: FictionalBroadcastsFixture,
): string =>
  checksumJson({
    source: fixture.source.source,
    decisions: fixture.decisions,
    manifest: fixture.manifest,
  } as unknown as Parameters<typeof checksumJson>[0])
