import { ProzorroTendersImportError } from './prozorro-tenders-error'

export const prozorroTendersLegacyVersions = [
  '0.0.1-beta.1',
  '0.0.2-beta.1',
  '0.0.2-beta.2',
  '0.0.3-beta.1',
  '0.0.3-beta.2',
  '0.0.3-beta.3',
  '0.0.3-beta.4',
  '0.0.4-beta.1',
  '1.0.0-beta.1',
  '1.0.0-beta.2',
  '1.0.0-beta.3',
  '1.0.0-beta.4',
  '1.0.0-beta.5',
  '1.0.0-beta.6',
  '1.0.0-beta.7',
  '1.0.0-beta.8',
  '1.0.0-beta.9',
  '1.0.0-beta.10',
  '1.0.0-beta.11',
  '1.0.0-beta.12',
  '1.0.0-beta.13',
  '1.0.0-beta.14',
  '1.0.0-beta.15',
  '1.0.1-beta.1',
  '1.0.2-beta.1',
  '1.0.2-beta.2',
  '1.0.2-beta.3',
  '1.0.3-beta.1',
  '1.0.3-beta.2',
  '1.0.3-beta.3',
] as const

export type ProzorroTendersLegacyVersion =
  (typeof prozorroTendersLegacyVersions)[number]
export type SupportedProzorroTendersSourceVersion =
  | '1.0.3-beta.2'
  | '1.0.3-beta.3'

export type ProzorroTendersSchemaFamily =
  | 'initial-two-table'
  | 'owner-two-table'
  | 'settings-three-table'
  | 'wide-entry-unique-id'
  | 'wide-entry-primary-id'

export const prozorroTendersServingCommits = {
  '1.0.3-beta.2': '1dccdf976edbc247113b073777bf27ba2002c3a0',
  '1.0.3-beta.3': '72e898b3e178ca6649daf6bd39c49d900a9cdafe',
} as const satisfies Readonly<
  Record<SupportedProzorroTendersSourceVersion, string>
>

const familyFor = (
  version: ProzorroTendersLegacyVersion,
): ProzorroTendersSchemaFamily => {
  if (version === '0.0.1-beta.1') return 'initial-two-table'
  if (version === '0.0.2-beta.1' || version === '0.0.2-beta.2') {
    return 'owner-two-table'
  }
  if (version.startsWith('0.0.3-') || version === '0.0.4-beta.1') {
    return 'settings-three-table'
  }
  if (version.startsWith('1.0.3-')) return 'wide-entry-primary-id'
  return 'wide-entry-unique-id'
}

export const prozorroTendersVersionDispositions =
  prozorroTendersLegacyVersions.map((version) => {
    const applySupported =
      version === '1.0.3-beta.2' || version === '1.0.3-beta.3'
    return {
      version,
      schemaFamily: familyFor(version),
      applySupported,
      reason: applySupported
        ? version === '1.0.3-beta.2'
          ? 'Core assigns this reviewed serving release to 48 current municipalities.'
          : 'Core assigns this reviewed serving release to 8 current municipalities.'
        : 'No current municipality has this tag as its authoritative Core assignment.',
    }
  }) satisfies readonly {
    readonly version: ProzorroTendersLegacyVersion
    readonly schemaFamily: ProzorroTendersSchemaFamily
    readonly applySupported: boolean
    readonly reason: string
  }[]

export const selectProzorroTendersSourceAdapter = (
  version: string,
): SupportedProzorroTendersSourceVersion => {
  if (version === '1.0.3-beta.2' || version === '1.0.3-beta.3') {
    return version
  }
  const disposition = prozorroTendersVersionDispositions.find(
    (candidate) => candidate.version === version,
  )
  if (disposition) {
    throw new ProzorroTendersImportError(
      'PROZORRO_TENDERS_SOURCE_VERSION_REQUIRES_REVIEW',
      `Prozorro Tenders ${version} is not apply-supported: ${disposition.reason}`,
    )
  }
  throw new ProzorroTendersImportError(
    'PROZORRO_TENDERS_SOURCE_VERSION_UNKNOWN',
    'Prozorro Tenders source version is not recognized',
  )
}
