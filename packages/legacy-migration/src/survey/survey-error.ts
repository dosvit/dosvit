export class SurveyImportError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'SurveyImportError'
    this.code = code
  }
}
