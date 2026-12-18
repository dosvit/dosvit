export class CalendarImportError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'CalendarImportError'
    this.code = code
  }
}
