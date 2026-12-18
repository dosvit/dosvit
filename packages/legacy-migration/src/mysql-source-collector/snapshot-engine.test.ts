import { Buffer } from 'node:buffer'

import { describe, expect, it } from 'vitest'

import { checksumJson } from '../canonical-json'
import {
  type RetainedFeatureMigrationKey,
  retainedFeatureMigrationKeys,
} from '../migration-catalog-schema'
import type { JsonValue } from '../migration-model'
import { retainedFeatureSourceVersions } from '../migration-source-versions'
import { LegacySourceCollectorError } from './collector-error'
import {
  defaultSourceCollectorLimits,
  type LegacyMysqlConnectionConfig,
  parseLegacyObjectStorageCoordinate,
  parseLegacyObjectStorageInventory,
  type ReviewedCatalogManifest,
} from './collector-model'
import {
  legacySourceCollectorRegistry,
  selectLegacySourceCollector,
} from './collector-registry'
import type {
  MysqlQueryRow,
  MysqlSnapshotConnection,
} from './mysql2-connection'
import {
  collectLegacySourceCandidate,
  inspectLegacySourceCatalog,
} from './snapshot-engine'

const connectionConfig = {
  host: '127.0.0.1',
  port: 3306,
  user: 'collector',
  password: 'never-log-this-password',
  database: 'fictional_municipality_budget',
  tls: { mode: 'disabled' },
  connectTimeoutMs: 1_000,
} as const satisfies LegacyMysqlConnectionConfig

const municipalityId = '018f7f4d-e5f8-7c7c-9f47-aec4f6aab001'
const municipalityKey = 'fictional-hromada'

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

const budgetAssignmentEvidence = assignmentEvidenceFor(
  'budget-simulator',
  '0.0.2-beta.4',
)

const catalogTables: readonly MysqlQueryRow[] = [
  {
    tableName: 'Iframe',
    tableType: 'BASE TABLE',
    engine: 'InnoDB',
    tableCollation: 'utf8mb4_unicode_ci',
  },
]

const catalogColumns: readonly MysqlQueryRow[] = [
  {
    tableName: 'Iframe',
    ordinalPosition: 1,
    columnName: 'id',
    dataType: 'varchar',
    columnType: 'varchar(25)',
    isNullable: 'NO',
    columnDefault: null,
    extra: '',
    characterSetName: 'utf8mb4',
    collationName: 'utf8mb4_unicode_ci',
  },
  {
    tableName: 'Iframe',
    ordinalPosition: 2,
    columnName: 'slug',
    dataType: 'text',
    columnType: 'text',
    isNullable: 'NO',
    columnDefault: null,
    extra: '',
    characterSetName: 'utf8mb4',
    collationName: 'utf8mb4_unicode_ci',
  },
]

const catalogIndexes: readonly MysqlQueryRow[] = [
  {
    tableName: 'Iframe',
    indexName: 'PRIMARY',
    nonUnique: 0,
    sequence: 1,
    columnName: 'id',
    collation: 'A',
    prefixLength: null,
    isNullable: '',
    indexType: 'BTREE',
  },
]

type FakeConnectionOptions = {
  readonly dataRows?: readonly MysqlQueryRow[] | undefined
  readonly driftAfterFirstCatalog?: boolean | undefined
}

class FakeMysqlConnection implements MysqlSnapshotConnection {
  readonly statements: string[] = []
  readonly streams: string[] = []
  closed = false
  private tableCatalogReads = 0

  constructor(private readonly options: FakeConnectionOptions = {}) {}

  readonly queryRows = async (
    sql: string,
    _parameters: readonly unknown[],
    _timeoutMs: number,
  ): Promise<readonly MysqlQueryRow[]> => {
    this.statements.push(sql)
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
    this: FakeMysqlConnection,
    sql: string,
    _parameters: readonly unknown[],
    _timeoutMs: number,
  ): AsyncIterable<MysqlQueryRow> {
    this.streams.push(sql)
    let rows: readonly MysqlQueryRow[]
    if (sql.includes('information_schema.TABLES')) {
      this.tableCatalogReads += 1
      rows =
        this.options.driftAfterFirstCatalog && this.tableCatalogReads > 1
          ? [
              ...catalogTables,
              {
                tableName: 'Unexpected',
                tableType: 'BASE TABLE',
                engine: 'InnoDB',
                tableCollation: 'utf8mb4_unicode_ci',
              },
            ]
          : catalogTables
    } else if (sql.includes('information_schema.COLUMNS')) {
      rows = catalogColumns
    } else if (sql.includes('information_schema.STATISTICS')) {
      rows = catalogIndexes
    } else if (sql.includes('information_schema.KEY_COLUMN_USAGE')) {
      rows = []
    } else if (sql.includes('FROM `Iframe`')) {
      rows = this.options.dataRows ?? [
        { id: 'iframe-1', slug: 'https://example.invalid/budget' },
      ]
    } else {
      throw new Error('Synthetic connection received an unknown query')
    }
    for (const row of rows) yield row
  }

  readonly close = async (): Promise<void> => {
    this.closed = true
  }
}

const budgetCollector = () =>
  selectLegacySourceCollector('budget-simulator', '0.0.2-beta.4')

const inspectWith = async (connection: FakeMysqlConnection) =>
  inspectLegacySourceCatalog({
    config: connectionConfig,
    ...budgetCollector(),
    dependencies: {
      connectionFactory: async () => connection,
      now: () => new Date('2026-08-01T09:30:00.000Z'),
    },
  })

const reviewFor = async (): Promise<ReviewedCatalogManifest> => {
  const inspection = await inspectWith(new FakeMysqlConnection())
  return {
    format: 'dosvit-legacy-mysql-catalog-review/v1',
    decision: 'approved-for-candidate-export',
    featureKey: 'budget-simulator',
    sourceVersion: '0.0.2-beta.4',
    sourceDatabase: connectionConfig.database,
    descriptorChecksum: inspection.descriptorChecksum,
    catalogChecksum: inspection.catalogChecksum,
    reviewedAt: '2026-08-01T10:00:00.000Z',
    reviewedBy: 'fictional migration reviewer',
    tables: [{ tableName: 'Iframe', disposition: 'source' }],
    relationOrientations: [],
  }
}

describe('legacy MySQL source collector registry', () => {
  it('covers all 23 retained features and every exact importer version', () => {
    expect(
      legacySourceCollectorRegistry.map(({ featureKey }) => featureKey),
    ).toEqual(retainedFeatureMigrationKeys)

    for (const feature of legacySourceCollectorRegistry) {
      expect(
        feature.versions.map(({ sourceVersion }) => sourceVersion),
      ).toEqual(retainedFeatureSourceVersions[feature.featureKey])
      for (const version of feature.versions) {
        expect(version.evidence.legacyTag).toBe(version.sourceVersion)
        expect(version.evidence.schemaDirectory).toContain('/database/mysql')
        expect(version.evidence.sourceEnvelope).toContain(
          'packages/legacy-migration/src/',
        )
      }
    }
  })

  it('enables only the source versions proven by checked-in physical evidence', () => {
    const executable = legacySourceCollectorRegistry.flatMap((feature) =>
      feature.versions
        .filter(({ plan }) => plan.mode === 'candidate-export')
        .map(({ sourceVersion }) => ({
          featureKey: feature.featureKey,
          sourceVersion,
        })),
    )
    expect(executable).toEqual([
      {
        featureKey: 'budget-simulator',
        sourceVersion: '0.0.2-beta.4',
      },
      { featureKey: 'links', sourceVersion: '2.1.0-beta.2' },
      { featureKey: 'links', sourceVersion: '2.1.0-beta.3' },
      { featureKey: 'static-pages', sourceVersion: '2.1.0-beta.9' },
      { featureKey: 'static-pages', sourceVersion: '2.1.0-beta.10' },
    ])
    for (const feature of legacySourceCollectorRegistry.filter(
      ({ featureKey }) =>
        !['budget-simulator', 'links', 'static-pages'].includes(featureKey),
    )) {
      expect(
        feature.versions.every(({ plan }) => plan.mode === 'catalog-only'),
      ).toBe(true)
    }
  })

  it('rejects unknown features and non-exact versions', () => {
    expect(() => selectLegacySourceCollector('unknown', '1.0.0')).toThrowError(
      expect.objectContaining({ code: 'MYSQL_COLLECTOR_FEATURE_UNKNOWN' }),
    )
    expect(() =>
      selectLegacySourceCollector('budget-simulator', '^0.0.2'),
    ).toThrowError(
      expect.objectContaining({ code: 'MYSQL_COLLECTOR_VERSION_UNKNOWN' }),
    )
  })
})

describe('legacy MySQL read-only snapshot engine', () => {
  it('sets UTC and a read-only consistent snapshot before catalog reads', async () => {
    const connection = new FakeMysqlConnection()
    const inspection = await inspectWith(connection)

    expect(connection.statements.slice(0, 4)).toEqual([
      `SET SESSION time_zone = '+00:00'`,
      'SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ',
      'SET SESSION TRANSACTION READ ONLY',
      'START TRANSACTION WITH CONSISTENT SNAPSHOT',
    ])
    expect(connection.statements.at(-1)).toBe('ROLLBACK')
    expect(connection.closed).toBe(true)
    expect(inspection.session).toMatchObject({
      transactionIsolation: 'REPEATABLE-READ',
      transactionReadOnly: true,
      sessionTimezone: '+00:00',
    })
    expect(inspection.catalog.tables).toEqual([
      expect.objectContaining({ tableName: 'Iframe' }),
    ])
    expect(inspection.catalogChecksum).toMatch(/^[a-f0-9]{64}$/u)
  })

  it('collects, checksums, and validates a bounded candidate before returning it', async () => {
    const review = await reviewFor()
    const connection = new FakeMysqlConnection()
    const candidate = await collectLegacySourceCandidate({
      config: connectionConfig,
      ...budgetCollector(),
      municipalityId,
      municipalityKey,
      assignmentEvidence: budgetAssignmentEvidence,
      review,
      dependencies: {
        connectionFactory: async () => connection,
        now: () => new Date('2026-08-01T09:30:00.000Z'),
      },
    })

    expect(candidate.queryEvidence).toEqual([
      expect.objectContaining({ key: 'iframes', rowCount: 1 }),
    ])
    expect(candidate.coreAssignmentEvidenceChecksum).toBe(
      budgetAssignmentEvidence.evidenceChecksum,
    )
    expect(candidate.coreExportChecksum).toBe('a'.repeat(64))
    expect(candidate.rawChecksum).toMatch(/^[a-f0-9]{64}$/u)
    expect(candidate.candidateJson).toContain('iframe-1')
    expect(
      connection.streams.some((sql) => sql.includes('FROM `Iframe`')),
    ).toBe(true)
    expect(connection.closed).toBe(true)
  })

  it('rejects stale Core assignment evidence before connecting to MySQL', async () => {
    const review = await reviewFor()
    let connectionRequested = false
    await expect(
      collectLegacySourceCandidate({
        config: connectionConfig,
        ...budgetCollector(),
        municipalityId,
        municipalityKey,
        assignmentEvidence: {
          ...budgetAssignmentEvidence,
          assignments: [
            {
              ...budgetAssignmentEvidence.assignments[0],
              sourceVersion: 'stale-version',
            },
          ],
        },
        review,
        dependencies: {
          connectionFactory: async () => {
            connectionRequested = true
            return new FakeMysqlConnection()
          },
        },
      }),
    ).rejects.toMatchObject({
      code: 'MYSQL_CORE_ASSIGNMENT_EVIDENCE_CHECKSUM_MISMATCH',
    })
    expect(connectionRequested).toBe(false)
  })

  it('does not issue a data query when the reviewed checksum is stale', async () => {
    const review = { ...(await reviewFor()), catalogChecksum: '0'.repeat(64) }
    const connection = new FakeMysqlConnection()
    await expect(
      collectLegacySourceCandidate({
        config: connectionConfig,
        ...budgetCollector(),
        municipalityId,
        municipalityKey,
        assignmentEvidence: budgetAssignmentEvidence,
        review,
        dependencies: { connectionFactory: async () => connection },
      }),
    ).rejects.toMatchObject({ code: 'MYSQL_CATALOG_REVIEW_MISMATCH' })
    expect(
      connection.streams.some((sql) => sql.includes('FROM `Iframe`')),
    ).toBe(false)
  })

  it('detects catalog drift across the same transaction', async () => {
    const connection = new FakeMysqlConnection({ driftAfterFirstCatalog: true })
    await expect(inspectWith(connection)).rejects.toMatchObject({
      code: 'MYSQL_CATALOG_DRIFT',
    })
    expect(connection.closed).toBe(true)
  })

  it('rejects private bytes even when a checked-in projection returns them', async () => {
    const review = await reviewFor()
    const connection = new FakeMysqlConnection({
      dataRows: [{ id: 'iframe-1', slug: Buffer.from('private payload') }],
    })
    await expect(
      collectLegacySourceCandidate({
        config: connectionConfig,
        ...budgetCollector(),
        municipalityId,
        municipalityKey,
        assignmentEvidence: budgetAssignmentEvidence,
        review,
        dependencies: { connectionFactory: async () => connection },
      }),
    ).rejects.toMatchObject({ code: 'MYSQL_BINARY_VALUE_FORBIDDEN' })
  })

  it('fails at the explicit total row cap and still rolls back and closes', async () => {
    const review = await reviewFor()
    const connection = new FakeMysqlConnection({
      dataRows: [
        { id: 'iframe-1', slug: 'first' },
        { id: 'iframe-2', slug: 'second' },
      ],
    })
    await expect(
      collectLegacySourceCandidate({
        config: connectionConfig,
        ...budgetCollector(),
        municipalityId,
        municipalityKey,
        assignmentEvidence: budgetAssignmentEvidence,
        review,
        limits: { ...defaultSourceCollectorLimits, maxTotalRows: 1 },
        dependencies: { connectionFactory: async () => connection },
      }),
    ).rejects.toMatchObject({ code: 'MYSQL_TOTAL_ROW_LIMIT' })
    expect(connection.statements.at(-1)).toBe('ROLLBACK')
    expect(connection.closed).toBe(true)
  })

  it('fails at the explicit total byte cap without echoing row data', async () => {
    const review = await reviewFor()
    const privateMarker = 'row-content-must-not-appear-in-errors'
    const connection = new FakeMysqlConnection({
      dataRows: [{ id: 'iframe-1', slug: privateMarker }],
    })
    const failure = await collectLegacySourceCandidate({
      config: connectionConfig,
      ...budgetCollector(),
      municipalityId,
      municipalityKey,
      assignmentEvidence: budgetAssignmentEvidence,
      review,
      limits: { ...defaultSourceCollectorLimits, maxTotalBytes: 8 },
      dependencies: { connectionFactory: async () => connection },
    }).catch((error: unknown) => error)
    expect(failure).toMatchObject({ code: 'MYSQL_TOTAL_BYTE_LIMIT' })
    expect((failure as Error).message).not.toContain(privateMarker)
    expect(connection.statements.at(-1)).toBe('ROLLBACK')
    expect(connection.closed).toBe(true)
  })

  it('rejects an unbounded or non-deterministic checked-in query', async () => {
    const selected = budgetCollector()
    if (selected.descriptor.plan.mode !== 'candidate-export') {
      throw new Error('Budget Simulator test descriptor must be executable')
    }
    const originalQuery = selected.descriptor.plan.queries[0]
    if (!originalQuery) {
      throw new Error('Budget Simulator test descriptor must contain a query')
    }
    const unsafeSelected = {
      feature: selected.feature,
      descriptor: {
        ...selected.descriptor,
        plan: {
          ...selected.descriptor.plan,
          queries: [
            {
              ...originalQuery,
              sql: 'SELECT `id`, `slug` FROM `Iframe` LIMIT ?',
            },
          ],
        },
      },
    }
    const inspection = await inspectLegacySourceCatalog({
      config: connectionConfig,
      ...unsafeSelected,
      dependencies: {
        connectionFactory: async () => new FakeMysqlConnection(),
      },
    })
    const review: ReviewedCatalogManifest = {
      format: 'dosvit-legacy-mysql-catalog-review/v1',
      decision: 'approved-for-candidate-export',
      featureKey: 'budget-simulator',
      sourceVersion: '0.0.2-beta.4',
      sourceDatabase: connectionConfig.database,
      descriptorChecksum: inspection.descriptorChecksum,
      catalogChecksum: inspection.catalogChecksum,
      reviewedAt: '2026-08-01T10:00:00.000Z',
      reviewedBy: 'fictional migration reviewer',
      tables: [{ tableName: 'Iframe', disposition: 'source' }],
      relationOrientations: [],
    }
    const connection = new FakeMysqlConnection()
    await expect(
      collectLegacySourceCandidate({
        config: connectionConfig,
        ...unsafeSelected,
        municipalityId,
        municipalityKey,
        assignmentEvidence: budgetAssignmentEvidence,
        review,
        dependencies: { connectionFactory: async () => connection },
      }),
    ).rejects.toMatchObject({ code: 'MYSQL_QUERY_SPEC_UNSAFE' })
    expect(
      connection.streams.some((sql) => sql.includes('FROM `Iframe`')),
    ).toBe(false)
    expect(connection.statements.at(-1)).toBe('ROLLBACK')
    expect(connection.closed).toBe(true)
  })

  it('sanitizes connection failures without echoing connection values', async () => {
    const selected = budgetCollector()
    const failure = await inspectLegacySourceCatalog({
      config: connectionConfig,
      ...selected,
      dependencies: {
        connectionFactory: async () => {
          throw new Error(
            `failed ${connectionConfig.host} ${connectionConfig.database} ${connectionConfig.password}`,
          )
        },
      },
    }).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(LegacySourceCollectorError)
    expect(failure).toMatchObject({ code: 'MYSQL_CONNECT_FAILED' })
    expect((failure as Error).message).not.toContain(connectionConfig.host)
    expect((failure as Error).message).not.toContain(connectionConfig.database)
    expect((failure as Error).message).not.toContain(connectionConfig.password)
  })

  it('requires a DNS hostname when TLS identity verification is enabled', async () => {
    let factoryCalled = false
    await expect(
      inspectLegacySourceCatalog({
        config: {
          ...connectionConfig,
          host: '192.0.2.10',
          tls: { mode: 'verify-identity' },
        },
        ...budgetCollector(),
        dependencies: {
          connectionFactory: async () => {
            factoryCalled = true
            return new FakeMysqlConnection()
          },
        },
      }),
    ).rejects.toMatchObject({ code: 'MYSQL_CONNECTION_CONFIG_INVALID' })
    expect(factoryCalled).toBe(false)
  })

  it('keeps unproven relation-bearing features catalog-only after review', async () => {
    const selected = selectLegacySourceCollector('broadcasts', '0.0.4-beta.12')
    const inspection = await inspectLegacySourceCatalog({
      config: connectionConfig,
      ...selected,
      dependencies: {
        connectionFactory: async () => new FakeMysqlConnection(),
      },
    })
    const review: ReviewedCatalogManifest = {
      format: 'dosvit-legacy-mysql-catalog-review/v1',
      decision: 'approved-for-candidate-export',
      featureKey: 'broadcasts',
      sourceVersion: '0.0.4-beta.12',
      sourceDatabase: connectionConfig.database,
      descriptorChecksum: inspection.descriptorChecksum,
      catalogChecksum: inspection.catalogChecksum,
      reviewedAt: '2026-08-01T10:00:00.000Z',
      reviewedBy: 'fictional migration reviewer',
      tables: [{ tableName: 'Iframe', disposition: 'abandoned' }],
      relationOrientations: [],
    }
    await expect(
      collectLegacySourceCandidate({
        config: connectionConfig,
        ...selected,
        municipalityId,
        municipalityKey,
        assignmentEvidence: assignmentEvidenceFor(
          'broadcasts',
          '0.0.4-beta.12',
        ),
        review,
        dependencies: {
          connectionFactory: async () => new FakeMysqlConnection(),
        },
      }),
    ).rejects.toMatchObject({ code: 'MYSQL_FEATURE_CATALOG_ONLY' })
  })
})

describe('legacy object-storage coordinate contract', () => {
  it('accepts inventory coordinates and rejects embedded byte payloads', () => {
    const coordinate = {
      ownerKind: 'document',
      ownerId: 'fictional-document-1',
      field: 'attachment',
      storageKind: 's3-compatible',
      container: 'legacy-private',
      objectKey: 'fictional/attachment.pdf',
      byteSize: 123,
      sha256: 'a'.repeat(64),
      mediaType: 'application/pdf',
    } as const
    expect(parseLegacyObjectStorageCoordinate(coordinate)).toEqual(coordinate)
    expect(() =>
      parseLegacyObjectStorageCoordinate({
        ...coordinate,
        bytes: 'must-not-cross-the-collector-boundary',
      }),
    ).toThrow()

    const inventory = {
      format: 'dosvit-legacy-object-coordinate-inventory/v1',
      featureKey: 'documents',
      municipalityId: '018f7f4d-e5f8-7c7c-9f47-aec4f6aab001',
      sourceVersion: '0.1.1-beta.26',
      sourceDatabase: 'fictional_documents',
      capturedAt: '2026-08-01T10:00:00.000Z',
      objects: [coordinate],
      objectsChecksum: checksumJson([coordinate] as JsonValue),
    } as const
    expect(parseLegacyObjectStorageInventory(inventory)).toEqual(inventory)
    expect(() =>
      parseLegacyObjectStorageInventory({
        ...inventory,
        objectsChecksum: '0'.repeat(64),
      }),
    ).toThrowError(
      expect.objectContaining({
        code: 'MYSQL_OBJECT_INVENTORY_CHECKSUM_MISMATCH',
      }),
    )
  })
})
