export class GenderEqualityImportError extends Error {
  override readonly name = 'GenderEqualityImportError'

  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}
