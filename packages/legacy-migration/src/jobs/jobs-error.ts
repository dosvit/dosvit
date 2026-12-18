export class JobsImportError extends Error {
  override readonly name = 'JobsImportError'

  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}
