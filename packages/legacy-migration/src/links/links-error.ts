export class LinksImportError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'LinksImportError'
    this.code = code
  }
}
