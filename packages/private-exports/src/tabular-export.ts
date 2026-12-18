import ExcelJS from 'exceljs'

import type {
  PrivateExportColumn,
  PrivateExportFormat,
  PrivateExportRequest,
  PrivateExportRow,
  PrivateExportValue,
} from './types'

export const PRIVATE_EXPORT_MAX_ROWS = 10_000
export const PRIVATE_EXPORT_MAX_BYTES = 10 * 1_024 * 1_024
const maximumColumns = 64
const maximumCellCharacters = 32_767
const maximumInputCharacters = 5_000_000

export type PrivateExportErrorCode =
  | 'BYTE_LIMIT_EXCEEDED'
  | 'CELL_LIMIT_EXCEEDED'
  | 'INVALID_COLUMNS'
  | 'INVALID_FILENAME'
  | 'ROW_LIMIT_EXCEEDED'

export class PrivateExportError extends Error {
  constructor(
    readonly code: PrivateExportErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'PrivateExportError'
  }
}

const replaceInvalidXmlControls = (rawValue: string): string =>
  [...rawValue]
    .map((character) => {
      const codePoint = character.codePointAt(0) ?? 0
      return codePoint <= 0x08 ||
        codePoint === 0x0b ||
        codePoint === 0x0c ||
        (codePoint >= 0x0e && codePoint <= 0x1f) ||
        codePoint === 0x7f
        ? '\uFFFD'
        : character
    })
    .join('')

export const neutralizeSpreadsheetFormula = (rawValue: string): string => {
  const value = replaceInvalidXmlControls(rawValue)
  const firstVisible = value.trimStart().at(0)
  return firstVisible && ['=', '+', '-', '@'].includes(firstVisible)
    ? `'${value}`
    : value.startsWith('\t') || value.startsWith('\r') || value.startsWith('\n')
      ? `'${value}`
      : value
}

export const normalizePrivateExportFilenameBase = (value: string): string => {
  const normalized = value
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/gu, '-')
    .replace(/[^A-Za-z0-9_-]+/gu, '-')
    .replace(/-{2,}/gu, '-')
    .replace(/^-|-$/gu, '')
    .toLowerCase()
  if (normalized.length === 0 || normalized.length > 120) {
    throw new PrivateExportError(
      'INVALID_FILENAME',
      'Export filename must produce a safe ASCII base of at most 120 characters.',
    )
  }
  return normalized
}

const normalizeSheetName = (value: string): string => {
  const normalized = replaceInvalidXmlControls(value)
    .replace(/[\\/*?:[\]]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
  return normalized.slice(0, 31) || 'Експорт'
}

const assertColumns = (columns: readonly PrivateExportColumn[]): void => {
  const keys = columns.map(({ key }) => key)
  const headers = columns.map(({ header }) => header.trim())
  if (
    columns.length === 0 ||
    columns.length > maximumColumns ||
    new Set(keys).size !== keys.length ||
    keys.some((key) => !/^[a-z][a-zA-Z0-9_]{0,63}$/u.test(key)) ||
    headers.some((header) => header.length === 0 || header.length > 300)
  ) {
    throw new PrivateExportError(
      'INVALID_COLUMNS',
      `Export must define one to ${maximumColumns} unique safe columns.`,
    )
  }
}

const serializeValue = (value: PrivateExportValue | undefined): string => {
  const safe =
    value === null || value === undefined
      ? ''
      : typeof value === 'boolean'
        ? value
          ? 'Так'
          : 'Ні'
        : typeof value === 'string'
          ? neutralizeSpreadsheetFormula(value)
          : String(value)
  if (safe.length > maximumCellCharacters) {
    throw new PrivateExportError(
      'CELL_LIMIT_EXCEEDED',
      `Export cell exceeds ${maximumCellCharacters} characters.`,
    )
  }
  return safe
}

const normalizeRows = (
  columns: readonly PrivateExportColumn[],
  rows: readonly PrivateExportRow[],
): readonly (readonly string[])[] => {
  let characterCount = 0
  return rows.map((row) =>
    columns.map(({ key }) => {
      const value = serializeValue(row[key])
      characterCount += value.length
      if (characterCount > maximumInputCharacters) {
        throw new PrivateExportError(
          'BYTE_LIMIT_EXCEEDED',
          'Export input exceeds the bounded in-memory character limit.',
        )
      }
      return value
    }),
  )
}

const assertByteLimit = (bytes: Uint8Array, maximumBytes: number): void => {
  if (bytes.byteLength > maximumBytes) {
    throw new PrivateExportError(
      'BYTE_LIMIT_EXCEEDED',
      `Export exceeds the ${maximumBytes}-byte output limit.`,
    )
  }
}

const encodeCsv = (
  columns: readonly PrivateExportColumn[],
  rows: readonly (readonly string[])[],
): Uint8Array => {
  const quote = (value: string): string => `"${value.replaceAll('"', '""')}"`
  const lines = [
    columns.map(({ header }) => quote(serializeValue(header.trim()))).join(','),
    ...rows.map((row) => row.map(quote).join(',')),
  ]
  return new TextEncoder().encode(`\uFEFF${lines.join('\r\n')}\r\n`)
}

const encodeXlsx = async (
  columns: readonly PrivateExportColumn[],
  rows: readonly (readonly string[])[],
  sheetName: string,
  generatedAt: Date,
): Promise<Uint8Array> => {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'DOSVIT'
  workbook.created = generatedAt
  workbook.modified = generatedAt
  const worksheet = workbook.addWorksheet(normalizeSheetName(sheetName), {
    views: [{ state: 'frozen', ySplit: 1 }],
  })
  worksheet.columns = columns.map((column) => ({
    key: column.key,
    header: serializeValue(column.header.trim()),
    width: Math.min(60, Math.max(10, column.width ?? 20)),
  }))
  for (const row of rows) {
    worksheet.addRow(row)
  }
  worksheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, rows.length + 1), column: columns.length },
  }
  const header = worksheet.getRow(1)
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  header.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF293241' },
  }
  header.alignment = { vertical: 'middle', wrapText: true }
  header.height = 24
  for (const row of worksheet.getRows(2, rows.length) ?? []) {
    row.alignment = { vertical: 'top', wrapText: true }
  }
  const buffer = await workbook.xlsx.writeBuffer({
    useSharedStrings: true,
    useStyles: true,
  })
  return new Uint8Array(buffer)
}

export type EncodedPrivateExport = {
  readonly bytes: Uint8Array
  readonly filename: string
  readonly format: PrivateExportFormat
  readonly mediaType: string
  readonly rowCount: number
}

export const encodePrivateTabularExport = async (
  input: PrivateExportRequest,
  limits: {
    readonly maxBytes?: number
    readonly maxRows?: number
  } = {},
): Promise<EncodedPrivateExport> => {
  const maxRows = limits.maxRows ?? PRIVATE_EXPORT_MAX_ROWS
  const maxBytes = limits.maxBytes ?? PRIVATE_EXPORT_MAX_BYTES
  if (
    !Number.isInteger(maxRows) ||
    maxRows < 1 ||
    input.rows.length > maxRows
  ) {
    throw new PrivateExportError(
      'ROW_LIMIT_EXCEEDED',
      `Export is limited to ${maxRows} rows.`,
    )
  }
  if (!Number.isInteger(maxBytes) || maxBytes < 1) {
    throw new PrivateExportError(
      'BYTE_LIMIT_EXCEEDED',
      'Export byte limit must be a positive integer.',
    )
  }
  assertColumns(input.columns)
  const filenameBase = normalizePrivateExportFilenameBase(input.filenameBase)
  const rows = normalizeRows(input.columns, input.rows)
  const bytes =
    input.format === 'csv'
      ? encodeCsv(input.columns, rows)
      : await encodeXlsx(
          input.columns,
          rows,
          input.sheetName,
          input.generatedAt,
        )
  assertByteLimit(bytes, maxBytes)
  return {
    bytes,
    filename: `${filenameBase}.${input.format}`,
    format: input.format,
    mediaType:
      input.format === 'csv'
        ? 'text/csv'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    rowCount: input.rows.length,
  }
}
