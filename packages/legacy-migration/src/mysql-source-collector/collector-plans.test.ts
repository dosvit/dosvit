import { describe, expect, it } from 'vitest'

import { checksumJson } from '../canonical-json'
import type { RetainedFeatureMigrationKey } from '../migration-catalog-schema'
import type { JsonValue } from '../migration-model'
import type {
  CollectorVersionDescriptor,
  LegacyMysqlConnectionConfig,
  LegacyObjectStorageCoordinate,
  LegacyObjectStorageInventory,
  RelationOrientationReview,
  ReviewedCatalogManifest,
} from './collector-model'
import { selectLegacySourceCollector } from './collector-registry'
import type {
  MysqlQueryRow,
  MysqlSnapshotConnection,
} from './mysql2-connection'
import {
  collectAssignedSourceJson,
  collectLegacySourceCandidate,
  inspectLegacySourceCatalog,
} from './snapshot-engine'

const municipalityId = '018f7f4d-e5f8-7c7c-9f47-aec4f6aab001'
const municipalityKey = 'fictional-hromada'
const capturedAt = '2026-08-01T09:30:00.000Z'
const mysqlTimestamp = '2026-07-31 12:34:56.123456'

const connectionConfig = {
  host: '127.0.0.1',
  port: 3306,
  user: 'collector',
  password: 'synthetic-test-password',
  database: 'fictional_municipality_source',
  tls: { mode: 'disabled' },
  connectTimeoutMs: 1_000,
} as const satisfies LegacyMysqlConnectionConfig

const assignmentEvidenceFor = (
  featureKey: RetainedFeatureMigrationKey,
  sourceVersion: string,
) => {
  const unsigned = {
    format: 'dosvit-core-assignment-evidence/v1' as const,
    core: {
      exportVersion: 'fixture-v1',
      exportChecksum: 'a'.repeat(64),
      readinessChecksum: 'b'.repeat(64),
    },
    assignments: [
      {
        municipalityId,
        municipalityKey,
        featureKey,
        sourceDatabase: connectionConfig.database,
        sourceVersion,
        active: true,
        legacyStatus: 'active' as const,
        legacyAssignmentId: '10000',
        legacyApplicationRegistrationId: '10',
      },
    ],
  }
  return {
    ...unsigned,
    evidenceChecksum: checksumJson(unsigned as unknown as JsonValue),
  }
}

type ExecutablePlan = Extract<
  CollectorVersionDescriptor['plan'],
  { mode: 'candidate-export' }
>

type LogicalRelationEdges = Readonly<
  Record<string, readonly (readonly [string, string])[]>
>

class PlanMysqlConnection implements MysqlSnapshotConnection {
  closed = false

  constructor(
    private readonly plan: ExecutablePlan,
    private readonly rowsByTable: Readonly<
      Record<string, readonly MysqlQueryRow[]>
    >,
    private readonly foreignKeys: readonly MysqlQueryRow[] = [],
  ) {}

  readonly queryRows = async (
    sql: string,
    _parameters: readonly unknown[],
    _timeoutMs: number,
  ): Promise<readonly MysqlQueryRow[]> => {
    if (sql.includes('VERSION()')) {
      return [
        {
          serverVersion: '8.4.0-synthetic',
          sessionTimezone: '+00:00',
          systemTimezone: 'UTC',
          sqlMode: 'STRICT_TRANS_TABLES,NO_ENGINE_SUBSTITUTION',
          characterSetClient: 'utf8mb4',
          characterSetConnection: 'utf8mb4',
          collationConnection: 'utf8mb4_unicode_ci',
          transactionIsolation: 'REPEATABLE-READ',
          transactionReadOnly: 1,
        },
      ]
    }
    return []
  }

  readonly streamRows = async function* (
    this: PlanMysqlConnection,
    sql: string,
    _parameters: readonly unknown[],
    _timeoutMs: number,
  ): AsyncIterable<MysqlQueryRow> {
    let rows: readonly MysqlQueryRow[]
    if (sql.includes('information_schema.TABLES')) {
      rows = this.plan.tables.map(({ tableName }) => ({
        tableName,
        tableType: 'BASE TABLE',
        engine: 'InnoDB',
        tableCollation: 'utf8mb4_unicode_ci',
      }))
    } else if (sql.includes('information_schema.COLUMNS')) {
      rows = this.plan.tables.flatMap(({ tableName, columns }) =>
        columns.map((columnName, index) => ({
          tableName,
          ordinalPosition: index + 1,
          columnName,
          dataType: 'varchar',
          columnType: 'varchar(500)',
          isNullable: 'YES',
          columnDefault: null,
          extra: '',
          characterSetName: 'utf8mb4',
          collationName: 'utf8mb4_unicode_ci',
        })),
      )
    } else if (sql.includes('information_schema.KEY_COLUMN_USAGE')) {
      rows = this.foreignKeys
    } else if (sql.includes('information_schema.STATISTICS')) {
      rows = []
    } else {
      const tableName = /\bFROM\s+`([^`]+)`/u.exec(sql)?.[1]
      if (!tableName || !(tableName in this.rowsByTable)) {
        throw new Error('Synthetic plan connection received an unknown query')
      }
      rows = this.rowsByTable[tableName] ?? []
    }
    for (const row of rows) yield row
  }

  readonly close = async (): Promise<void> => {
    this.closed = true
  }
}

const reviewedRelations = (
  plan: ExecutablePlan,
  reverseFirst: boolean,
): readonly RelationOrientationReview[] =>
  plan.relations.map((relation, index) => {
    const reversed = (index % 2 === 0) === reverseFirst
    return {
      relationTable: relation.relationTable,
      leftColumn: relation.columns[0],
      leftReferences: reversed
        ? relation.references[1]
        : relation.references[0],
      rightColumn: relation.columns[1],
      rightReferences: reversed
        ? relation.references[0]
        : relation.references[1],
    }
  })

const relationRows = (
  plan: ExecutablePlan,
  orientations: readonly RelationOrientationReview[],
  logicalEdges: LogicalRelationEdges,
): Readonly<Record<string, readonly MysqlQueryRow[]>> =>
  Object.fromEntries(
    plan.relations.map((relation) => {
      const orientation = orientations.find(
        ({ relationTable }) => relationTable === relation.relationTable,
      )
      if (!orientation) throw new Error('Test relation review is incomplete')
      const firstReferenceUsesLeft =
        orientation.leftReferences === relation.references[0]
      const rows = (logicalEdges[relation.relationTable] ?? []).map(
        ([firstId, secondId]) => ({
          [orientation.leftColumn]: firstReferenceUsesLeft ? firstId : secondId,
          [orientation.rightColumn]: firstReferenceUsesLeft
            ? secondId
            : firstId,
        }),
      )
      return [relation.relationTable, rows]
    }),
  )

const executePlan = async (input: {
  readonly featureKey: RetainedFeatureMigrationKey
  readonly sourceVersion: string
  readonly entityRows: Readonly<Record<string, readonly MysqlQueryRow[]>>
  readonly logicalEdges: LogicalRelationEdges
  readonly objectCoordinates?:
    | readonly LegacyObjectStorageCoordinate[]
    | undefined
  readonly reverseFirst: boolean
}) => {
  const selected = selectLegacySourceCollector(
    input.featureKey,
    input.sourceVersion,
  )
  if (selected.descriptor.plan.mode !== 'candidate-export') {
    throw new Error('Test requires an executable collector plan')
  }
  const plan = selected.descriptor.plan
  const orientations = reviewedRelations(plan, input.reverseFirst)
  const rowsByTable = {
    ...input.entityRows,
    ...relationRows(plan, orientations, input.logicalEdges),
  }
  const connectionFactory = async () =>
    new PlanMysqlConnection(plan, rowsByTable)
  const inspection = await inspectLegacySourceCatalog({
    config: connectionConfig,
    ...selected,
    dependencies: {
      connectionFactory,
      now: () => new Date(capturedAt),
    },
  })
  const objects = input.objectCoordinates
  const objectInventory: LegacyObjectStorageInventory | undefined = objects
    ? {
        format: 'dosvit-legacy-object-coordinate-inventory/v1',
        featureKey: input.featureKey,
        municipalityId,
        sourceVersion: input.sourceVersion,
        sourceDatabase: connectionConfig.database,
        capturedAt,
        objects: [...objects],
        objectsChecksum: checksumJson(objects as JsonValue),
      }
    : undefined
  const review: ReviewedCatalogManifest = {
    format: 'dosvit-legacy-mysql-catalog-review/v1',
    decision: 'approved-for-candidate-export',
    featureKey: input.featureKey,
    sourceVersion: input.sourceVersion,
    sourceDatabase: connectionConfig.database,
    descriptorChecksum: inspection.descriptorChecksum,
    catalogChecksum: inspection.catalogChecksum,
    reviewedAt: '2026-08-01T10:00:00.000Z',
    reviewedBy: 'fictional migration reviewer',
    approvedObjectInventoryChecksum: objectInventory?.objectsChecksum,
    tables: plan.tables.map(({ tableName }) => ({
      tableName,
      disposition: 'source' as const,
    })),
    relationOrientations: orientations,
  }
  return collectLegacySourceCandidate({
    config: connectionConfig,
    ...selected,
    municipalityId,
    municipalityKey,
    assignmentEvidence: assignmentEvidenceFor(
      input.featureKey,
      input.sourceVersion,
    ),
    review,
    objectInventory,
    dependencies: {
      connectionFactory,
      now: () => new Date(capturedAt),
    },
  })
}

const staticPagesEntityRows = {
  Group: [
    {
      id: 'group-1',
      createdAt: mysqlTimestamp,
      updatedAt: mysqlTimestamp,
      slug: 'community',
      isActive: 1,
      menuIcon: null,
      sort: 1,
    },
  ],
  GroupTranslation: [
    {
      id: 'group-translation-1',
      lang: 'uk',
      title: 'Громада',
      createdAt: mysqlTimestamp,
      updatedAt: mysqlTimestamp,
    },
  ],
  StaticPage: [
    {
      id: 'page-1',
      createdAt: mysqlTimestamp,
      updatedAt: mysqlTimestamp,
      slug: 'about',
      isActive: 1,
      inMenu: 1,
      menuIcon: null,
      sort: 1,
      publishedAt: mysqlTimestamp,
    },
  ],
  StaticPageTranslation: [
    {
      id: 'page-translation-1',
      lang: 'uk',
      title: 'Про громаду',
      body: '<p>Тестова громада</p>',
      createdAt: mysqlTimestamp,
      updatedAt: mysqlTimestamp,
    },
  ],
  Gallery: [
    { id: 'gallery-1', createdAt: mysqlTimestamp, updatedAt: mysqlTimestamp },
  ],
  GalleryItem: [
    {
      id: 'gallery-item-1',
      createdAt: mysqlTimestamp,
      updatedAt: mysqlTimestamp,
    },
  ],
  GalleryItemTranslation: [
    {
      id: 'gallery-item-translation-1',
      lang: 'uk',
      title: 'Площа',
      createdAt: mysqlTimestamp,
      updatedAt: mysqlTimestamp,
    },
  ],
  Document: [
    { id: 'document-1', createdAt: mysqlTimestamp, updatedAt: mysqlTimestamp },
  ],
  DocumentTranslation: [
    {
      id: 'document-translation-1',
      lang: 'uk',
      title: 'Статут',
      createdAt: mysqlTimestamp,
      updatedAt: mysqlTimestamp,
    },
  ],
  File: [
    {
      id: 'file-image-1',
      path: '/legacy/image.jpg',
      filename: 'image.jpg',
      mimetype: 'image/jpeg',
      encoding: '7bit',
      size: 42,
      createdAt: mysqlTimestamp,
      updatedAt: mysqlTimestamp,
    },
    {
      id: 'file-document-1',
      path: '/legacy/statute.pdf',
      filename: 'statute.pdf',
      mimetype: 'application/pdf',
      encoding: '7bit',
      size: 84,
      createdAt: mysqlTimestamp,
      updatedAt: mysqlTimestamp,
    },
  ],
} as const satisfies Readonly<Record<string, readonly MysqlQueryRow[]>>

const staticPagesEdges = {
  _GroupPages: [['group-1', 'page-1']],
  _GroupTranslation: [['group-1', 'group-translation-1']],
  _PageGallery: [['page-1', 'gallery-1']],
  _PageDocuments: [['page-1', 'document-1']],
  _StaticPageTranslation: [['page-1', 'page-translation-1']],
  _GalleryItem: [['gallery-1', 'gallery-item-1']],
  _GalleryItemTranslation: [['gallery-item-1', 'gallery-item-translation-1']],
  _FileToGalleryItem: [['gallery-item-1', 'file-image-1']],
  _DocumentToFile: [['document-1', 'file-document-1']],
  _DocumentTranslations: [['document-1', 'document-translation-1']],
} as const satisfies LogicalRelationEdges

const staticPagesObjects = [
  {
    ownerKind: 'File',
    ownerId: 'file-image-1',
    field: 'sourceObject',
    storageKind: 's3-compatible',
    container: 'legacy-static-pages',
    objectKey: 'fictional/image.jpg',
    byteSize: 42,
    sha256: 'a'.repeat(64),
    mediaType: 'image/jpeg',
  },
  {
    ownerKind: 'File',
    ownerId: 'file-document-1',
    field: 'sourceObject',
    storageKind: 's3-compatible',
    container: 'legacy-static-pages',
    objectKey: 'fictional/statute.pdf',
    byteSize: 84,
    sha256: 'b'.repeat(64),
    mediaType: 'application/pdf',
  },
] as const satisfies readonly LegacyObjectStorageCoordinate[]

describe('version-aware legacy MySQL collector plans', () => {
  it('builds a live Links envelope only when catalog foreign keys prove the relation', async () => {
    const selected = selectLegacySourceCollector('links', '2.1.0-beta.2')
    const plan = selected.descriptor.plan
    if (plan.mode !== 'candidate-export')
      throw new Error('Links plan is unavailable')
    const rows = {
      Link: [
        {
          id: 'link-1',
          status: 'ACTIVE',
          color: '#0057b8',
          url: 'https://example.invalid',
          createdAt: mysqlTimestamp,
          updatedAt: mysqlTimestamp,
        },
      ],
      LinkTranslation: [
        { id: 'translation-1', lang: 'uk', label: 'Municipality' },
      ],
      _LinkTranslations: [{ A: 'link-1', B: 'translation-1' }],
    }
    const foreignKeys = ['Link', 'LinkTranslation'].map(
      (referencedTableName, index) => ({
        constraintName: index === 0 ? 'fk_link' : 'fk_translation',
        tableName: '_LinkTranslations',
        columnName: index === 0 ? 'A' : 'B',
        ordinalPosition: 1,
        referencedTableName,
        referencedColumnName: 'id',
        updateRule: 'CASCADE',
        deleteRule: 'CASCADE',
      }),
    )
    const input = {
      ...selected,
      config: {
        ...connectionConfig,
        database: 'example-links-2-1-0-beta-2@production',
      },
      municipalityId,
      featureAssignment: 'active' as const,
    }
    await expect(
      collectAssignedSourceJson({
        ...input,
        dependencies: {
          connectionFactory: async () => new PlanMysqlConnection(plan, rows),
        },
      }),
    ).resolves.toBeUndefined()
    const source = await collectAssignedSourceJson({
      ...input,
      dependencies: {
        connectionFactory: async () =>
          new PlanMysqlConnection(plan, rows, foreignKeys),
      },
    })
    expect(JSON.parse(source ?? 'null')).toMatchObject({
      manifest: { sourceDatabase: input.config.database },
      records: {
        relations: [{ linkId: 'link-1', translationId: 'translation-1' }],
      },
    })
  })

  it.each(['2.1.0-beta.9', '2.1.0-beta.10'] as const)(
    'collects a complete Static Pages %s graph with reviewed relation orientation',
    async (sourceVersion) => {
      const candidate = await executePlan({
        featureKey: 'static-pages',
        sourceVersion,
        entityRows: staticPagesEntityRows,
        logicalEdges: staticPagesEdges,
        objectCoordinates: staticPagesObjects,
        reverseFirst: sourceVersion === '2.1.0-beta.10',
      })
      const parsed = JSON.parse(candidate.candidateJson) as {
        manifest: { sourceVersion: string; objectsChecksum: string }
        records: {
          pages: readonly { groupId: string; galleryId: string }[]
          files: readonly { sourceObject: { objectKey: string } }[]
        }
      }
      expect(parsed.manifest.sourceVersion).toBe(sourceVersion)
      expect(parsed.manifest.objectsChecksum).toMatch(/^[a-f0-9]{64}$/u)
      expect(parsed.records.pages[0]).toMatchObject({
        groupId: 'group-1',
        galleryId: 'gallery-1',
      })
      expect(
        parsed.records.files.map(({ sourceObject }) => sourceObject.objectKey),
      ).toEqual(['fictional/image.jpg', 'fictional/statute.pdf'])
      expect(candidate.queryEvidence).toHaveLength(20)
    },
  )

  it.each(['2.1.0-beta.2', '2.1.0-beta.3'] as const)(
    'collects Links %s with its exact translation schema',
    async (sourceVersion) => {
      const translation = {
        id: 'link-translation-1',
        lang: 'uk',
        label: 'Офіційний сайт',
        ...(sourceVersion === '2.1.0-beta.3'
          ? { createdAt: mysqlTimestamp, updatedAt: mysqlTimestamp }
          : {}),
      }
      const candidate = await executePlan({
        featureKey: 'links',
        sourceVersion,
        entityRows: {
          Link: [
            {
              id: 'link-1',
              status: 'ACTIVE',
              color: '#0057b8',
              url: 'https://example.invalid',
              createdAt: mysqlTimestamp,
              updatedAt: mysqlTimestamp,
            },
          ],
          LinkTranslation: [translation],
        },
        logicalEdges: {
          _LinkTranslations: [['link-1', 'link-translation-1']],
        },
        reverseFirst: false,
      })
      const parsed = JSON.parse(candidate.candidateJson) as {
        manifest: { sourceVersion: string; sourceTimezone: string }
        records: {
          translations: readonly Record<string, unknown>[]
          relations: readonly { linkId: string; translationId: string }[]
        }
      }
      expect(parsed.manifest).toMatchObject({
        sourceVersion,
        sourceTimezone: '+00:00',
      })
      expect(parsed.records.relations).toEqual([
        { linkId: 'link-1', translationId: 'link-translation-1' },
      ])
      expect('createdAt' in (parsed.records.translations[0] ?? {})).toBe(
        sourceVersion === '2.1.0-beta.3',
      )
    },
  )

  it('rejects a Links A/B mapping that contradicts its strict source fingerprint', async () => {
    await expect(
      executePlan({
        featureKey: 'links',
        sourceVersion: '2.1.0-beta.2',
        entityRows: {
          Link: [
            {
              id: 'link-1',
              status: 'ACTIVE',
              color: '#0057b8',
              url: 'https://example.invalid',
              createdAt: mysqlTimestamp,
              updatedAt: mysqlTimestamp,
            },
          ],
          LinkTranslation: [
            { id: 'link-translation-1', lang: 'uk', label: 'Сайт' },
          ],
        },
        logicalEdges: {
          _LinkTranslations: [['link-1', 'link-translation-1']],
        },
        reverseFirst: true,
      }),
    ).rejects.toMatchObject({ code: 'MYSQL_RELATION_REVIEW_MISMATCH' })
  })
})
