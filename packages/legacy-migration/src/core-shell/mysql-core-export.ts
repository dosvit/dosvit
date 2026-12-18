/**
 * Restricted reader for the mysqldump format used by the Core inventory.
 *
 * This is intentionally not a general SQL parser. It reads only INSERT rows
 * from eight named tables and materializes only an explicit column allowlist.
 * Signing keys, analytics values, contacts, addresses, and person names are
 * skipped while scanning and can never enter the returned object or an error.
 */

import { z } from 'zod'

import type { JsonValue } from '../migration-model'
import { CoreShellImportError } from './core-shell-error'
import type {
  LegacyCoreDistrict,
  LegacyCoreExport,
  LegacyCoreModule,
  LegacyCoreModuleLink,
  LegacyCoreMunicipality,
  LegacyCoreRegion,
  LegacyCoreSetting,
  LegacyCoreTerritorialUnit,
} from './core-shell-model'

type SqlScalar = string | null
type SelectedRow = Readonly<Record<string, SqlScalar>>

const selectedColumnsByTable = {
  municipalities: new Set([
    'id',
    'name',
    'alias',
    'domains',
    'administrative_center_id',
    'region_id',
    'logo',
    'share_image',
    'meta_title',
    'meta_description',
    'created_at',
    'updated_at',
    'deleted_at',
  ]),
  settings: new Set(['id', 'name', 'key', 'value', 'municipality_id']),
  modules: new Set(['id', 'version', 'name']),
  module_municipality: new Set([
    'id',
    'module_id',
    'municipality_id',
    'status',
    'created_at',
    'updated_at',
    'favourite',
    'deleted_at',
    'slug',
  ]),
  regions: new Set(['id', 'name', 'created_at', 'updated_at']),
  settlement_types: new Set(['id', 'name', 'created_at', 'updated_at']),
  territorial_districts: new Set([
    'id',
    'name',
    'region_id',
    'created_at',
    'updated_at',
  ]),
  territorial_units: new Set([
    'id',
    'name',
    'slug',
    'district_id',
    'type_id',
    'municipality_id',
    'area',
    'population',
    'created_at',
    'updated_at',
  ]),
} as const

type SelectedTable = keyof typeof selectedColumnsByTable

const requiredTables = new Set<SelectedTable>(
  Object.keys(selectedColumnsByTable) as SelectedTable[],
)

const insertHeaderPattern =
  /INSERT\s+INTO\s+`([^`]+)`\s+\(([^)]+)\)\s+VALUES\s*/g

const rowIdSchema = z.string().regex(/^\d+$/)
const timestampSchema = z.string().min(1).nullable()
const moduleStatusSchema = z.enum([
  'active',
  'inactive',
  'fallback',
  'suspended',
  'installing',
])
const jsonValueSchema = z.json()

const fail = (code: string, table: string): never => {
  throw new CoreShellImportError(
    code,
    `Legacy Core export is not compatible with the allowlisted ${table} reader`,
  )
}

const decodeMysqlEscape = (escaped: string): string => {
  switch (escaped) {
    case '0':
      return '\0'
    case 'b':
      return '\b'
    case 'n':
      return '\n'
    case 'r':
      return '\r'
    case 't':
      return '\t'
    case 'Z':
      return '\u001a'
    default:
      return escaped
  }
}

const skipWhitespace = (sql: string, start: number): number => {
  let cursor = start
  while (cursor < sql.length && /\s/.test(sql[cursor] ?? '')) {
    cursor += 1
  }
  return cursor
}

const readSqlScalar = (
  sql: string,
  start: number,
  capture: boolean,
  table: string,
): { readonly value: SqlScalar; readonly cursor: number } => {
  let cursor = skipWhitespace(sql, start)
  if (sql[cursor] !== "'") {
    const tokenStart = cursor
    while (cursor < sql.length && sql[cursor] !== ',' && sql[cursor] !== ')') {
      cursor += 1
    }
    const token = sql.slice(tokenStart, cursor).trim()
    if (token.length === 0) {
      return fail('CORE_SQL_EMPTY_LITERAL', table)
    }
    return {
      value: capture ? (token.toUpperCase() === 'NULL' ? null : token) : null,
      cursor,
    }
  }

  cursor += 1
  let value = ''
  while (cursor < sql.length) {
    const character = sql[cursor]
    if (character === "'") {
      if (sql[cursor + 1] === "'") {
        if (capture) {
          value += "'"
        }
        cursor += 2
        continue
      }
      return { value: capture ? value : null, cursor: cursor + 1 }
    }
    if (character === '\\') {
      const escaped = sql[cursor + 1]
      if (escaped === undefined) {
        return fail('CORE_SQL_UNTERMINATED_ESCAPE', table)
      }
      if (capture) {
        value += decodeMysqlEscape(escaped)
      }
      cursor += 2
      continue
    }
    if (capture) {
      value += character
    }
    cursor += 1
  }
  return fail('CORE_SQL_UNTERMINATED_STRING', table)
}

const parseInsertRows = (
  sql: string,
  start: number,
  table: SelectedTable,
  columns: readonly string[],
): { readonly rows: readonly SelectedRow[]; readonly cursor: number } => {
  const selectedColumns = selectedColumnsByTable[table]
  const rows: SelectedRow[] = []
  let cursor = start

  while (cursor < sql.length) {
    cursor = skipWhitespace(sql, cursor)
    if (sql[cursor] === ';') {
      return { rows, cursor: cursor + 1 }
    }
    if (sql[cursor] === ',') {
      cursor = skipWhitespace(sql, cursor + 1)
    }
    if (sql[cursor] !== '(') {
      return fail('CORE_SQL_EXPECTED_ROW', table)
    }
    cursor += 1

    const selected: Record<string, SqlScalar> = {}
    for (const [columnIndex, column] of columns.entries()) {
      const parsed = readSqlScalar(
        sql,
        cursor,
        selectedColumns.has(column),
        table,
      )
      if (selectedColumns.has(column)) {
        selected[column] = parsed.value
      }
      cursor = skipWhitespace(sql, parsed.cursor)

      const isLastColumn = columnIndex === columns.length - 1
      if (!isLastColumn && sql[cursor] !== ',') {
        return fail('CORE_SQL_COLUMN_COUNT_MISMATCH', table)
      }
      if (!isLastColumn) {
        cursor += 1
      }
    }

    cursor = skipWhitespace(sql, cursor)
    if (sql[cursor] !== ')') {
      return fail('CORE_SQL_COLUMN_COUNT_MISMATCH', table)
    }
    rows.push(selected)
    cursor += 1
  }
  return fail('CORE_SQL_UNTERMINATED_INSERT', table)
}

const readSelectedRows = (
  sql: string,
): Readonly<Record<SelectedTable, readonly SelectedRow[]>> => {
  const rowsByTable = Object.fromEntries(
    [...requiredTables].map((table) => [table, [] as SelectedRow[]]),
  ) as Record<SelectedTable, SelectedRow[]>
  const observedTables = new Set<SelectedTable>()

  insertHeaderPattern.lastIndex = 0
  let match = insertHeaderPattern.exec(sql)
  while (match) {
    const rawTable = match[1]
    if (rawTable && requiredTables.has(rawTable as SelectedTable)) {
      const table = rawTable as SelectedTable
      const columns = (match[2] ?? '')
        .split(',')
        .map((column) => column.trim().replace(/^`|`$/g, ''))
      const missingColumn = [...selectedColumnsByTable[table]].find(
        (column) => !columns.includes(column),
      )
      if (missingColumn) {
        fail('CORE_SQL_REQUIRED_COLUMN_MISSING', table)
      }

      const parsed = parseInsertRows(
        sql,
        insertHeaderPattern.lastIndex,
        table,
        columns,
      )
      rowsByTable[table].push(...parsed.rows)
      observedTables.add(table)
      insertHeaderPattern.lastIndex = parsed.cursor
    }
    match = insertHeaderPattern.exec(sql)
  }

  const missingTable = [...requiredTables].find(
    (table) => !observedTables.has(table),
  )
  if (missingTable) {
    fail('CORE_SQL_REQUIRED_TABLE_MISSING', missingTable)
  }
  return rowsByTable
}

const required = (row: SelectedRow, column: string, table: string): string => {
  const value = row[column]
  if (value === null || value === undefined || value.length === 0) {
    return fail('CORE_SQL_REQUIRED_VALUE_MISSING', table)
  }
  return value
}

const optional = (row: SelectedRow, column: string): string | null =>
  row[column] ?? null

const parseLegacyId = (
  row: SelectedRow,
  column: string,
  table: string,
): string => {
  const result = rowIdSchema.safeParse(required(row, column, table))
  return result.success ? result.data : fail('CORE_SQL_INVALID_ID', table)
}

const parseOptionalLegacyId = (
  row: SelectedRow,
  column: string,
  table: string,
): string | null => {
  const value = optional(row, column)
  if (value === null) {
    return null
  }
  const result = rowIdSchema.safeParse(value)
  return result.success ? result.data : fail('CORE_SQL_INVALID_ID', table)
}

const parseTimestamp = (
  row: SelectedRow,
  column: string,
  table: string,
): string | null => {
  const result = timestampSchema.safeParse(optional(row, column))
  return result.success
    ? result.data
    : fail('CORE_SQL_INVALID_TIMESTAMP', table)
}

const parseJson = (value: string, table: string): JsonValue => {
  try {
    const result = jsonValueSchema.safeParse(JSON.parse(value))
    return result.success ? result.data : fail('CORE_SQL_INVALID_JSON', table)
  } catch {
    return fail('CORE_SQL_INVALID_JSON', table)
  }
}

const parseDomains = (row: SelectedRow): readonly string[] => {
  const value = optional(row, 'domains')
  if (value === null) {
    return []
  }
  const result = z
    .array(z.string())
    .safeParse(parseJson(value, 'municipalities'))
  return result.success
    ? result.data
    : fail('CORE_SQL_INVALID_DOMAINS', 'municipalities')
}

const parseNullableNumber = (
  row: SelectedRow,
  column: string,
  table: string,
): number | null => {
  const value = optional(row, column)
  if (value === null) {
    return null
  }
  const parsed = Number(value)
  return Number.isFinite(parsed)
    ? parsed
    : fail('CORE_SQL_INVALID_NUMBER', table)
}

const parseMunicipality = (row: SelectedRow): LegacyCoreMunicipality => ({
  legacyId: parseLegacyId(row, 'id', 'municipalities'),
  name: required(row, 'name', 'municipalities'),
  key: required(row, 'alias', 'municipalities'),
  domains: parseDomains(row),
  regionLegacyId: parseLegacyId(row, 'region_id', 'municipalities'),
  administrativeCenterLegacyId: parseOptionalLegacyId(
    row,
    'administrative_center_id',
    'municipalities',
  ),
  logoSourcePath: optional(row, 'logo'),
  shareImageSourcePath: optional(row, 'share_image'),
  metaTitle: optional(row, 'meta_title'),
  metaDescription: optional(row, 'meta_description'),
  createdAt: parseTimestamp(row, 'created_at', 'municipalities'),
  updatedAt: parseTimestamp(row, 'updated_at', 'municipalities'),
  deletedAt: parseTimestamp(row, 'deleted_at', 'municipalities'),
})

const parseSetting = (row: SelectedRow): LegacyCoreSetting => {
  const value = optional(row, 'value')
  return {
    legacyId: parseLegacyId(row, 'id', 'settings'),
    municipalityLegacyId: parseLegacyId(row, 'municipality_id', 'settings'),
    name: required(row, 'name', 'settings'),
    key: required(row, 'key', 'settings'),
    value: value === null ? null : parseJson(value, 'settings'),
  }
}

const parseModule = (row: SelectedRow): LegacyCoreModule => ({
  legacyId: parseLegacyId(row, 'id', 'modules'),
  name: required(row, 'name', 'modules'),
  version: required(row, 'version', 'modules'),
})

const parseModuleLink = (row: SelectedRow): LegacyCoreModuleLink => {
  const status = moduleStatusSchema.safeParse(
    required(row, 'status', 'module_municipality'),
  )
  const favourite = required(row, 'favourite', 'module_municipality')
  if (!status.success || (favourite !== '0' && favourite !== '1')) {
    return fail('CORE_SQL_INVALID_MODULE_LINK', 'module_municipality')
  }
  return {
    legacyId: parseLegacyId(row, 'id', 'module_municipality'),
    moduleLegacyId: parseLegacyId(row, 'module_id', 'module_municipality'),
    municipalityLegacyId: parseLegacyId(
      row,
      'municipality_id',
      'module_municipality',
    ),
    status: status.data,
    favourite: favourite === '1',
    slug: required(row, 'slug', 'module_municipality'),
    createdAt: parseTimestamp(row, 'created_at', 'module_municipality'),
    updatedAt: parseTimestamp(row, 'updated_at', 'module_municipality'),
    deletedAt: parseTimestamp(row, 'deleted_at', 'module_municipality'),
  }
}

const parseRegion = (
  row: SelectedRow,
  table: 'regions' | 'settlement_types',
): LegacyCoreRegion => ({
  legacyId: parseLegacyId(row, 'id', table),
  name: required(row, 'name', table),
  createdAt: parseTimestamp(row, 'created_at', table),
  updatedAt: parseTimestamp(row, 'updated_at', table),
})

const parseDistrict = (row: SelectedRow): LegacyCoreDistrict => ({
  legacyId: parseLegacyId(row, 'id', 'territorial_districts'),
  name: required(row, 'name', 'territorial_districts'),
  regionLegacyId: parseLegacyId(row, 'region_id', 'territorial_districts'),
  createdAt: parseTimestamp(row, 'created_at', 'territorial_districts'),
  updatedAt: parseTimestamp(row, 'updated_at', 'territorial_districts'),
})

const parseTerritorialUnit = (row: SelectedRow): LegacyCoreTerritorialUnit => ({
  legacyId: parseLegacyId(row, 'id', 'territorial_units'),
  municipalityLegacyId: parseLegacyId(
    row,
    'municipality_id',
    'territorial_units',
  ),
  districtLegacyId: parseLegacyId(row, 'district_id', 'territorial_units'),
  settlementTypeLegacyId: parseLegacyId(row, 'type_id', 'territorial_units'),
  name: required(row, 'name', 'territorial_units'),
  legacySlug: required(row, 'slug', 'territorial_units'),
  areaSquareKilometers: parseNullableNumber(row, 'area', 'territorial_units'),
  population: parseNullableNumber(row, 'population', 'territorial_units'),
  createdAt: parseTimestamp(row, 'created_at', 'territorial_units'),
  updatedAt: parseTimestamp(row, 'updated_at', 'territorial_units'),
})

export const parseMysqlCoreExport = (sql: string): LegacyCoreExport => {
  const rows = readSelectedRows(sql)
  return {
    municipalities: rows.municipalities.map(parseMunicipality),
    settings: rows.settings.map(parseSetting),
    modules: rows.modules.map(parseModule),
    moduleLinks: rows.module_municipality.map(parseModuleLink),
    regions: rows.regions.map((row) => parseRegion(row, 'regions')),
    settlementTypes: rows.settlement_types.map((row) =>
      parseRegion(row, 'settlement_types'),
    ),
    districts: rows.territorial_districts.map(parseDistrict),
    territorialUnits: rows.territorial_units.map(parseTerritorialUnit),
  }
}
