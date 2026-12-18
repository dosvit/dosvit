import { ServicesImportError } from './services-error'

export const servicesLegacyVersions = [
  '0.0.1-beta.1',
  '0.0.1-beta.2',
  '0.0.1-beta.3',
  '0.0.1-beta.4',
  '0.0.1-beta.5',
  '0.0.1-beta.6',
  '0.0.1-beta.7',
  '0.0.1-beta.8',
  '0.0.1-beta.9',
  '0.0.1-beta.10',
  '0.0.1-beta.11',
  '0.0.1-beta.12',
  '0.0.1-beta.13',
  '0.0.1-beta.14',
  '0.0.1-beta.15',
  '0.0.1-beta.16',
  '0.0.1-beta.17',
  '0.0.1-beta.18',
] as const

export type ServicesLegacyVersion = (typeof servicesLegacyVersions)[number]
export type SupportedServicesSourceVersion = '0.0.1-beta.18'

export type ServicesVersionDisposition = {
  readonly version: ServicesLegacyVersion
  readonly schemaFamily:
    | 'initial'
    | 'section-slug'
    | 'service-status'
    | 'map'
    | 'documents'
    | 'providers-and-service-slug'
    | 'serving-beta18'
  readonly applySupported: boolean
  readonly reason: string
}

const unsupported = (
  version: Exclude<ServicesLegacyVersion, SupportedServicesSourceVersion>,
  schemaFamily: ServicesVersionDisposition['schemaFamily'],
  reason: string,
): ServicesVersionDisposition => ({
  version,
  schemaFamily,
  applySupported: false,
  reason,
})

/**
 * Every checked-in Services tag is named here deliberately. Tags are never
 * assigned to an adapter by parsing or comparing their version numbers.
 */
export const servicesVersionDispositions = [
  unsupported(
    '0.0.1-beta.1',
    'initial',
    'Section and Service route slugs and Service lifecycle state are absent.',
  ),
  unsupported(
    '0.0.1-beta.2',
    'initial',
    'Authorization changed, but the source still lacks target route identities and Service state.',
  ),
  unsupported(
    '0.0.1-beta.3',
    'initial',
    'Manifest-only release of the initial schema; reviewed route identities remain required.',
  ),
  unsupported(
    '0.0.1-beta.4',
    'section-slug',
    'Section slugs exist, but Service slugs and lifecycle state are absent.',
  ),
  unsupported(
    '0.0.1-beta.5',
    'section-slug',
    'API-only release of beta.4 schema; Service route identities and lifecycle state remain absent.',
  ),
  unsupported(
    '0.0.1-beta.6',
    'service-status',
    'Service lifecycle exists, but Service slugs, map, Documents, and provider references are absent.',
  ),
  unsupported(
    '0.0.1-beta.7',
    'service-status',
    'File-moving behavior changed without adding the target-required Service route identity.',
  ),
  unsupported(
    '0.0.1-beta.8',
    'map',
    'Map URLs exist, but Service slugs and cross-feature relations are absent.',
  ),
  unsupported(
    '0.0.1-beta.9',
    'documents',
    'Document mirrors exist, but Service slugs and Enterprise providers are absent.',
  ),
  unsupported(
    '0.0.1-beta.10',
    'providers-and-service-slug',
    'Schema is close to beta.18, but no current Core assignment serves this unreviewed tag.',
  ),
  unsupported(
    '0.0.1-beta.11',
    'providers-and-service-slug',
    'Resolver-only release with no current Core assignment; physical schema evidence is not reviewed.',
  ),
  unsupported(
    '0.0.1-beta.12',
    'providers-and-service-slug',
    'Relation exposure changed; no current Core assignment or reviewed physical fingerprint exists.',
  ),
  unsupported(
    '0.0.1-beta.13',
    'providers-and-service-slug',
    'Public visibility changed; no current Core assignment or reviewed physical fingerprint exists.',
  ),
  unsupported(
    '0.0.1-beta.14',
    'providers-and-service-slug',
    'Lookup behavior changed; no current Core assignment or reviewed physical fingerprint exists.',
  ),
  unsupported(
    '0.0.1-beta.15',
    'providers-and-service-slug',
    'Enterprise visibility changed; no current Core assignment or reviewed physical fingerprint exists.',
  ),
  unsupported(
    '0.0.1-beta.16',
    'providers-and-service-slug',
    'Derived tariff freshness changed; no current Core assignment or reviewed physical fingerprint exists.',
  ),
  unsupported(
    '0.0.1-beta.17',
    'providers-and-service-slug',
    'Composition metadata changed; no current Core assignment or reviewed physical fingerprint exists.',
  ),
  {
    version: '0.0.1-beta.18',
    schemaFamily: 'serving-beta18',
    applySupported: true,
    reason:
      'All ten current Core assignments serve beta.18 and the checked-in schema is characterized.',
  },
] as const satisfies readonly ServicesVersionDisposition[]

export const selectServicesSourceAdapter = (
  version: string,
): SupportedServicesSourceVersion => {
  switch (version) {
    case '0.0.1-beta.18':
      return version
    case '0.0.1-beta.1':
    case '0.0.1-beta.2':
    case '0.0.1-beta.3':
    case '0.0.1-beta.4':
    case '0.0.1-beta.5':
    case '0.0.1-beta.6':
    case '0.0.1-beta.7':
    case '0.0.1-beta.8':
    case '0.0.1-beta.9':
    case '0.0.1-beta.10':
    case '0.0.1-beta.11':
    case '0.0.1-beta.12':
    case '0.0.1-beta.13':
    case '0.0.1-beta.14':
    case '0.0.1-beta.15':
    case '0.0.1-beta.16':
    case '0.0.1-beta.17': {
      const disposition = servicesVersionDispositions.find(
        (candidate) => candidate.version === version,
      )
      throw new ServicesImportError(
        'SERVICES_SOURCE_VERSION_REQUIRES_REVIEW',
        `Services ${version} is not apply-supported: ${disposition?.reason ?? 'a reviewed adapter is required'}`,
      )
    }
    default:
      throw new ServicesImportError(
        'SERVICES_SOURCE_VERSION_UNKNOWN',
        `Services source version is not a characterized tag: ${version}`,
      )
  }
}
