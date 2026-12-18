import { LinksImportError } from './links-error'

export const linksLegacyVersions = [
  '1.0.0',
  '1.0.1',
  '2.0.0',
  '2.0.1',
  '2.0.2',
  '2.0.3',
  '2.0.4',
  '2.0.5',
  '2.0.6',
  '2.0.7',
  '2.1.0-beta.1',
  '2.1.0-beta.2',
  '2.1.0-beta.3',
] as const

export type LinksLegacyVersion = (typeof linksLegacyVersions)[number]
export type SupportedLinksSourceVersion = '2.1.0-beta.2' | '2.1.0-beta.3'

export type LinksVersionDisposition = {
  readonly version: LinksLegacyVersion
  readonly schemaFamily:
    | 'initial'
    | 'toolkit-v3'
    | 'serving-beta2'
    | 'serving-beta3'
  readonly applySupported: boolean
  readonly reason: string
}

const unsupported = (
  version: Exclude<LinksLegacyVersion, SupportedLinksSourceVersion>,
  schemaFamily: LinksVersionDisposition['schemaFamily'],
  reason: string,
): LinksVersionDisposition => ({
  version,
  schemaFamily,
  applySupported: false,
  reason,
})

/**
 * Every checked-in Links tag is named explicitly. Production adapter
 * selection follows the reviewed Core assignment, never semver ordering.
 */
export const linksVersionDispositions = [
  unsupported(
    '1.0.0',
    'initial',
    'No current municipality serves the initial schema.',
  ),
  unsupported(
    '1.0.1',
    'initial',
    'No current municipality serves the initial schema.',
  ),
  unsupported(
    '2.0.0',
    'toolkit-v3',
    'No current municipality serves this pre-action-log release.',
  ),
  unsupported(
    '2.0.1',
    'toolkit-v3',
    'No current municipality serves this title-only release.',
  ),
  unsupported(
    '2.0.2',
    'toolkit-v3',
    'No current municipality serves this action-log release.',
  ),
  unsupported(
    '2.0.3',
    'toolkit-v3',
    'No current municipality serves this action-log transport release.',
  ),
  unsupported(
    '2.0.4',
    'toolkit-v3',
    'No current municipality serves this resolver-only release.',
  ),
  unsupported(
    '2.0.5',
    'toolkit-v3',
    'No current municipality serves this dependency-only release.',
  ),
  unsupported(
    '2.0.6',
    'toolkit-v3',
    'No current municipality serves this permission-only release.',
  ),
  unsupported(
    '2.0.7',
    'toolkit-v3',
    'Only fallback history uses this version; it is not authoritative.',
  ),
  unsupported(
    '2.1.0-beta.1',
    'toolkit-v3',
    'No current authoritative Core assignment serves beta.1.',
  ),
  {
    version: '2.1.0-beta.2',
    schemaFamily: 'serving-beta2',
    applySupported: true,
    reason:
      'Forty current logical installations use the reviewed beta.2 schema.',
  },
  {
    version: '2.1.0-beta.3',
    schemaFamily: 'serving-beta3',
    applySupported: true,
    reason:
      'Twenty-seven current logical installations use the reviewed beta.3 schema.',
  },
] as const satisfies readonly LinksVersionDisposition[]

export const selectLinksSourceAdapter = (
  version: string,
): SupportedLinksSourceVersion => {
  if (version === '2.1.0-beta.2' || version === '2.1.0-beta.3') {
    return version
  }

  const disposition = linksVersionDispositions.find(
    (candidate) => candidate.version === version,
  )
  if (disposition) {
    throw new LinksImportError(
      'LINKS_SOURCE_VERSION_REQUIRES_REVIEW',
      `Links ${version} is not apply-supported: ${disposition.reason}`,
    )
  }

  throw new LinksImportError(
    'LINKS_SOURCE_VERSION_UNKNOWN',
    `Links source version ${version} is not recognized`,
  )
}
