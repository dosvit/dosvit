import type { MigrationFailure, MigrationFailurePhase } from './migration-model'

export class MigrationOperationalError extends Error {
  readonly code: string

  constructor(code: string, safeMessage: string) {
    super(safeMessage)
    this.name = 'MigrationOperationalError'
    this.code = code
  }
}

export const describeMigrationFailure = (
  phase: MigrationFailurePhase,
  error: unknown,
): MigrationFailure => {
  if (error instanceof MigrationOperationalError) {
    return {
      phase,
      code: error.code,
      message: error.message,
    }
  }

  return {
    phase,
    code: 'UNEXPECTED_FAILURE',
    message: `Migration ${phase} phase failed`,
  }
}
