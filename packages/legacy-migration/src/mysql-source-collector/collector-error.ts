export class LegacySourceCollectorError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'LegacySourceCollectorError'
    this.code = code
  }
}

export const collectorError = (code: string, message: string): never => {
  throw new LegacySourceCollectorError(code, message)
}

export const sanitizedCollectorError = (
  error: unknown,
  code: string,
  message: string,
): LegacySourceCollectorError =>
  error instanceof LegacySourceCollectorError
    ? error
    : new LegacySourceCollectorError(code, message)
