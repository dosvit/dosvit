export class BroadcastsImportError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'BroadcastsImportError'
    this.code = code
  }
}
