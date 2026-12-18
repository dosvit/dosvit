import { EconomicProfileImportError } from './economic-profile-error'

export const economicProfileServingVersion = '0.1.0-beta.5' as const
export type EconomicProfileSourceVersion = typeof economicProfileServingVersion

export const economicProfileSourceAdapter = 'prisma1-beta5' as const

export const assertEconomicProfileSourceVersion = (
  version: string,
): EconomicProfileSourceVersion => {
  if (version !== economicProfileServingVersion) {
    throw new EconomicProfileImportError(
      'ECONOMIC_PROFILE_SOURCE_VERSION_UNSUPPORTED',
      'Economic Profile importer accepts only the authoritative 0.1.0-beta.5 source',
    )
  }
  return version
}
