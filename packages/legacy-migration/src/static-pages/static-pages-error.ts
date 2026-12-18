export class StaticPagesImportError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'StaticPagesImportError'
  }
}
