import { MigrationOperationalError } from '../migration-error'

export class AppealsImportError extends MigrationOperationalError {
  constructor(code: string, safeMessage: string) {
    super(code, safeMessage)
    this.name = 'AppealsImportError'
  }
}
