export class InvestmentProjectsImportError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'InvestmentProjectsImportError'
    this.code = code
  }
}
