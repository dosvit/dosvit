import { Buffer } from 'node:buffer'

import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'
import {
  LegacySourceCollectorError,
  sanitizedCollectorError,
} from './collector-error'
import {
  type CandidateBuildContext,
  type CatalogInspection,
  type CollectorQuerySpec,
  type CollectorVersionDescriptor,
  defaultSourceCollectorLimits,
  type ExecutableCollectorPlan,
  type FeatureCollectorDescriptor,
  type LegacyMysqlConnectionConfig,
  type LegacyObjectStorageInventory,
  type MysqlCatalog,
  type MysqlCatalogColumn,
  type MysqlCatalogForeignKey,
  type MysqlCatalogIndex,
  type MysqlCatalogTable,
  type MysqlSessionMetadata,
  parseLegacyObjectStorageCoordinate,
  parseLegacyObjectStorageInventory,
  type QueryEvidence,
  type ReviewedCatalogManifest,
  type SourceCandidate,
  type SourceCollectorLimits,
} from './collector-model'
import { resolveCoreAssignmentEvidence } from './core-assignment-evidence'
import { isMysqlTlsServerName } from './mysql-tls-identity'
import {
  createMysql2SnapshotConnection,
  type MysqlQueryRow,
  type MysqlSnapshotConnection,
  type MysqlSnapshotConnectionFactory,
} from './mysql2-connection'

type CollectorEngineDependencies = {
  readonly connectionFactory?: MysqlSnapshotConnectionFactory | undefined
  readonly now?: (() => Date) | undefined
}

type CollectCatalogInput = {
  readonly connection: MysqlSnapshotConnection
  readonly database: string
  readonly limits: SourceCollectorLimits
}

type CatalogBudget = {
  rows: number
  bytes: number
}

const assertConnectionConfiguration = (
  config: LegacyMysqlConnectionConfig,
): void => {
  const hostValid =
    config.host.length > 0 &&
    config.host.length <= 253 &&
    /^[0-9A-Za-z.:[\]-]+$/u.test(config.host)
  const databaseValid =
    config.database.length > 0 &&
    config.database.length <= 64 &&
    /^[0-9A-Za-z_@$.-]+$/u.test(config.database)
  const tlsValid =
    (config.tls.mode === 'verify-identity' &&
      isMysqlTlsServerName(config.tls.serverName ?? config.host)) ||
    (config.tls.mode === 'disabled' &&
      (config.sshTunnel !== undefined ||
        ['127.0.0.1', '::1', 'localhost'].includes(config.host)))
  if (
    !hostValid ||
    !databaseValid ||
    !Number.isSafeInteger(config.port) ||
    config.port < 1 ||
    config.port > 65_535 ||
    config.user.length < 1 ||
    config.user.length > 128 ||
    config.password.length < 1 ||
    config.password.length > 4_096 ||
    !Number.isSafeInteger(config.connectTimeoutMs) ||
    config.connectTimeoutMs < 1 ||
    config.connectTimeoutMs > 60_000 ||
    !tlsValid ||
    (config.tls.mode === 'verify-identity' &&
      (config.tls.certificateAuthority?.length ?? 0) > 1024 * 1024)
  ) {
    fail(
      'MYSQL_CONNECTION_CONFIG_INVALID',
      'Legacy MySQL connection configuration is invalid',
    )
  }
}

const assertCollectorLimits = (limits: SourceCollectorLimits): void => {
  const values = [
    limits.queryTimeoutMs,
    limits.maxCatalogRows,
    limits.maxCatalogBytes,
    limits.maxRowsPerQuery,
    limits.maxTotalRows,
    limits.maxBytesPerRow,
    limits.maxTotalBytes,
  ]
  if (
    values.some((value) => !Number.isSafeInteger(value) || value < 1) ||
    limits.queryTimeoutMs > 300_000 ||
    limits.maxCatalogRows > 1_000_000 ||
    limits.maxCatalogBytes > 256 * 1024 * 1024 ||
    limits.maxRowsPerQuery > 1_000_000 ||
    limits.maxTotalRows > 10_000_000 ||
    limits.maxBytesPerRow > 16 * 1024 * 1024 ||
    limits.maxTotalBytes > 2 * 1024 * 1024 * 1024
  ) {
    fail(
      'MYSQL_COLLECTOR_LIMITS_INVALID',
      'Legacy MySQL collector limits are invalid or unbounded',
    )
  }
}

const fail = (code: string, message: string): never => {
  throw new LegacySourceCollectorError(code, message)
}

const asJsonValue = (input: unknown, path = 'value'): JsonValue => {
  if (
    input === null ||
    typeof input === 'string' ||
    typeof input === 'boolean'
  ) {
    return input
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) {
      fail('MYSQL_VALUE_NOT_JSON_SAFE', `${path} is not a finite number`)
    }
    return input
  }
  if (typeof input === 'bigint') return input.toString()
  if (Buffer.isBuffer(input) || ArrayBuffer.isView(input)) {
    fail(
      'MYSQL_BINARY_VALUE_FORBIDDEN',
      `${path} contains private bytes; collectors may read coordinates only`,
    )
  }
  if (Array.isArray(input)) {
    return input.map((value, index) => asJsonValue(value, `${path}[${index}]`))
  }
  if (typeof input === 'object') {
    return Object.fromEntries(
      Object.entries(input)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, value]) => [key, asJsonValue(value, `${path}.${key}`)]),
    )
  }
  return fail('MYSQL_VALUE_NOT_JSON_SAFE', `${path} is not JSON-safe`)
}

const normalizedRow = (row: MysqlQueryRow): Record<string, JsonValue> =>
  asJsonValue(row, 'row') as Record<string, JsonValue>

const rowBytes = (row: Record<string, JsonValue>): number =>
  Buffer.byteLength(JSON.stringify(row), 'utf8')

const requiredString = (
  row: Record<string, JsonValue>,
  key: string,
): string => {
  const value = row[key]
  if (typeof value !== 'string') {
    return fail('MYSQL_CATALOG_INVALID', `Catalog field ${key} is not a string`)
  }
  return value
}

const nullableString = (
  row: Record<string, JsonValue>,
  key: string,
): string | null => {
  const value = row[key]
  if (value === null) return null
  if (typeof value !== 'string') {
    return fail(
      'MYSQL_CATALOG_INVALID',
      `Catalog field ${key} is not nullable text`,
    )
  }
  return value
}

const requiredInteger = (
  row: Record<string, JsonValue>,
  key: string,
): number => {
  const value = row[key]
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^\d+$/u.test(value)
        ? Number(value)
        : Number.NaN
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    fail('MYSQL_CATALOG_INVALID', `Catalog field ${key} is not an integer`)
  }
  return parsed
}

const nullableInteger = (
  row: Record<string, JsonValue>,
  key: string,
): number | null => (row[key] === null ? null : requiredInteger(row, key))

const yesNo = (row: Record<string, JsonValue>, key: string): boolean => {
  const value = requiredString(row, key)
  if (value === 'YES') return true
  if (value === 'NO' || value === '') return false
  return fail('MYSQL_CATALOG_INVALID', `Catalog field ${key} is not YES/NO`)
}

const catalogSql = {
  tables: `SELECT TABLE_NAME AS tableName,
                  TABLE_TYPE AS tableType,
                  ENGINE AS engine,
                  TABLE_COLLATION AS tableCollation
             FROM information_schema.TABLES
            WHERE TABLE_SCHEMA = ?
            ORDER BY TABLE_NAME
            LIMIT ?`,
  columns: `SELECT TABLE_NAME AS tableName,
                   ORDINAL_POSITION AS ordinalPosition,
                   COLUMN_NAME AS columnName,
                   DATA_TYPE AS dataType,
                   COLUMN_TYPE AS columnType,
                   IS_NULLABLE AS isNullable,
                   COLUMN_DEFAULT AS columnDefault,
                   EXTRA AS extra,
                   CHARACTER_SET_NAME AS characterSetName,
                   COLLATION_NAME AS collationName
              FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = ?
             ORDER BY TABLE_NAME, ORDINAL_POSITION
             LIMIT ?`,
  indexes: `SELECT TABLE_NAME AS tableName,
                   INDEX_NAME AS indexName,
                   NON_UNIQUE AS nonUnique,
                   SEQ_IN_INDEX AS sequence,
                   COLUMN_NAME AS columnName,
                   COLLATION AS collation,
                   SUB_PART AS prefixLength,
                   NULLABLE AS isNullable,
                   INDEX_TYPE AS indexType
              FROM information_schema.STATISTICS
             WHERE TABLE_SCHEMA = ?
             ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX
             LIMIT ?`,
  foreignKeys: `SELECT k.CONSTRAINT_NAME AS constraintName,
                       k.TABLE_NAME AS tableName,
                       k.COLUMN_NAME AS columnName,
                       k.ORDINAL_POSITION AS ordinalPosition,
                       k.REFERENCED_TABLE_NAME AS referencedTableName,
                       k.REFERENCED_COLUMN_NAME AS referencedColumnName,
                       r.UPDATE_RULE AS updateRule,
                       r.DELETE_RULE AS deleteRule
                  FROM information_schema.KEY_COLUMN_USAGE k
                  JOIN information_schema.REFERENTIAL_CONSTRAINTS r
                    ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
                   AND r.CONSTRAINT_NAME = k.CONSTRAINT_NAME
                   AND r.TABLE_NAME = k.TABLE_NAME
                 WHERE k.TABLE_SCHEMA = ?
                   AND k.REFERENCED_TABLE_NAME IS NOT NULL
                 ORDER BY k.TABLE_NAME, k.CONSTRAINT_NAME, k.ORDINAL_POSITION
                 LIMIT ?`,
} as const

const collectCatalogRows = async (
  input: CollectCatalogInput,
  sql: string,
  budget: CatalogBudget,
): Promise<readonly Record<string, JsonValue>[]> => {
  const rows: Record<string, JsonValue>[] = []
  for await (const raw of input.connection.streamRows(
    sql,
    [input.database, input.limits.maxCatalogRows + 1],
    input.limits.queryTimeoutMs,
  )) {
    const row = normalizedRow(raw)
    const bytes = rowBytes(row)
    budget.rows += 1
    budget.bytes += bytes
    if (budget.rows > input.limits.maxCatalogRows) {
      fail('MYSQL_CATALOG_ROW_LIMIT', 'MySQL catalog exceeds its row limit')
    }
    if (budget.bytes > input.limits.maxCatalogBytes) {
      fail('MYSQL_CATALOG_BYTE_LIMIT', 'MySQL catalog exceeds its byte limit')
    }
    rows.push(row)
  }
  return rows
}

const toCatalogTable = (row: Record<string, JsonValue>): MysqlCatalogTable => ({
  tableName: requiredString(row, 'tableName'),
  tableType: requiredString(row, 'tableType'),
  engine: nullableString(row, 'engine'),
  tableCollation: nullableString(row, 'tableCollation'),
})

const toCatalogColumn = (
  row: Record<string, JsonValue>,
): MysqlCatalogColumn => ({
  tableName: requiredString(row, 'tableName'),
  ordinalPosition: requiredInteger(row, 'ordinalPosition'),
  columnName: requiredString(row, 'columnName'),
  dataType: requiredString(row, 'dataType'),
  columnType: requiredString(row, 'columnType'),
  nullable: yesNo(row, 'isNullable'),
  columnDefault: row.columnDefault ?? null,
  extra: requiredString(row, 'extra'),
  characterSetName: nullableString(row, 'characterSetName'),
  collationName: nullableString(row, 'collationName'),
})

const toCatalogIndex = (row: Record<string, JsonValue>): MysqlCatalogIndex => ({
  tableName: requiredString(row, 'tableName'),
  indexName: requiredString(row, 'indexName'),
  nonUnique: requiredInteger(row, 'nonUnique') === 1,
  sequence: requiredInteger(row, 'sequence'),
  columnName: nullableString(row, 'columnName'),
  collation: nullableString(row, 'collation'),
  prefixLength: nullableInteger(row, 'prefixLength'),
  nullable: yesNo(row, 'isNullable'),
  indexType: requiredString(row, 'indexType'),
})

const toCatalogForeignKey = (
  row: Record<string, JsonValue>,
): MysqlCatalogForeignKey => ({
  constraintName: requiredString(row, 'constraintName'),
  tableName: requiredString(row, 'tableName'),
  columnName: requiredString(row, 'columnName'),
  ordinalPosition: requiredInteger(row, 'ordinalPosition'),
  referencedTableName: requiredString(row, 'referencedTableName'),
  referencedColumnName: requiredString(row, 'referencedColumnName'),
  updateRule: requiredString(row, 'updateRule'),
  deleteRule: requiredString(row, 'deleteRule'),
})

const collectCatalog = async (
  input: CollectCatalogInput,
): Promise<MysqlCatalog> => {
  const budget: CatalogBudget = { rows: 0, bytes: 0 }
  const tables = await collectCatalogRows(input, catalogSql.tables, budget)
  const columns = await collectCatalogRows(input, catalogSql.columns, budget)
  const indexes = await collectCatalogRows(input, catalogSql.indexes, budget)
  const foreignKeys = await collectCatalogRows(
    input,
    catalogSql.foreignKeys,
    budget,
  )
  return {
    tables: tables.map(toCatalogTable),
    columns: columns.map(toCatalogColumn),
    indexes: indexes.map(toCatalogIndex),
    foreignKeys: foreignKeys.map(toCatalogForeignKey),
  }
}

const singleSessionRow = (
  rows: readonly MysqlQueryRow[],
): Record<string, JsonValue> => {
  const row = rows[0]
  if (rows.length !== 1 || !row) {
    return fail(
      'MYSQL_SESSION_METADATA_INVALID',
      'MySQL returned no session metadata',
    )
  }
  return normalizedRow(row)
}

const sessionMetadata = async (
  connection: MysqlSnapshotConnection,
  timeoutMs: number,
): Promise<MysqlSessionMetadata> => {
  const common = `SELECT VERSION() AS serverVersion,
                         @@session.time_zone AS sessionTimezone,
                         @@system_time_zone AS systemTimezone,
                         @@session.sql_mode AS sqlMode,
                         @@character_set_client AS characterSetClient,
                         @@character_set_connection AS characterSetConnection,
                         @@collation_connection AS collationConnection,`
  let row: Record<string, JsonValue>
  try {
    row = singleSessionRow(
      await connection.queryRows(
        `${common}
                @@session.transaction_isolation AS transactionIsolation,
                @@session.transaction_read_only AS transactionReadOnly`,
        [],
        timeoutMs,
      ),
    )
  } catch {
    row = singleSessionRow(
      await connection.queryRows(
        `${common}
                @@session.tx_isolation AS transactionIsolation,
                @@session.tx_read_only AS transactionReadOnly`,
        [],
        timeoutMs,
      ),
    )
  }
  const isolation = requiredString(row, 'transactionIsolation')
    .replaceAll('_', '-')
    .toUpperCase()
  const readOnly = row.transactionReadOnly
  if (isolation !== 'REPEATABLE-READ') {
    fail(
      'MYSQL_SNAPSHOT_ISOLATION_INVALID',
      'MySQL snapshot is not REPEATABLE READ',
    )
  }
  if (!(readOnly === 1 || readOnly === '1' || readOnly === true)) {
    fail('MYSQL_SNAPSHOT_NOT_READ_ONLY', 'MySQL snapshot is not read-only')
  }
  const timezone = requiredString(row, 'sessionTimezone')
  if (timezone !== '+00:00') {
    fail('MYSQL_SESSION_NOT_UTC', 'MySQL collector session is not UTC')
  }
  return {
    serverVersion: requiredString(row, 'serverVersion'),
    transactionIsolation: isolation,
    transactionReadOnly: true,
    sessionTimezone: timezone,
    systemTimezone: requiredString(row, 'systemTimezone'),
    sqlMode: requiredString(row, 'sqlMode'),
    characterSetClient: requiredString(row, 'characterSetClient'),
    characterSetConnection: requiredString(row, 'characterSetConnection'),
    collationConnection: requiredString(row, 'collationConnection'),
  }
}

const descriptorJson = (descriptor: CollectorVersionDescriptor): JsonValue =>
  ({
    sourceVersion: descriptor.sourceVersion,
    evidence: descriptor.evidence,
    plan:
      descriptor.plan.mode === 'catalog-only'
        ? descriptor.plan
        : {
            mode: descriptor.plan.mode,
            assemblerId: descriptor.plan.assemblerId,
            assemblerRevision: descriptor.plan.assemblerRevision,
            tables: descriptor.plan.tables,
            relations: descriptor.plan.relations,
            objectInventory: descriptor.plan.objectInventory,
            queries: descriptor.plan.queries,
          },
  }) as JsonValue

export const checksumCollectorVersionDescriptor = (
  descriptor: CollectorVersionDescriptor,
): string => checksumJson(descriptorJson(descriptor))

const sortedJsonChecksum = (values: readonly unknown[]): string =>
  checksumJson(
    [...values].sort((left, right) =>
      JSON.stringify(left).localeCompare(JSON.stringify(right)),
    ) as JsonValue,
  )

const assertReview = (input: {
  readonly inspection: CatalogInspection
  readonly review: ReviewedCatalogManifest
  readonly descriptor: CollectorVersionDescriptor
}): void => {
  const { inspection, review, descriptor } = input
  if (
    review.featureKey !== inspection.featureKey ||
    review.sourceVersion !== inspection.sourceVersion ||
    review.sourceDatabase !== inspection.sourceDatabase ||
    review.descriptorChecksum !== inspection.descriptorChecksum ||
    review.catalogChecksum !== inspection.catalogChecksum
  ) {
    fail(
      'MYSQL_CATALOG_REVIEW_MISMATCH',
      'Reviewed catalog manifest does not match this collector snapshot',
    )
  }
  const catalogTables = inspection.catalog.tables.map(
    ({ tableName }) => tableName,
  )
  const reviewedTables = review.tables.map(({ tableName }) => tableName)
  if (
    sortedJsonChecksum(catalogTables) !== sortedJsonChecksum(reviewedTables)
  ) {
    fail(
      'MYSQL_CATALOG_TABLE_REVIEW_INCOMPLETE',
      'Every observed table must have exactly one reviewed disposition',
    )
  }
  if (descriptor.plan.mode === 'catalog-only') return
  assertCandidateCatalog(inspection.catalog, descriptor.plan, review)
}

const assertCandidateCatalog = (
  catalog: MysqlCatalog,
  plan: ExecutableCollectorPlan,
  review: CandidateBuildContext['review'],
): void => {
  const reviewedSourceTables = review.tables
    .filter(({ disposition }) => disposition === 'source')
    .map(({ tableName }) => tableName)
  if (
    sortedJsonChecksum(reviewedSourceTables) !==
    sortedJsonChecksum(plan.tables.map(({ tableName }) => tableName))
  ) {
    fail(
      'MYSQL_SOURCE_TABLE_REVIEW_MISMATCH',
      'Reviewed source tables do not match the checked-in candidate plan',
    )
  }
  const reviewedRelations = review.relationOrientations.map((relation) => {
    const requirement = plan.relations.find(
      ({ relationTable }) => relationTable === relation.relationTable,
    )
    return requirement?.requiredColumnReferences
      ? {
          relationTable: relation.relationTable,
          columnReferences: [
            {
              column: relation.leftColumn,
              references: relation.leftReferences,
            },
            {
              column: relation.rightColumn,
              references: relation.rightReferences,
            },
          ].sort((left, right) => left.column.localeCompare(right.column)),
        }
      : {
          relationTable: relation.relationTable,
          columns: [relation.leftColumn, relation.rightColumn].sort(),
          references: [
            relation.leftReferences,
            relation.rightReferences,
          ].sort(),
        }
  })
  const requiredRelations = plan.relations.map((relation) =>
    relation.requiredColumnReferences
      ? {
          relationTable: relation.relationTable,
          columnReferences: relation.columns
            .map((column, index) => ({
              column,
              references: relation.requiredColumnReferences?.[index],
            }))
            .sort((left, right) => left.column.localeCompare(right.column)),
        }
      : {
          relationTable: relation.relationTable,
          columns: [...relation.columns].sort(),
          references: [...relation.references].sort(),
        },
  )
  if (
    sortedJsonChecksum(reviewedRelations) !==
    sortedJsonChecksum(requiredRelations)
  ) {
    fail(
      'MYSQL_RELATION_REVIEW_MISMATCH',
      'Reviewed relation endpoints do not match the checked-in candidate plan',
    )
  }

  const catalogTableByName = new Map(
    catalog.tables.map((table) => [table.tableName, table]),
  )
  const duplicateRequirements =
    new Set(plan.tables.map(({ tableName }) => tableName)).size !==
    plan.tables.length
  if (duplicateRequirements) {
    fail(
      'MYSQL_TABLE_REQUIREMENT_DUPLICATE',
      'Checked-in table requirements must be unique',
    )
  }
  for (const requirement of plan.tables) {
    const table = catalogTableByName.get(requirement.tableName)
    const columns = catalog.columns
      .filter(({ tableName }) => tableName === requirement.tableName)
      .map(({ columnName }) => columnName)
    if (
      table?.tableType !== 'BASE TABLE' ||
      sortedJsonChecksum(columns) !== sortedJsonChecksum(requirement.columns)
    ) {
      fail(
        'MYSQL_SOURCE_TABLE_SCHEMA_MISMATCH',
        'Observed source table columns do not match the checked-in plan',
      )
    }
  }

  for (const relation of review.relationOrientations) {
    const foreignKeys = catalog.foreignKeys.filter(
      ({ tableName }) => tableName === relation.relationTable,
    )
    if (foreignKeys.length === 0) continue
    const observed = foreignKeys.map((foreignKey) => ({
      column: foreignKey.columnName,
      references: `${foreignKey.referencedTableName}.${foreignKey.referencedColumnName}`,
    }))
    const approved = [
      {
        column: relation.leftColumn,
        references: relation.leftReferences,
      },
      {
        column: relation.rightColumn,
        references: relation.rightReferences,
      },
    ]
    if (sortedJsonChecksum(observed) !== sortedJsonChecksum(approved)) {
      fail(
        'MYSQL_RELATION_FOREIGN_KEY_MISMATCH',
        'Observed foreign keys disagree with reviewed relation orientation',
      )
    }
  }
}

const approvedObjectInventory = (input: {
  readonly plan: Extract<
    CollectorVersionDescriptor['plan'],
    { mode: 'candidate-export' }
  >
  readonly inventory?: LegacyObjectStorageInventory | undefined
  readonly review: ReviewedCatalogManifest
  readonly featureKey: string
  readonly sourceVersion: string
  readonly sourceDatabase: string
  readonly municipalityId: string
}): LegacyObjectStorageInventory | null => {
  if (input.plan.objectInventory === 'none') {
    if (input.inventory || input.review.approvedObjectInventoryChecksum) {
      fail(
        'MYSQL_OBJECT_INVENTORY_UNEXPECTED',
        'This collector plan does not accept an object inventory',
      )
    }
    return null
  }
  if (!input.inventory || !input.review.approvedObjectInventoryChecksum) {
    return fail(
      'MYSQL_OBJECT_INVENTORY_REQUIRED',
      'This collector plan requires an approved object-coordinate inventory',
    )
  }
  let inventory: LegacyObjectStorageInventory
  try {
    inventory = parseLegacyObjectStorageInventory(input.inventory)
  } catch (error) {
    if (error instanceof LegacySourceCollectorError) throw error
    return fail(
      'MYSQL_OBJECT_INVENTORY_INVALID',
      'Object-coordinate inventory is invalid',
    )
  }
  if (
    inventory.featureKey !== input.featureKey ||
    inventory.sourceVersion !== input.sourceVersion ||
    inventory.sourceDatabase !== input.sourceDatabase ||
    inventory.municipalityId !== input.municipalityId ||
    inventory.objectsChecksum !== input.review.approvedObjectInventoryChecksum
  ) {
    return fail(
      'MYSQL_OBJECT_INVENTORY_REVIEW_MISMATCH',
      'Object-coordinate inventory does not match the approved source scope',
    )
  }
  return inventory
}

const assertQuerySpec = (
  query: CollectorQuerySpec,
  limits: SourceCollectorLimits,
): void => {
  const sql = query.sql.trim()
  if (
    !/^[a-z][a-z0-9-]{0,119}$/u.test(query.key) ||
    sql.length > 20_000 ||
    query.parameters.length > 100 ||
    (sql.match(/\?/gu)?.length ?? 0) !== query.parameters.length + 1 ||
    !/^SELECT\b/iu.test(sql) ||
    !/\bORDER\s+BY\b/iu.test(sql) ||
    !/\bLIMIT\s+\?$/iu.test(sql) ||
    /;|--|#|\/\*/u.test(sql)
  ) {
    fail(
      'MYSQL_QUERY_SPEC_UNSAFE',
      'Checked-in query is not a bounded deterministic SELECT',
    )
  }
  if (
    !Number.isSafeInteger(query.maxRows) ||
    query.maxRows < 1 ||
    query.maxRows > limits.maxRowsPerQuery
  ) {
    fail(
      'MYSQL_QUERY_SPEC_LIMIT_INVALID',
      'Checked-in query has an invalid row cap',
    )
  }
}

const collectQuery = async (input: {
  readonly connection: MysqlSnapshotConnection
  readonly query: CollectorQuerySpec
  readonly limits: SourceCollectorLimits
  readonly totals: { rows: number; bytes: number }
}): Promise<{
  readonly rows: readonly Record<string, JsonValue>[]
  readonly evidence: QueryEvidence
}> => {
  assertQuerySpec(input.query, input.limits)
  const rows: Record<string, JsonValue>[] = []
  let bytes = 0
  for await (const raw of input.connection.streamRows(
    input.query.sql,
    [...input.query.parameters, input.query.maxRows + 1],
    input.limits.queryTimeoutMs,
  )) {
    let row = normalizedRow(raw)
    if (input.query.resultKind === 'object-coordinates') {
      row = parseLegacyObjectStorageCoordinate(row) as Record<string, JsonValue>
    }
    const size = rowBytes(row)
    if (size > input.limits.maxBytesPerRow) {
      fail(
        'MYSQL_QUERY_ROW_BYTE_LIMIT',
        'MySQL query returned an oversized row',
      )
    }
    rows.push(row)
    bytes += size
    input.totals.rows += 1
    input.totals.bytes += size
    if (rows.length > input.query.maxRows) {
      fail('MYSQL_QUERY_ROW_LIMIT', 'MySQL query exceeds its row cap')
    }
    if (input.totals.rows > input.limits.maxTotalRows) {
      fail('MYSQL_TOTAL_ROW_LIMIT', 'Collector exceeds its total row cap')
    }
    if (input.totals.bytes > input.limits.maxTotalBytes) {
      fail('MYSQL_TOTAL_BYTE_LIMIT', 'Collector exceeds its total byte cap')
    }
  }
  return {
    rows,
    evidence: {
      key: input.query.key,
      rowCount: rows.length,
      byteCount: bytes,
      rowsChecksum: checksumJson(rows as JsonValue),
    },
  }
}

type SnapshotContext = {
  readonly connection: MysqlSnapshotConnection
  readonly capturedAt: string
  readonly session: MysqlSessionMetadata
  readonly catalog: MysqlCatalog
  readonly catalogChecksum: string
}

const runSnapshot = async <Result>(input: {
  readonly config: LegacyMysqlConnectionConfig
  readonly limits: SourceCollectorLimits
  readonly dependencies: CollectorEngineDependencies
  readonly operation: (context: SnapshotContext) => Promise<Result>
}): Promise<Result> => {
  assertConnectionConfiguration(input.config)
  assertCollectorLimits(input.limits)
  const factory =
    input.dependencies.connectionFactory ?? createMysql2SnapshotConnection
  let connection: MysqlSnapshotConnection
  try {
    connection = await factory(input.config)
  } catch (error) {
    throw sanitizedCollectorError(
      error,
      'MYSQL_CONNECT_FAILED',
      'Legacy MySQL connection failed without exposing connection details',
    )
  }

  let transactionStarted = false
  let result: Result | undefined
  let hasResult = false
  let failure: LegacySourceCollectorError | undefined
  try {
    await connection.queryRows(
      `SET SESSION time_zone = '+00:00'`,
      [],
      input.limits.queryTimeoutMs,
    )
    await connection.queryRows(
      'SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ',
      [],
      input.limits.queryTimeoutMs,
    )
    await connection.queryRows(
      'SET SESSION TRANSACTION READ ONLY',
      [],
      input.limits.queryTimeoutMs,
    )
    await connection.queryRows(
      'START TRANSACTION WITH CONSISTENT SNAPSHOT',
      [],
      input.limits.queryTimeoutMs,
    )
    transactionStarted = true
    const session = await sessionMetadata(
      connection,
      input.limits.queryTimeoutMs,
    )
    const capturedAt = (input.dependencies.now?.() ?? new Date()).toISOString()
    const catalog = await collectCatalog({
      connection,
      database: input.config.database,
      limits: input.limits,
    })
    const catalogChecksum = checksumJson(catalog as JsonValue)
    result = await input.operation({
      connection,
      capturedAt,
      session,
      catalog,
      catalogChecksum,
    })
    hasResult = true
    const finalCatalog = await collectCatalog({
      connection,
      database: input.config.database,
      limits: input.limits,
    })
    if (checksumJson(finalCatalog as JsonValue) !== catalogChecksum) {
      fail(
        'MYSQL_CATALOG_DRIFT',
        'MySQL catalog changed while the snapshot was being collected',
      )
    }
  } catch (error) {
    failure = sanitizedCollectorError(
      error,
      'MYSQL_SNAPSHOT_FAILED',
      'Legacy MySQL snapshot failed without exposing query or row details',
    )
  }
  if (transactionStarted) {
    try {
      await connection.queryRows('ROLLBACK', [], input.limits.queryTimeoutMs)
    } catch (error) {
      failure ??= sanitizedCollectorError(
        error,
        'MYSQL_ROLLBACK_FAILED',
        'Legacy MySQL snapshot rollback failed safely',
      )
    }
  }
  try {
    await connection.close()
  } catch (error) {
    failure ??= sanitizedCollectorError(
      error,
      'MYSQL_CLOSE_FAILED',
      'Legacy MySQL connection did not close cleanly',
    )
  }
  if (failure) throw failure
  if (!hasResult) {
    return fail(
      'MYSQL_SNAPSHOT_EMPTY',
      'Legacy MySQL snapshot returned no result',
    )
  }
  return result as Result
}

const inspectionFor = (input: {
  readonly feature: FeatureCollectorDescriptor
  readonly descriptor: CollectorVersionDescriptor
  readonly config: LegacyMysqlConnectionConfig
  readonly context: SnapshotContext
}): CatalogInspection => ({
  format: 'dosvit-legacy-mysql-catalog-candidate/v1',
  featureKey: input.feature.featureKey,
  sourceVersion: input.descriptor.sourceVersion,
  sourceDatabase: input.config.database,
  capturedAt: input.context.capturedAt,
  descriptorChecksum: checksumCollectorVersionDescriptor(input.descriptor),
  catalogChecksum: input.context.catalogChecksum,
  sourceEvidence: input.descriptor.evidence,
  session: input.context.session,
  catalog: input.context.catalog,
})

export const inspectLegacySourceCatalog = async (input: {
  readonly config: LegacyMysqlConnectionConfig
  readonly feature: FeatureCollectorDescriptor
  readonly descriptor: CollectorVersionDescriptor
  readonly limits?: SourceCollectorLimits | undefined
  readonly dependencies?: CollectorEngineDependencies | undefined
}): Promise<CatalogInspection> =>
  runSnapshot({
    config: input.config,
    limits: input.limits ?? defaultSourceCollectorLimits,
    dependencies: input.dependencies ?? {},
    operation: async (context) =>
      inspectionFor({
        feature: input.feature,
        descriptor: input.descriptor,
        config: input.config,
        context,
      }),
  })

export const collectLegacySourceCandidate = async (input: {
  readonly config: LegacyMysqlConnectionConfig
  readonly feature: FeatureCollectorDescriptor
  readonly descriptor: CollectorVersionDescriptor
  readonly municipalityId: string
  readonly municipalityKey: string
  readonly assignmentEvidence: unknown
  readonly review: ReviewedCatalogManifest
  readonly objectInventory?: LegacyObjectStorageInventory | undefined
  readonly limits?: SourceCollectorLimits | undefined
  readonly dependencies?: CollectorEngineDependencies | undefined
}): Promise<SourceCandidate> => {
  const coreAssignment = resolveCoreAssignmentEvidence({
    evidence: input.assignmentEvidence,
    municipalityId: input.municipalityId,
    municipalityKey: input.municipalityKey,
    featureKey: input.feature.featureKey,
    sourceVersion: input.descriptor.sourceVersion,
    sourceDatabase: input.config.database,
  })
  return runSnapshot({
    config: input.config,
    limits: input.limits ?? defaultSourceCollectorLimits,
    dependencies: input.dependencies ?? {},
    operation: async (context) => {
      const inspection = inspectionFor({
        feature: input.feature,
        descriptor: input.descriptor,
        config: input.config,
        context,
      })
      assertReview({
        inspection,
        review: input.review,
        descriptor: input.descriptor,
      })
      const plan = input.descriptor.plan
      if (plan.mode === 'catalog-only') {
        return fail(
          'MYSQL_FEATURE_CATALOG_ONLY',
          `Feature ${input.feature.featureKey} requires additional reviewed physical mapping evidence`,
        )
      }
      const objectInventory = approvedObjectInventory({
        plan,
        inventory: input.objectInventory,
        review: input.review,
        featureKey: input.feature.featureKey,
        sourceVersion: input.descriptor.sourceVersion,
        sourceDatabase: input.config.database,
        municipalityId: input.municipalityId,
      })
      const assembled = await assembleCandidate({
        plan,
        context,
        feature: input.feature,
        config: input.config,
        sourceVersion: input.descriptor.sourceVersion,
        municipalityId: input.municipalityId,
        featureAssignment: coreAssignment.assignment.active
          ? 'active'
          : 'inactive',
        review: input.review,
        objectInventory,
        limits: input.limits ?? defaultSourceCollectorLimits,
      })
      return {
        inspection,
        coreAssignmentEvidenceChecksum: coreAssignment.evidenceChecksum,
        coreExportChecksum: coreAssignment.coreExportChecksum,
        ...assembled,
      }
    },
  })
}

const assembleCandidate = async (input: {
  readonly plan: ExecutableCollectorPlan
  readonly context: SnapshotContext
  readonly feature: FeatureCollectorDescriptor
  readonly config: LegacyMysqlConnectionConfig
  readonly sourceVersion: string
  readonly municipalityId: string
  readonly featureAssignment: CandidateBuildContext['featureAssignment']
  readonly review: CandidateBuildContext['review']
  readonly objectInventory: LegacyObjectStorageInventory | null
  readonly limits: SourceCollectorLimits
}) => {
  const { context, plan } = input
  const totals = { rows: 0, bytes: 0 }
  const rows: Record<string, readonly Record<string, JsonValue>[]> = {}
  const queryEvidence: QueryEvidence[] = []
  if (
    new Set(plan.queries.map(({ key }) => key)).size !== plan.queries.length
  ) {
    fail(
      'MYSQL_QUERY_SPEC_DUPLICATE',
      'Checked-in collector query keys must be unique',
    )
  }
  for (const query of plan.queries) {
    const collected = await collectQuery({
      connection: context.connection,
      query,
      limits: input.limits,
      totals,
    })
    rows[query.key] = collected.rows
    queryEvidence.push(collected.evidence)
  }
  const candidate = plan.buildCandidate({
    municipalityId: input.municipalityId,
    featureAssignment: input.featureAssignment,
    sourceDatabase: input.config.database,
    sourceVersion: input.sourceVersion,
    capturedAt: context.capturedAt,
    catalog: context.catalog,
    session: context.session,
    review: input.review,
    objectInventory: input.objectInventory,
    rows,
    queryEvidence,
  })
  const candidateJson = `${JSON.stringify(candidate, null, 2)}\n`
  try {
    const { rawChecksum, source } =
      input.feature.parseCandidateJson(candidateJson)
    return { candidateJson, rawChecksum, source, queryEvidence }
  } catch {
    return fail(
      'MYSQL_CANDIDATE_SOURCE_INVALID',
      `Collected ${input.feature.featureKey} candidate failed its existing source parser`,
    )
  }
}

/** Uses the checked-in plan only where the live catalog proves its physical layout. */
export const collectAssignedSourceJson = async (input: {
  readonly config: LegacyMysqlConnectionConfig
  readonly feature: FeatureCollectorDescriptor
  readonly descriptor: CollectorVersionDescriptor
  readonly municipalityId: string
  readonly featureAssignment: CandidateBuildContext['featureAssignment']
  readonly dependencies?: CollectorEngineDependencies | undefined
}): Promise<string | undefined> => {
  const { config, descriptor, feature } = input
  const plan = descriptor.plan
  if (plan.mode !== 'candidate-export' || plan.objectInventory !== 'none')
    return undefined
  const result = await runSnapshot({
    config,
    limits: defaultSourceCollectorLimits,
    dependencies: input.dependencies ?? {},
    operation: async (context) => {
      const sourceTables = new Set(
        plan.tables.map(({ tableName }) => tableName),
      )
      const tables: ReviewedCatalogManifest['tables'][number][] = []
      for (const { tableName } of context.catalog.tables) {
        if (sourceTables.has(tableName))
          tables.push({ tableName, disposition: 'source' })
        else if (tableName === '_RelayId')
          tables.push({ tableName, disposition: 'prisma-internal' })
        else if (/^___/u.test(tableName))
          tables.push({ tableName, disposition: 'abandoned' })
        else return null
      }
      const relationOrientations: ReviewedCatalogManifest['relationOrientations'][number][] =
        []
      for (const { relationTable, columns } of plan.relations) {
        const [leftColumn, rightColumn] = columns
        const references = new Map(
          context.catalog.foreignKeys
            .filter(({ tableName }) => tableName === relationTable)
            .map((item) => [
              item.columnName,
              `${item.referencedTableName}.${item.referencedColumnName}`,
            ]),
        )
        const leftReferences = references.get(leftColumn)
        const rightReferences = references.get(rightColumn)
        if (!leftReferences || !rightReferences) return null
        relationOrientations.push({
          relationTable,
          leftColumn,
          rightColumn,
          leftReferences,
          rightReferences,
        })
      }
      const review = { tables, relationOrientations }
      try {
        assertCandidateCatalog(context.catalog, plan, review)
      } catch (error) {
        if (
          error instanceof LegacySourceCollectorError &&
          [
            'MYSQL_SOURCE_TABLE_SCHEMA_MISMATCH',
            'MYSQL_RELATION_REVIEW_MISMATCH',
            'MYSQL_RELATION_FOREIGN_KEY_MISMATCH',
          ].includes(error.code)
        )
          return null
        throw error
      }
      return await assembleCandidate({
        ...input,
        context,
        plan,
        feature,
        config,
        sourceVersion: descriptor.sourceVersion,
        review,
        objectInventory: null,
        limits: defaultSourceCollectorLimits,
      })
    },
  })
  return result?.candidateJson
}
