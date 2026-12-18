import type {
  JobApplicationSource,
  JobApplicationStatus,
  JobAppointmentType,
  JobCivilServiceCategory,
  JobEmploymentType,
  JobOrganizationReference,
  JobVacancyState,
} from '@dosvit/contracts/jobs'

export const jobVacancyStateLabels: Record<JobVacancyState, string> = {
  draft: 'Чернетка',
  published: 'Опублікована',
  archived: 'В архіві',
}

export const jobApplicationStatusLabels: Record<JobApplicationStatus, string> =
  {
    new: 'Нова',
    'in-work': 'У роботі',
    rejected: 'Відхилена',
    participation: 'Допущено до конкурсу',
    winner: 'Переможець',
  }

const jobApplicationTransitions: Readonly<
  Record<JobApplicationStatus, readonly JobApplicationStatus[]>
> = {
  new: ['in-work', 'rejected'],
  'in-work': ['participation', 'rejected'],
  participation: ['winner', 'rejected'],
  rejected: [],
  winner: [],
}

export const jobAvailableApplicationStatuses = (
  current: JobApplicationStatus,
): readonly JobApplicationStatus[] => [
  current,
  ...jobApplicationTransitions[current],
]

export const jobApplicationSourceLabels: Record<JobApplicationSource, string> =
  {
    citizen: 'Подано мешканцем',
    admin: 'Створено працівником',
  }

export const jobEmploymentTypeLabels: Record<JobEmploymentType, string> = {
  'full-time': 'Повна зайнятість',
  'part-time': 'Неповна зайнятість',
  internship: 'Стажування',
  remote: 'Дистанційно',
  project: 'Проєктна робота',
}

export const jobAppointmentTypeLabels: Record<JobAppointmentType, string> = {
  'fixed-term': 'Строкове призначення',
  indefinite: 'Безстрокове призначення',
}

export const jobCivilServiceCategoryLabels: Record<
  JobCivilServiceCategory,
  string
> = {
  a: 'Категорія А',
  b: 'Категорія Б',
  c: 'Категорія В',
  other: 'Інша посада',
}

const dateFormatter = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'medium',
  timeZone: 'Europe/Kyiv',
})

const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Kyiv',
})

const salaryFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 0,
})

export const formatJobDate = (value: string | null): string =>
  value ? dateFormatter.format(new Date(value)) : 'Не визначено'

export const formatJobDateTime = (value: string | null): string =>
  value ? dateTimeFormatter.format(new Date(value)) : 'Не визначено'

export const formatJobSalary = (amount: string): string =>
  `${salaryFormatter.format(BigInt(amount))} грн`

export const jobOrganizationLabel = (
  organization: JobOrganizationReference,
): string =>
  organization.kind === 'community-structure-unit'
    ? organization.unit.label
    : organization.enterprise.title

export const formatJobFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} Б`
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} КБ`
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`
}

export const jobDaysUntil = (
  value: string | null,
  now = new Date(),
): number | null => {
  if (!value) return null
  return Math.max(
    0,
    Math.ceil((Date.parse(value) - now.getTime()) / (24 * 60 * 60 * 1000)),
  )
}

export const jobLocalDateTime = (value: string | null): string => {
  if (!value) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Europe/Kyiv',
  }).formatToParts(new Date(value))
  const valueFor = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? ''
  return `${valueFor('year')}-${valueFor('month')}-${valueFor('day')}T${valueFor('hour')}:${valueFor('minute')}`
}

export const jobIsoDateTime = (value: string): string | null =>
  value ? new Date(value).toISOString() : null
