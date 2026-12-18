import type {
  JobApplicationAdminListInput,
  JobVacancyAdminListInput,
  JobVacancyPublicListInput,
} from '@dosvit/contracts/jobs'

import { acceptsApplications, isPublicVacancyState } from './job-policy'
import type { JobApplicationRecord, JobVacancyRecord } from './model'

export const pageOf = <T>(
  items: readonly T[],
  page: number,
  pageSize: number,
) => ({
  items: items.slice((page - 1) * pageSize, page * pageSize),
  page,
  pageSize,
  total: items.length,
})

const inTimestampRange = (
  value: string,
  from: string | null,
  to: string | null,
): boolean => {
  const timestamp = Date.parse(value)
  return (
    (from === null || timestamp >= Date.parse(from)) &&
    (to === null || timestamp <= Date.parse(to))
  )
}

const vacancyMatchesCommon = (
  vacancy: JobVacancyRecord,
  input: JobVacancyPublicListInput | JobVacancyAdminListInput,
): boolean => {
  const query = input.query.toLocaleLowerCase('uk-UA')
  const searchable = [
    vacancy.title,
    vacancy.education ?? '',
    vacancy.experienceText,
  ]
    .join(' ')
    .toLocaleLowerCase('uk-UA')
  if (query && !searchable.includes(query)) return false
  if (
    input.categoryIds.length &&
    !input.categoryIds.includes(vacancy.categoryId)
  ) {
    return false
  }
  if (
    input.employmentTypes.length &&
    !input.employmentTypes.includes(vacancy.employmentType)
  ) {
    return false
  }
  if (
    input.territorialUnitIds.length &&
    (vacancy.territorialUnitId === null ||
      !input.territorialUnitIds.includes(vacancy.territorialUnitId))
  ) {
    return false
  }
  if (input.ownerIds.length && !input.ownerIds.includes(vacancy.owner.id)) {
    return false
  }
  if (
    input.salaryMin !== null &&
    BigInt(vacancy.salaryAmount) < BigInt(input.salaryMin)
  ) {
    return false
  }
  if (
    input.salaryMax !== null &&
    BigInt(vacancy.salaryAmount) > BigInt(input.salaryMax)
  ) {
    return false
  }
  if (vacancy.applicationsCloseAt === null) {
    return (
      input.applicationsCloseFrom === null && input.applicationsCloseTo === null
    )
  }
  return inTimestampRange(
    vacancy.applicationsCloseAt,
    input.applicationsCloseFrom,
    input.applicationsCloseTo,
  )
}

export const filterPublicVacancies = (
  vacancies: readonly JobVacancyRecord[],
  input: JobVacancyPublicListInput,
): JobVacancyRecord[] =>
  vacancies
    .filter((vacancy) => {
      if (!isPublicVacancyState(vacancy.state)) return false
      if (
        input.states.length &&
        !input.states.includes(vacancy.state as 'published' | 'archived')
      ) {
        return false
      }
      return vacancyMatchesCommon(vacancy, input)
    })
    .sort(
      (left, right) =>
        Date.parse(right.createdAt) - Date.parse(left.createdAt) ||
        left.id.localeCompare(right.id),
    )

export const filterAdminVacancies = (
  vacancies: readonly JobVacancyRecord[],
  input: JobVacancyAdminListInput,
  now: Date,
): JobVacancyRecord[] =>
  vacancies
    .filter((vacancy) => {
      if (input.states.length && !input.states.includes(vacancy.state)) {
        return false
      }
      if (
        input.acceptingApplications !== null &&
        acceptsApplications(vacancy, now) !== input.acceptingApplications
      ) {
        return false
      }
      return vacancyMatchesCommon(vacancy, input)
    })
    .sort(
      (left, right) =>
        Date.parse(right.createdAt) - Date.parse(left.createdAt) ||
        left.id.localeCompare(right.id),
    )

export const filterAdminApplications = (
  applications: readonly JobApplicationRecord[],
  vacancies: readonly JobVacancyRecord[],
  input: JobApplicationAdminListInput,
): JobApplicationRecord[] => {
  const vacancyById = new Map(vacancies.map((vacancy) => [vacancy.id, vacancy]))
  const query = input.query.toLocaleLowerCase('uk-UA')
  return applications
    .filter((application) => {
      const vacancy = vacancyById.get(application.vacancyId)
      if (!vacancy) return false
      if (
        query &&
        !`${application.applicant.displayName} ${application.applicant.email ?? ''} ${vacancy.title}`
          .toLocaleLowerCase('uk-UA')
          .includes(query)
      ) {
        return false
      }
      if (input.vacancyIds.length && !input.vacancyIds.includes(vacancy.id)) {
        return false
      }
      if (
        input.vacancyStates.length &&
        !input.vacancyStates.includes(vacancy.state)
      ) {
        return false
      }
      if (
        input.statuses.length &&
        !input.statuses.includes(application.status)
      ) {
        return false
      }
      if (input.sources.length && !input.sources.includes(application.source)) {
        return false
      }
      return inTimestampRange(
        application.submittedAt,
        input.submittedFrom,
        input.submittedTo,
      )
    })
    .sort((left, right) => {
      switch (input.sort) {
        case 'submitted-desc':
          return Date.parse(right.submittedAt) - Date.parse(left.submittedAt)
        case 'submitted-asc':
          return Date.parse(left.submittedAt) - Date.parse(right.submittedAt)
        case 'applicant-asc':
          return left.applicant.displayName.localeCompare(
            right.applicant.displayName,
            'uk-UA',
          )
        case 'applicant-desc':
          return right.applicant.displayName.localeCompare(
            left.applicant.displayName,
            'uk-UA',
          )
      }
      return 0
    })
}
