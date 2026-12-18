import { MigrationOperationalError } from '../migration-error'

export class PetitionsImportError extends MigrationOperationalError {
  constructor(code: string, safeMessage: string) {
    super(code, safeMessage)
    this.name = 'PetitionsImportError'
  }
}
