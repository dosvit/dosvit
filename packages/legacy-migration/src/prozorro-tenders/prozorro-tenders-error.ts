export class ProzorroTendersImportError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'ProzorroTendersImportError'
    this.code = code
  }
}
