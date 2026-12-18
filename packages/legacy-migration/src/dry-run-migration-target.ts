import type { JsonValue, MunicipalityMigrationTarget } from './migration-model'

/** Target controls that must remain unreachable in dry-run execution. */
export const dryRunOnlyMigrationControls: Pick<
  MunicipalityMigrationTarget<JsonValue>,
  'promoter' | 'staging'
> = {
  promoter: {
    promote: async () => {
      throw new Error('Dry-run migration must not promote staged records')
    },
  },
  staging: {
    stageBatch: async () => {
      throw new Error('Dry-run migration must not stage target records')
    },
    reset: async () => {
      throw new Error('Dry-run migration must not reset target staging')
    },
  },
}
