import { createReadStream } from 'node:fs'
import { lstat, open, rename, rm } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import type { LegacyMysqlConnectionConfig } from '../mysql-source-collector/collector-model'
import type { MysqlSnapshotConnection } from '../mysql-source-collector/mysql2-connection'
import {
  queryTimeoutMs,
  quoteIdentifier,
  withMysqlSnapshot,
} from './mysql-snapshot'
import { snapshotColumns, snapshotFileRelations } from './snapshot-columns'
import { snapshotRelations } from './snapshot-relations'
import {
  type FeaturePlan,
  type NamedSourceObject,
  objectCoordinateKey,
  objectCoordinateSchema,
  TransferError,
} from './transfer-model'

const privateTable =
  /^(?:_?(?:users?(?:user)?|admins?|actorMappings?|passwordResets?|bankIds?|attachedAccounts?|oauthTokens?|sessions?))(?:s?_.*|$)/iu
const isPrivateTable = (table: string, feature?: FeaturePlan['feature']) =>
  privateTable.test(table) && !(feature === 'documents' && table === 'Session')
const privateColumn =
  /^(?:password.*|.*secret.*|.*token.*|.*(?:private|signing|api|access)key|email(?:Address)?|phones?|firstName|lastName|middleName|fullName|displayName|birthDate|passport.*|taxpayer.*|inn|iptax|ipAddress|userId|userTemp|resumeText)$/iu
const binaryType =
  /^(?:bit|(?:tiny|medium|long)?blob|(?:var)?binary|geometry|point|linestring|polygon|multipoint|multilinestring|multipolygon|geometrycollection)$/iu
const normalizedName = (name: string): string => name.replaceAll('_', '')
const maximumSnapshotBytes = 512 * 1024 * 1024
const fileBatchSize = 500

type ManualSnapshot = NonNullable<FeaturePlan['snapshot']>
type SnapshotPlan = {
  tables: (ManualSnapshot['tables'][number] & { linkedThrough?: string[] })[]
  excludedTables: string[]
}

const readPhysicalColumns = (
  connection: MysqlSnapshotConnection,
  database: string,
) =>
  connection.queryRows(
    `SELECT c.TABLE_NAME AS tableName, c.COLUMN_NAME AS columnName,
            c.DATA_TYPE AS dataType, t.ENGINE AS engine
       FROM information_schema.COLUMNS c
       JOIN information_schema.TABLES t
         ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME
      WHERE c.TABLE_SCHEMA = ?`,
    [database],
    queryTimeoutMs,
  )

const discoverProjection = (
  metadata: Awaited<ReturnType<typeof readPhysicalColumns>>,
  feature: FeaturePlan['feature'],
): SnapshotPlan => {
  const policy = snapshotColumns[feature]
  const byTable = new Map<string, (typeof metadata)[number][]>()
  for (const column of metadata) {
    if (typeof column.tableName !== 'string')
      throw new TransferError('MySQL returned an invalid table name')
    const entries = byTable.get(column.tableName)
    if (entries) entries.push(column)
    else byTable.set(column.tableName, [column])
  }
  const tables: SnapshotPlan['tables'] = []
  const excludedTables: string[] = []
  for (const [table, entries] of byTable) {
    const approved = Object.hasOwn(policy, table)
      ? policy[table]?.split(' ')
      : undefined
    const columns =
      approved?.filter((column) =>
        entries.some(
          ({ columnName, dataType, engine }) =>
            columnName === column &&
            typeof dataType === 'string' &&
            !binaryType.test(dataType) &&
            engine === 'InnoDB',
        ),
      ) ?? []
    if (
      isPrivateTable(table, feature) ||
      !columns.length ||
      (table.startsWith('_') && columns.length !== 2)
    ) {
      excludedTables.push(table)
      continue
    }
    const orderBy = columns.includes('id')
      ? ['id']
      : columns.includes('nodeId') && columns.includes('position')
        ? ['nodeId', 'position']
        : columns
    tables.push({ table, columns, orderBy, attachments: [] })
  }
  const files = tables.find(
    ({ table, columns }) =>
      table === 'File' && columns.includes('id') && columns.includes('path'),
  )
  if (files) {
    const relations = new Set(snapshotFileRelations[feature]?.split(' '))
    const linkedThrough = tables
      .filter(({ table }) => relations.has(table))
      .map(({ table }) => table)
    if (linkedThrough.length) {
      files.linkedThrough = linkedThrough
      files.attachments.push({
        ownerIdColumn: 'id',
        objectKeyColumn: 'path',
        storageArea: feature,
      })
    } else {
      tables.splice(tables.indexOf(files), 1)
      excludedTables.push(files.table)
    }
  }
  tables.sort(
    (left, right) =>
      Number(Boolean(left.linkedThrough)) -
        Number(Boolean(right.linkedThrough)) ||
      left.table.localeCompare(right.table),
  )
  excludedTables.sort()
  return { tables, excludedTables }
}

const validateProjection = (
  metadata: Awaited<ReturnType<typeof readPhysicalColumns>>,
  plan: SnapshotPlan,
  feature?: FeaturePlan['feature'],
): void => {
  const actualTables = new Set(metadata.map(({ tableName }) => tableName))
  const classifiedTables = new Set([
    ...plan.tables.map(({ table }) => table),
    ...plan.excludedTables,
  ])
  if (
    classifiedTables.size !== plan.tables.length + plan.excludedTables.length ||
    actualTables.size !== classifiedTables.size ||
    [...actualTables].some(
      (table) => typeof table !== 'string' || !classifiedTables.has(table),
    )
  ) {
    throw new TransferError(
      'The MySQL snapshot must classify every physical table exactly once',
    )
  }
  for (const table of plan.tables) {
    const columns = new Set(table.columns)
    if (
      isPrivateTable(table.table, feature) ||
      columns.size !== table.columns.length ||
      table.orderBy.some((name) => !columns.has(name)) ||
      (table.includeIds && !columns.has(table.includeIds.column))
    ) {
      throw new TransferError(
        'Snapshot projection has a private table, duplicate columns, or an unselected ordering column',
      )
    }
    for (const name of columns) {
      const column = metadata.find(
        ({ tableName, columnName }) =>
          tableName === table.table && columnName === name,
      )
      if (
        column?.engine !== 'InnoDB' ||
        typeof column.dataType !== 'string' ||
        binaryType.test(column.dataType) ||
        (privateColumn.test(normalizedName(name)) &&
          !(
            table.table.endsWith('Restrictions') &&
            column.dataType === 'tinyint'
          ))
      ) {
        throw new TransferError(
          'Snapshot projection contains a private, unsupported, or unavailable column',
        )
      }
    }
    if (
      table.attachments.some(
        ({ ownerIdColumn, objectKeyColumn }) =>
          !columns.has(ownerIdColumn) || !columns.has(objectKeyColumn),
      )
    ) {
      throw new TransferError(
        'An attachment mapping points to an unselected column',
      )
    }
  }
}

export const writeRelationalSnapshot = async (
  config: LegacyMysqlConnectionConfig,
  projection: SnapshotPlan | FeaturePlan['feature'],
  path: string,
): Promise<NamedSourceObject[]> => {
  const coordinates = new Map<string, NamedSourceObject>()
  let readingTable: string | undefined
  await withMysqlSnapshot(
    { ...config, jsonStrings: true },
    async (connection) => {
      const feature = typeof projection === 'string' ? projection : undefined
      const metadata = await readPhysicalColumns(connection, config.database)
      const plan =
        typeof projection === 'string'
          ? discoverProjection(metadata, projection)
          : projection
      validateProjection(metadata, plan, feature)
      const foreignKeys = plan.tables.some(({ table }) => table.startsWith('_'))
        ? await connection.queryRows(
            `SELECT TABLE_NAME AS tableName, COLUMN_NAME AS columnName,
                    REFERENCED_TABLE_NAME AS model,
                    REFERENCED_COLUMN_NAME AS field
               FROM information_schema.KEY_COLUMN_USAGE
              WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_SCHEMA = ?`,
            [config.database, config.database],
            queryTimeoutMs,
          )
        : []
      const fileRelations = new Map<
        string,
        {
          owner: string
          columns: ('A' | 'B')[]
          edges: (readonly [string, string])[]
        }
      >()
      if (typeof projection === 'string') {
        const definitions = snapshotRelations[projection]
        for (const fileTable of plan.tables) {
          for (const table of fileTable.linkedThrough ?? []) {
            const endpoints = definitions?.[table]
            const owner = endpoints
              ?.find((name) => name.split('.')[0] !== 'File')
              ?.split('.')[0]
            if (!owner)
              throw new TransferError(`No file owner is mapped for ${table}`)
            const fileKey = foreignKeys.find(
              (key) =>
                key.tableName === table &&
                key.model === 'File' &&
                key.field === 'id',
            )
            const column = fileKey?.columnName
            fileRelations.set(table, {
              owner,
              columns: column === 'A' || column === 'B' ? [column] : ['A', 'B'],
              edges: [],
            })
          }
        }
      }
      const ownerIds = new Map(
        [...fileRelations.values()].map(({ owner }) => [
          owner,
          new Set<string>(),
        ]),
      )
      const file = await open(path, 'wx', 0o600)
      let byteSize = 0
      const writeLine = async (value: unknown): Promise<void> => {
        const line = `${JSON.stringify(value)}\n`
        byteSize += Buffer.byteLength(line)
        if (byteSize > maximumSnapshotBytes)
          throw new TransferError('Feature snapshot exceeds the byte limit')
        await file.writeFile(line)
      }
      try {
        await writeLine({
          format: 'dosvit-legacy-table-snapshot/v1',
          database: config.database,
          excludedTables: plan.excludedTables,
        })
        for (const table of plan.tables) {
          readingTable = table.table
          await writeLine({
            table: table.table,
            columns: table.columns,
            jsonColumns: metadata
              .filter(
                ({ tableName, columnName, dataType }) =>
                  tableName === table.table &&
                  typeof columnName === 'string' &&
                  table.columns.includes(columnName) &&
                  dataType === 'json',
              )
              .map(({ columnName }) => columnName),
            foreignKeys: foreignKeys
              .filter(({ tableName }) => tableName === table.table)
              .map(({ columnName, model, field }) => ({
                columnName,
                model,
                field,
              })),
            attachments: table.attachments,
            ...(table.linkedThrough
              ? { linkedThrough: table.linkedThrough }
              : {}),
            ...(table.includeIds
              ? { filteredBy: table.includeIds.column }
              : {}),
          })
          const columns = table.columns.map(quoteIdentifier).join(', ')
          const order = table.orderBy.map(quoteIdentifier).join(', ')
          const ids = table.includeIds
          let batches: (readonly unknown[])[] = ids?.values.length
            ? [[ids.values]]
            : [[]]
          let where = ids
            ? ids.values.length
              ? ` WHERE ${quoteIdentifier(ids.column)} IN (?)`
              : ' WHERE FALSE'
            : ''
          if (table.linkedThrough) {
            const linkedIds = new Set<string>()
            for (const { owner, columns, edges } of fileRelations.values()) {
              for (const [a, b] of edges) {
                if (columns.includes('A') && ownerIds.get(owner)?.has(b))
                  linkedIds.add(a)
                if (columns.includes('B') && ownerIds.get(owner)?.has(a))
                  linkedIds.add(b)
              }
            }
            const orderedIds = [...linkedIds].sort()
            batches = []
            where = ' WHERE `id` IN (?)'
            for (
              let start = 0;
              start < orderedIds.length;
              start += fileBatchSize
            ) {
              batches.push([orderedIds.slice(start, start + fileBatchSize)])
            }
          }
          const sql = `SELECT ${columns} FROM ${quoteIdentifier(table.table)}${where} ORDER BY ${order}`
          const relation = fileRelations.get(table.table)
          const owners = ownerIds.get(table.table)
          let rowCount = 0
          for (const parameters of batches) {
            for await (const row of connection.streamRows(
              sql,
              parameters,
              queryTimeoutMs,
            )) {
              if (
                relation &&
                typeof row.A === 'string' &&
                typeof row.B === 'string'
              ) {
                relation.edges.push([row.A, row.B])
              }
              if (owners && typeof row.id === 'string') owners.add(row.id)
              const attachments = table.attachments.flatMap(
                ({ ownerIdColumn, objectKeyColumn, storageArea }) => {
                  const objectKey = row[objectKeyColumn]
                  if (
                    objectKey == null ||
                    (typeof projection === 'string' &&
                      typeof objectKey === 'string' &&
                      (objectKey === '' || objectKey.startsWith('tmp/')))
                  )
                    return []
                  const ownerId = row[ownerIdColumn]
                  if (
                    !(
                      typeof ownerId === 'string' || typeof ownerId === 'number'
                    ) ||
                    ownerId === ''
                  ) {
                    throw new TransferError(
                      'An attachment row lacks its legacy owner ID',
                    )
                  }
                  const coordinate = objectCoordinateSchema.parse({
                    storageArea,
                    objectKey,
                  })
                  const key = objectCoordinateKey(coordinate)
                  const filename =
                    typeof row.filename === 'string' && row.filename.trim()
                      ? row.filename
                      : coordinates.get(key)?.filename
                  coordinates.set(
                    key,
                    filename ? { ...coordinate, filename } : coordinate,
                  )
                  return [
                    {
                      ownerId: String(ownerId),
                      field: objectKeyColumn,
                      ...coordinate,
                    },
                  ]
                },
              )
              await writeLine({
                row,
                ...(attachments.length ? { attachments } : {}),
              })
              rowCount += 1
            }
          }
          await writeLine({ rowCount })
          readingTable = undefined
        }
        validateProjection(
          await readPhysicalColumns(connection, config.database),
          plan,
          feature,
        )
      } finally {
        await file.close()
      }
    },
  ).catch((error: unknown) => {
    if (readingTable && error instanceof TransferError)
      throw new TransferError(`${error.message} Table ${readingTable}.`, {
        cause: error,
      })
    throw error
  })
  return [...coordinates.values()]
}

export const captureSnapshot = async (
  capture: (path: string) => Promise<NamedSourceObject[]>,
  partialPath: string,
  completedPath: string,
  previousObjectsPath: string,
): Promise<NamedSourceObject[]> => {
  const exists = (path: string) =>
    lstat(path).then(
      () => true,
      (error: unknown) => {
        if (
          error instanceof Error &&
          'code' in error &&
          error.code === 'ENOENT'
        )
          return false
        throw error
      },
    )
  if (await exists(completedPath)) return readSnapshotCoordinates(completedPath)
  if ((await exists(partialPath)) && (await exists(previousObjectsPath))) {
    // Older exports opened the objects directory only after a successful capture.
    const coordinates = await readSnapshotCoordinates(partialPath)
    await rename(partialPath, completedPath)
    return coordinates
  }
  await rm(partialPath, { force: true })
  const coordinates = await capture(partialPath)
  await rename(partialPath, completedPath)
  return coordinates
}

export const readSnapshotCoordinates = async (
  path: string,
): Promise<NamedSourceObject[]> => {
  const coordinates = new Map<string, NamedSourceObject>()
  const lines = createInterface({
    input: createReadStream(path),
    crlfDelay: Infinity,
  })
  let tableRows: number | undefined
  let hasHeader = false
  for await (const line of lines) {
    const entry = JSON.parse(line) as {
      format?: string
      table?: string
      row?: Record<string, unknown>
      attachments?: NamedSourceObject[]
      rowCount?: number
    }
    if (!hasHeader) {
      hasHeader = entry.format === 'dosvit-legacy-table-snapshot/v1'
      if (hasHeader) continue
      throw new TransferError('Saved snapshot has an invalid header')
    }
    if (entry.table && tableRows === undefined) {
      tableRows = 0
    } else if (entry.row && tableRows !== undefined) {
      tableRows += 1
      for (const attachment of entry.attachments ?? []) {
        const coordinate = objectCoordinateSchema.strip().parse(attachment)
        const key = objectCoordinateKey(coordinate)
        const filename =
          typeof entry.row.filename === 'string' && entry.row.filename.trim()
            ? entry.row.filename
            : coordinates.get(key)?.filename
        coordinates.set(
          key,
          filename ? { ...coordinate, filename } : coordinate,
        )
      }
    } else if (tableRows !== undefined && entry.rowCount === tableRows) {
      tableRows = undefined
    } else {
      throw new TransferError('Saved snapshot has an incomplete table')
    }
  }
  if (!hasHeader || tableRows !== undefined)
    throw new TransferError('Saved snapshot is incomplete')
  return [...coordinates.values()]
}
