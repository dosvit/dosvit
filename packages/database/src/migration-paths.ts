import { fileURLToPath } from 'node:url'

export const platformMigrationsFolder = fileURLToPath(
  new URL('../../../migrations/platform', import.meta.url),
)

export const tenantMigrationsFolder = fileURLToPath(
  new URL('../../../migrations/tenant', import.meta.url),
)
