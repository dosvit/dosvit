import { EDataSpendingLegacyImportError } from './e-data-spending-error'

export const eDataSpendingLegacyVersions = [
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
  '0.0.1-beta.19',
  '0.0.1-beta.20',
  '0.0.2-beta.2',
  '0.0.3-beta.1',
  '0.0.3-beta.2',
  '0.0.3-beta.3',
  '0.0.3-beta.4',
  '0.0.3-beta.5',
  '0.0.3-beta.6',
  '0.0.3-beta.7',
] as const

export type EDataSpendingLegacyVersion =
  (typeof eDataSpendingLegacyVersions)[number]
export type SupportedEDataSpendingSourceVersion = '0.0.3-beta.7'
export type EDataSpendingSchemaFamily =
  | 'initial-unique-identity'
  | 'owner-edrpou-unique-identity'
  | 'timestamped-primary-key'

export type EDataSpendingVersionDisposition = {
  readonly version: EDataSpendingLegacyVersion
  readonly schemaFamily: EDataSpendingSchemaFamily
  readonly databaseTree: string
  readonly applySupported: boolean
  readonly reason: string
}

const unsupported = (
  version: Exclude<
    EDataSpendingLegacyVersion,
    SupportedEDataSpendingSourceVersion
  >,
  schemaFamily: EDataSpendingSchemaFamily,
  databaseTree: string,
  reason: string,
): EDataSpendingVersionDisposition => ({
  version,
  schemaFamily,
  databaseTree,
  applySupported: false,
  reason,
})

const initialTree = '1df87befd0123c7fa0bc739520f0107223df4b6f'
const ownerEdrpouTree = '20ba2cef7087f06991b6fedae22d917538ff197b'
const timestampedTree = 'a81bc6bca76dd78b570897f0d2a261476410ab78'

/** Every checked-in release is selected explicitly; semver ranges are forbidden. */
export const eDataSpendingVersionDispositions = [
  ...(['0.0.1-beta.2', '0.0.1-beta.3', '0.0.1-beta.4'] as const).map(
    (version) =>
      unsupported(
        version,
        'initial-unique-identity',
        initialTree,
        'This pre-owner-EDRPOU schema is not an authoritative current assignment.',
      ),
  ),
  ...(
    [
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
      '0.0.1-beta.19',
      '0.0.1-beta.20',
      '0.0.2-beta.2',
      '0.0.3-beta.1',
      '0.0.3-beta.2',
    ] as const
  ).map((version) =>
    unsupported(
      version,
      'owner-edrpou-unique-identity',
      ownerEdrpouTree,
      'This pre-timestamp schema is not an authoritative current assignment.',
    ),
  ),
  ...(['0.0.3-beta.3', '0.0.3-beta.4', '0.0.3-beta.5'] as const).map(
    (version) =>
      unsupported(
        version,
        'timestamped-primary-key',
        timestampedTree,
        'This rollout predecessor is not an authoritative current assignment.',
      ),
  ),
  unsupported(
    '0.0.3-beta.6',
    'timestamped-primary-key',
    timestampedTree,
    'This byte-identical fallback predates the authoritative hidden-contractor behavior.',
  ),
  {
    version: '0.0.3-beta.7',
    schemaFamily: 'timestamped-primary-key',
    databaseTree: timestampedTree,
    applySupported: true,
    reason:
      'All 47 authoritative current Core assignments select beta.7 and its schema is characterized.',
  },
] as const satisfies readonly EDataSpendingVersionDisposition[]

export const selectEDataSpendingSourceAdapter = (
  version: string,
): SupportedEDataSpendingSourceVersion => {
  const disposition = eDataSpendingVersionDispositions.find(
    (candidate) => candidate.version === version,
  )
  if (!disposition) {
    throw new EDataSpendingLegacyImportError(
      'E_DATA_SPENDING_SOURCE_VERSION_UNKNOWN',
      'E-data Spending source version is not a characterized repository tag',
    )
  }
  if (!disposition.applySupported || disposition.version !== '0.0.3-beta.7') {
    throw new EDataSpendingLegacyImportError(
      'E_DATA_SPENDING_SOURCE_VERSION_REQUIRES_REVIEW',
      'E-data Spending source version is characterized but not apply-supported',
    )
  }
  return disposition.version
}
