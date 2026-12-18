export class BudgetSimulatorImportError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'BudgetSimulatorImportError'
    this.code = code
  }
}
