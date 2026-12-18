export class CoreShellImportError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'CoreShellImportError'
    this.code = code
  }
}
