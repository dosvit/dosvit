import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'

import {
  encodePrivateTabularExport,
  neutralizeSpreadsheetFormula,
  normalizePrivateExportFilenameBase,
  type PrivateExportError,
} from './tabular-export'

const columns = [
  { key: 'name', header: 'Ім’я', width: 24 },
  { key: 'value', header: 'Значення', width: 32 },
] as const
const generatedAt = new Date('2026-08-01T12:00:00.000Z')

describe('private tabular exports', () => {
  it.each(['=1+1', ' +SUM(A1:A2)', '-2+3', '@command', '\t=1+1'])(
    'neutralizes spreadsheet formula input %s',
    (value) => {
      expect(neutralizeSpreadsheetFormula(value)).toBe(`'${value}`)
    },
  )

  it('creates a BOM-prefixed, fully quoted CSV with neutralized cells', async () => {
    const result = await encodePrivateTabularExport({
      columns,
      filenameBase: '../Appeals 2026/08/01',
      format: 'csv',
      generatedAt,
      rows: [{ name: 'Олена', value: '=HYPERLINK("bad")' }],
      sheetName: 'Звернення',
    })

    expect(result.filename).toBe('appeals-2026-08-01.csv')
    expect([...result.bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    expect(new TextDecoder().decode(result.bytes)).toBe(
      '"Ім’я","Значення"\r\n"Олена","\'=HYPERLINK(""bad"")"\r\n',
    )
  })

  it('preserves trusted numeric values while neutralizing formula-like headers', async () => {
    const result = await encodePrivateTabularExport({
      columns: [{ key: 'amount', header: '=Amount' }],
      filenameBase: 'amounts',
      format: 'csv',
      generatedAt,
      rows: [{ amount: -42 }],
      sheetName: 'Amounts',
    })

    expect(new TextDecoder().decode(result.bytes)).toBe(
      '"\'=Amount"\r\n"-42"\r\n',
    )
  })

  it('creates an XLSX whose untrusted values are plain strings', async () => {
    const result = await encodePrivateTabularExport({
      columns,
      filenameBase: 'petition-42-signers',
      format: 'xlsx',
      generatedAt,
      rows: [{ name: 'Тест', value: '=1+1' }],
      sheetName: 'Підписанти / тест',
    })
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(
      result.bytes as unknown as Parameters<typeof workbook.xlsx.load>[0],
    )
    const worksheet = workbook.worksheets[0]
    expect(worksheet?.name).toBe('Підписанти тест')
    expect(worksheet?.getCell('B2').value).toBe("'=1+1")
    expect(worksheet?.getCell('B2').formula).toBeUndefined()
  })

  it('rejects unsafe empty names and bounded rows/bytes', async () => {
    expect(() => normalizePrivateExportFilenameBase('../../')).toThrow(
      expect.objectContaining<Partial<PrivateExportError>>({
        code: 'INVALID_FILENAME',
      }),
    )
    await expect(
      encodePrivateTabularExport(
        {
          columns,
          filenameBase: 'bounded',
          format: 'csv',
          generatedAt,
          rows: [
            { name: 'A', value: 'B' },
            { name: 'C', value: 'D' },
          ],
          sheetName: 'Bounded',
        },
        { maxRows: 1 },
      ),
    ).rejects.toMatchObject({ code: 'ROW_LIMIT_EXCEEDED' })
    await expect(
      encodePrivateTabularExport(
        {
          columns,
          filenameBase: 'bounded',
          format: 'csv',
          generatedAt,
          rows: [{ name: 'A', value: 'B' }],
          sheetName: 'Bounded',
        },
        { maxBytes: 8 },
      ),
    ).rejects.toMatchObject({ code: 'BYTE_LIMIT_EXCEEDED' })
  })
})
