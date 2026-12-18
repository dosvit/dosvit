export type PrivateExportFormat = 'csv' | 'xlsx'
export type PrivateExportValue = string | number | boolean | null
export type PrivateExportRow = Readonly<
  Record<string, PrivateExportValue | undefined>
>

export type PrivateExportColumn = {
  readonly key: string
  readonly header: string
  readonly width?: number
}

export type PrivateExportRequest = {
  readonly columns: readonly PrivateExportColumn[]
  readonly filenameBase: string
  readonly format: PrivateExportFormat
  readonly generatedAt: Date
  readonly rows: readonly PrivateExportRow[]
  readonly sheetName: string
}

export type PrivateExportDownload = {
  readonly objectId: string
  readonly url: string
  readonly filename: string
  readonly mediaType: string
  readonly expiresAt: string
  readonly sizeBytes: number
}

export type PrivateExportWriter = {
  readonly create: (
    input: PrivateExportRequest,
  ) => Promise<PrivateExportDownload>
}
