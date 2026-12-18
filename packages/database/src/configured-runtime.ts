import { loadLocalDatabaseConfig } from './local-database-config'
import { createLocalMunicipalityDatabaseRuntime } from './local-runtime'
import { createProductionMunicipalityDatabaseRuntime } from './production-runtime'
import type {
  DatabaseOperationObserver,
  MunicipalityDatabaseRuntime,
  TenantDatabaseRoute,
} from './runtime'

export const createConfiguredMunicipalityDatabaseRuntime = (options: {
  readonly applicationName: string
  readonly environment?: Readonly<Record<string, string | undefined>>
  readonly onPoolError?: (
    error: Error,
    route: TenantDatabaseRoute | null,
  ) => void
  readonly observer?: DatabaseOperationObserver
}): MunicipalityDatabaseRuntime => {
  const environment = options.environment ?? process.env
  const mode = environment.DOSVIT_DATABASE_RUNTIME?.trim() || 'local'

  if (mode === 'production') {
    return createProductionMunicipalityDatabaseRuntime({
      ...options,
      environment,
    })
  }
  if (mode === 'local') {
    return createLocalMunicipalityDatabaseRuntime({
      applicationName: options.applicationName,
      config: loadLocalDatabaseConfig({ ...environment }),
      environment,
      ...(options.onPoolError ? { onPoolError: options.onPoolError } : {}),
      ...(options.observer ? { observer: options.observer } : {}),
    })
  }

  throw new Error('DOSVIT_DATABASE_RUNTIME must be either local or production.')
}
