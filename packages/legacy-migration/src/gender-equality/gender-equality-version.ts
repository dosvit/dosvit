import { GenderEqualityImportError } from './gender-equality-error'

export const genderEqualityLegacyVersions = [
  '0.0.1-beta.1',
  '0.0.1-beta.2',
] as const

export type GenderEqualityLegacyVersion =
  (typeof genderEqualityLegacyVersions)[number]
export type SupportedGenderEqualitySourceVersion = '0.0.1-beta.2'

export const genderEqualityServingCommits = {
  '0.0.1-beta.1': '82184d4b83d32176774199e1d551bea2ee5cc613',
  '0.0.1-beta.2': 'a69e555e898434ec7394a9f55dc6b24d0d85db86',
} as const satisfies Readonly<Record<GenderEqualityLegacyVersion, string>>

export const genderEqualityVersionDispositions = [
  {
    version: '0.0.1-beta.1',
    applySupported: false,
    reason:
      'Core has no current beta.1 assignment and beta.1 lacks the authoritative visibility behavior.',
  },
  {
    version: '0.0.1-beta.2',
    applySupported: true,
    reason:
      'All 26 current logical installations use the reviewed beta.2 release.',
  },
] as const satisfies readonly {
  readonly version: GenderEqualityLegacyVersion
  readonly applySupported: boolean
  readonly reason: string
}[]

export const selectGenderEqualitySourceAdapter = (
  version: string,
): SupportedGenderEqualitySourceVersion => {
  if (version === '0.0.1-beta.2') return version
  const disposition = genderEqualityVersionDispositions.find(
    (candidate) => candidate.version === version,
  )
  if (disposition) {
    throw new GenderEqualityImportError(
      'GENDER_EQUALITY_SOURCE_VERSION_REQUIRES_REVIEW',
      `Gender Equality ${version} is not apply-supported: ${disposition.reason}`,
    )
  }
  throw new GenderEqualityImportError(
    'GENDER_EQUALITY_SOURCE_VERSION_UNKNOWN',
    'Gender Equality source version is not recognized',
  )
}
