export class LandingImportError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'LandingImportError'
    this.code = code
  }
}
