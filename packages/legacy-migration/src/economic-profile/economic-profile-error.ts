export class EconomicProfileImportError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'EconomicProfileImportError'
    this.code = code
  }
}
