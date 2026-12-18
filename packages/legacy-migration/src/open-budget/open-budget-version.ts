import { OpenBudgetImportError } from './open-budget-error'

export const openBudgetLegacyVersions = [
  '0.0.0-alpha.0',
  '0.0.0-alpha.1',
  '0.0.0-alpha.2',
  '0.0.0-alpha.3',
  '0.0.0-alpha.4',
  '0.0.0-alpha.5',
  '0.0.0-alpha.7',
  '0.0.0-alpha.8',
  '0.1.0-alpha.1',
  '0.1.1-alpha.1',
  '0.1.1-alpha.2',
  '0.1.1-alpha.3',
  '0.1.1-alpha.4',
  '0.1.1-alpha.5',
  '0.1.1-alpha.6',
  '0.1.1-alpha.7',
  '0.1.1-alpha.8',
  '0.1.1-alpha.9',
  '0.1.1-alpha.10',
  '0.1.2',
  '0.1.3',
  '0.1.4',
  '0.1.5',
  '0.1.6',
  '0.1.7',
  '0.1.8',
  '0.1.9',
  '0.1.10',
  '1.0.0',
  '1.0.1',
  '1.0.2',
  '1.0.3',
  '1.0.4',
  '1.0.5',
  '1.0.6',
  '1.0.7',
  '1.0.8',
  '1.0.9',
  '1.0.10-beta.1',
  '1.0.10-beta.2',
  '1.1.0-beta.1',
  '1.1.0-beta.2',
  '1.1.0-beta.3',
  '1.1.0-beta.4',
  '1.1.0-beta.5',
  '1.1.0-beta.6',
] as const

export type OpenBudgetLegacyVersion = (typeof openBudgetLegacyVersions)[number]
export type SupportedOpenBudgetSourceVersion = '1.1.0-beta.6'

export type OpenBudgetSchemaFamily =
  | 'initial-report-value'
  | 'initial-report-plan-fact'
  | 'classifier-document-period'
  | 'packed-period'
  | 'classifier-alias'
  | 'flags-and-transfer'
  | 'settings-string-reference'
  | 'settings-id-reference'
  | 'transient-float-money'
  | 'attachments'
  | 'participation-budget'
  | 'file-size'
  | 'timestamped-prisma1'
  | 'official-serving-beta6'

export type OpenBudgetVersionDisposition = {
  readonly version: OpenBudgetLegacyVersion
  readonly schemaFamily: OpenBudgetSchemaFamily
  readonly applySupported: boolean
  readonly reason: string
}

const unsupported = (
  version: Exclude<OpenBudgetLegacyVersion, SupportedOpenBudgetSourceVersion>,
  schemaFamily: OpenBudgetSchemaFamily,
  reason: string,
): OpenBudgetVersionDisposition => ({
  version,
  schemaFamily,
  applySupported: false,
  reason,
})

/**
 * Every tag in the checked-in Open Budget repository is deliberately named.
 * Source adapters are never selected by semver range or ordering.
 */
export const openBudgetVersionDispositions = [
  unsupported(
    '0.0.0-alpha.0',
    'initial-report-value',
    'The initial Float/value report model predates the serving classifier and period graph.',
  ),
  ...(
    [
      '0.0.0-alpha.1',
      '0.0.0-alpha.2',
      '0.0.0-alpha.3',
      '0.0.0-alpha.4',
      '0.0.0-alpha.5',
    ] as const
  ).map((version) =>
    unsupported(
      version,
      'initial-report-plan-fact',
      'The early plan/fact report model predates the serving classifier, document, and packed-period graph.',
    ),
  ),
  ...(['0.0.0-alpha.7', '0.0.0-alpha.8'] as const).map((version) =>
    unsupported(
      version,
      'classifier-document-period',
      'The source uses separate year and quarter fields and lacks the serving packed-period identity.',
    ),
  ),
  ...(
    [
      '0.1.0-alpha.1',
      '0.1.1-alpha.1',
      '0.1.1-alpha.2',
      '0.1.1-alpha.3',
      '0.1.1-alpha.4',
      '0.1.1-alpha.5',
      '0.1.1-alpha.6',
      '0.1.1-alpha.7',
      '0.1.1-alpha.8',
    ] as const
  ).map((version) =>
    unsupported(
      version,
      'packed-period',
      'Packed periods exist, but classifier aliases, flags, groups, and serving settings are incomplete.',
    ),
  ),
  unsupported(
    '0.1.1-alpha.9',
    'classifier-alias',
    'Classifier aliases exist, but target-required flags and serving settings are incomplete.',
  ),
  ...(['0.1.1-alpha.10', '0.1.2', '0.1.3', '0.1.4'] as const).map((version) =>
    unsupported(
      version,
      'flags-and-transfer',
      'Classifier and transfer flags exist, but the serving settings and attachment graph are absent.',
    ),
  ),
  unsupported(
    '0.1.5',
    'settings-string-reference',
    'Settings first appeared with a different Documents reference shape and no serving attachment graph.',
  ),
  ...(['0.1.6', '0.1.7', '0.1.8'] as const).map((version) =>
    unsupported(
      version,
      'settings-id-reference',
      'The Documents reference uses the later scalar type, but attachments and serving settings are incomplete.',
    ),
  ),
  unsupported(
    '0.1.9',
    'transient-float-money',
    'This tag temporarily changed money from Int to Float and is not an authoritative current assignment.',
  ),
  ...(['0.1.10', '1.0.0', '1.0.1', '1.0.2'] as const).map((version) =>
    unsupported(
      version,
      'settings-id-reference',
      'The Documents reference uses the later scalar type, but attachments and serving settings are incomplete.',
    ),
  ),
  ...(
    ['1.0.3', '1.0.4', '1.0.5', '1.0.6', '1.0.7', '1.0.8', '1.0.9'] as const
  ).map((version) =>
    unsupported(
      version,
      'attachments',
      'Attachments exist, but Participation Budget, file size, timestamps, and official-mode settings are incomplete.',
    ),
  ),
  ...(['1.0.10-beta.1', '1.0.10-beta.2'] as const).map((version) =>
    unsupported(
      version,
      'participation-budget',
      'Participation Budget settings exist, but the serving timestamped schema and official-mode fields are incomplete.',
    ),
  ),
  ...(['1.1.0-beta.1', '1.1.0-beta.2'] as const).map((version) =>
    unsupported(
      version,
      'file-size',
      'File size exists, but this pre-Prisma-transition schema is not the authoritative current assignment.',
    ),
  ),
  ...(['1.1.0-beta.3', '1.1.0-beta.4', '1.1.0-beta.5'] as const).map(
    (version) =>
      unsupported(
        version,
        'timestamped-prisma1',
        'This rollout predecessor lacks the official-mode Settings fields present in every current assignment.',
      ),
  ),
  {
    version: '1.1.0-beta.6',
    schemaFamily: 'official-serving-beta6',
    applySupported: true,
    reason:
      'All 64 authoritative current Core assignments serve beta.6 and its checked-in schema is characterized.',
  },
] as const satisfies readonly OpenBudgetVersionDisposition[]

export const selectOpenBudgetSourceAdapter = (
  version: string,
): SupportedOpenBudgetSourceVersion => {
  const disposition = openBudgetVersionDispositions.find(
    (candidate) => candidate.version === version,
  )
  if (!disposition) {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_SOURCE_VERSION_UNKNOWN',
      'Open Budget source version is not a characterized repository tag',
    )
  }
  if (!disposition.applySupported || disposition.version !== '1.1.0-beta.6') {
    throw new OpenBudgetImportError(
      'OPEN_BUDGET_SOURCE_VERSION_REQUIRES_REVIEW',
      'Open Budget source version is characterized but not apply-supported',
    )
  }
  return '1.1.0-beta.6'
}
