export class NewsImportError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'NewsImportError'
    this.code = code
  }
}
