import { MigrationOperationalError } from '../migration-error'

export class PublicDiscussionsImportError extends MigrationOperationalError {
  constructor(code: string, message: string) {
    super(code, message)
    this.name = 'PublicDiscussionsImportError'
  }
}
