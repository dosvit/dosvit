import type {
  JobApplicationStatus,
  JobSettings,
  JobVacancyState,
} from '@dosvit/contracts/jobs'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'

import type {
  JobMemberProfile,
  JobProfileAddress,
  JobStoredObjectRecord,
  JobVacancyRecord,
} from './model'

export const JOBS_MAX_PDF_BYTES = 10 * 1024 * 1024
export const JOBS_REMINDER_POLICY_VERSION = 'stale-competition-v1'
export const JOBS_REMINDER_DELAY_DAYS = 14

export const jobsReminderIdempotencyKey = (input: {
  readonly municipalityId: string
  readonly vacancyId: string
  readonly competitionAt: string
}): string =>
  `jobs:${input.municipalityId}:${input.vacancyId}:${input.competitionAt}:${JOBS_REMINDER_POLICY_VERSION}`

export const documentText = (document: TiptapDocument): string => {
  const fragments: string[] = []
  const visit = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return
    if ('text' in value && typeof value.text === 'string') {
      fragments.push(value.text)
    }
    if ('content' in value && Array.isArray(value.content)) {
      for (const child of value.content) visit(child)
      fragments.push(' ')
    }
  }
  visit(document)
  return fragments.join('').replace(/\s+/gu, ' ').trim()
}

export const isPublicVacancyState = (state: JobVacancyState): boolean =>
  state === 'published' || state === 'archived'

export const acceptsApplications = (
  vacancy: Pick<JobVacancyRecord, 'state' | 'applicationsCloseAt'>,
  now: Date,
): boolean =>
  vacancy.state === 'published' &&
  (vacancy.applicationsCloseAt === null ||
    Date.parse(vacancy.applicationsCloseAt) > now.getTime())

const addressFieldPresent = (
  address: JobProfileAddress,
  field: keyof JobSettings['addressFields'],
): boolean => {
  const value = address[field]
  if (typeof value === 'number') return Number.isFinite(value)
  return typeof value === 'string' && value.trim().length > 0
}

const addressEligible = (
  address: JobProfileAddress | null,
  settings: JobSettings,
): boolean => {
  if (!address) return false
  return Object.entries(settings.addressFields).every(
    ([field, required]) =>
      !required ||
      addressFieldPresent(address, field as keyof JobSettings['addressFields']),
  )
}

export const memberProfileEligible = (
  profile: JobMemberProfile | undefined,
  settings: JobSettings,
): boolean => {
  if (!profile) return false
  if (settings.requireBirthDate && profile.birthDate === null) return false
  if (settings.requirePhone && !profile.phone?.trim()) return false
  if (settings.requireEmail && !profile.email?.trim()) return false

  const registration = addressEligible(profile.registrationAddress, settings)
  const living = addressEligible(profile.livingAddress, settings)
  switch (settings.addressMode) {
    case 'none':
      return true
    case 'registration':
      return registration
    case 'living':
      return living
    case 'either':
      return registration || living
    case 'both':
      return registration && living
  }
}

export const ageOn = (birthDate: string | null, at: Date): number | null => {
  if (birthDate === null) return null
  const [yearText, monthText, dayText] = birthDate.split('-')
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  let age = at.getUTCFullYear() - year
  const birthdayPassed =
    at.getUTCMonth() + 1 > month ||
    (at.getUTCMonth() + 1 === month && at.getUTCDate() >= day)
  if (!birthdayPassed) age -= 1
  return age
}

export const validJobsPdf = (
  object: JobStoredObjectRecord | undefined,
  municipalityId: string,
): object is JobStoredObjectRecord =>
  object?.municipalityId === municipalityId &&
  object.ownerFeature === 'jobs' &&
  object.state === 'ready' &&
  object.mediaType === 'application/pdf' &&
  object.byteSize > 0 &&
  object.byteSize <= JOBS_MAX_PDF_BYTES &&
  object.hasPdfSignature

const applicationTransitions = {
  new: ['in-work', 'rejected'],
  'in-work': ['participation', 'rejected'],
  participation: ['winner', 'rejected'],
  rejected: [],
  winner: [],
} as const satisfies Readonly<
  Record<JobApplicationStatus, readonly JobApplicationStatus[]>
>

export const canTransitionApplication = (
  from: JobApplicationStatus,
  to: JobApplicationStatus,
): boolean => applicationTransitions[from].some((status) => status === to)

export const canTransitionVacancy = (
  from: JobVacancyState,
  command: 'publish' | 'archive' | 'restore',
): boolean =>
  (command === 'publish' && from === 'draft') ||
  (command === 'archive' && from === 'published') ||
  (command === 'restore' && from === 'archived')

export const staleVacancyReminderDueAt = (
  vacancy: Pick<JobVacancyRecord, 'state' | 'competitionAt'>,
): Date | null => {
  if (vacancy.state !== 'published' || vacancy.competitionAt === null) {
    return null
  }
  return new Date(
    Date.parse(vacancy.competitionAt) +
      JOBS_REMINDER_DELAY_DAYS * 24 * 60 * 60 * 1_000,
  )
}
