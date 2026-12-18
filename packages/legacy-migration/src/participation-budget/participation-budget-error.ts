export class ParticipationBudgetImportError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'ParticipationBudgetImportError'
    this.code = code
  }
}
