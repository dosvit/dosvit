import { ParticipationBudgetImportError } from './participation-budget-error'

export const participationBudgetLegacyVersions = [
  '0.0.1-beta.1',
  '0.0.1-beta.2',
  '0.0.1-beta.3',
  '0.0.1-beta.4',
  '0.0.1-beta.5',
  '0.0.1-beta.6',
  '0.0.1-beta.7',
  '0.0.1-beta.8',
  '0.0.1-beta.9',
  '0.0.2-beta.1',
  '0.0.2-beta.2',
  '0.0.2-beta.3',
  '0.0.2-beta.4',
  '0.0.2-beta.5',
  '0.0.3-beta.1',
  '0.0.3-beta.2',
  '0.0.3-beta.3',
  '0.0.3-beta.4',
  '0.0.3-beta.5',
] as const

export type ParticipationBudgetLegacyVersion =
  (typeof participationBudgetLegacyVersions)[number]
export type ParticipationBudgetSourceVersion = '0.0.3-beta.3'

export type ParticipationBudgetVersionDisposition = {
  readonly version: ParticipationBudgetLegacyVersion
  readonly schemaFamily:
    | 'legacy-unique-id'
    | 'serving-beta3'
    | 'unserved-timestamps'
  readonly applySupported: boolean
  readonly reason: string
}

export const participationBudgetVersionDispositions =
  participationBudgetLegacyVersions.map(
    (version): ParticipationBudgetVersionDisposition => {
      if (version === '0.0.3-beta.3') {
        return {
          version,
          schemaFamily: 'serving-beta3',
          applySupported: true,
          reason:
            'All authoritative current Core assignments serve this reviewed schema.',
        }
      }
      if (version === '0.0.3-beta.4' || version === '0.0.3-beta.5') {
        return {
          version,
          schemaFamily: 'unserved-timestamps',
          applySupported: false,
          reason:
            'This untagged repository version adds timestamps and is not authoritative in Core.',
        }
      }
      return {
        version,
        schemaFamily: 'legacy-unique-id',
        applySupported: false,
        reason:
          'No current municipality has this tagged version as its authoritative assignment.',
      }
    },
  )

export const parseParticipationBudgetLegacyVersion = (
  value: string,
): ParticipationBudgetLegacyVersion => {
  const version = participationBudgetLegacyVersions.find(
    (candidate) => candidate === value,
  )
  if (!version) {
    throw new ParticipationBudgetImportError(
      'PARTICIPATION_BUDGET_SOURCE_VERSION_UNKNOWN',
      'Participation Budget source version is not present in the reviewed repository history',
    )
  }
  return version
}

export const selectParticipationBudgetSourceAdapter = (
  version: string,
): ParticipationBudgetSourceVersion => {
  const known = parseParticipationBudgetLegacyVersion(version)
  if (known === '0.0.3-beta.3') return known
  const disposition = participationBudgetVersionDispositions.find(
    (candidate) => candidate.version === known,
  )
  throw new ParticipationBudgetImportError(
    'PARTICIPATION_BUDGET_SOURCE_VERSION_REQUIRES_REVIEW',
    `Participation Budget ${known} is not apply-supported: ${disposition?.reason ?? 'no reviewed adapter'}`,
  )
}
