export class ServicesImportError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'ServicesImportError'
    this.code = code
  }
}
