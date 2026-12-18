import {
  type AppealSource,
  type AppealStatusBehavior,
  type AppealType,
  emptyAppealDocument,
} from '@dosvit/contracts/appeals'

export type AppealAddressMode =
  | 'registration'
  | 'living'
  | 'either'
  | 'both'
  | 'none'

export const appealTypeLabels: Record<AppealType, string> = {
  proposal: 'Пропозиція',
  complaint: 'Скарга',
  application: 'Заява',
}

export const appealSourceLabels: Record<AppealSource, string> = {
  citizen: 'Подано мешканцем',
  admin: 'Зареєстровано працівником',
}

export const appealBehaviorLabels: Record<AppealStatusBehavior, string> = {
  submitted: 'Подано',
  'in-review': 'На розгляді',
  'action-required': 'Потребує дії',
  resolved: 'Вирішено',
  rejected: 'Відхилено',
  'legacy-other': 'Архівний стан',
}

export const appealAddressModeLabels: Record<AppealAddressMode, string> = {
  registration: 'Адреса реєстрації',
  living: 'Адреса проживання',
  either: 'Одна з адрес профілю',
  both: 'Обидві адреси профілю',
  none: 'Адреса не потрібна',
}

const dateFormatter = new Intl.DateTimeFormat('uk-UA', {
  day: '2-digit',
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Kyiv',
})

const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Kyiv',
})

export const formatAppealDate = (value: string): string =>
  dateFormatter.format(new Date(value))

export const formatAppealDateTime = (value: string): string =>
  dateTimeFormatter.format(new Date(value))

export const appealLocalDateTime = (value: string): string => {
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

export const appealIsoDateTime = (value: string): string => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString()
}

export const formatAppealBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} Б`
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} КБ`
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`
}

export const createEmptyAppealDocument = () =>
  structuredClone(emptyAppealDocument)

export const createPublicAppealListInput = (overrides?: {
  readonly query?: string
  readonly types?: readonly AppealType[]
  readonly page?: number
  readonly sort?: 'created-desc' | 'created-asc' | 'updated-desc'
  readonly hasMapPosition?: boolean | null
}) => ({
  query: overrides?.query?.trim() ?? '',
  type: [...(overrides?.types ?? [])],
  topicIds: [],
  statusIds: [],
  responsibleIds: [],
  createdFrom: null,
  createdTo: null,
  page: overrides?.page ?? 1,
  pageSize: 24,
  sort: overrides?.sort ?? ('created-desc' as const),
  hasMapPosition: overrides?.hasMapPosition ?? null,
})

export const createAdminAppealListInput = (overrides?: {
  readonly query?: string
  readonly page?: number
  readonly privacy?: 'all' | 'public' | 'private'
  readonly behaviors?: readonly AppealStatusBehavior[]
}) => ({
  query: overrides?.query?.trim() ?? '',
  type: [],
  topicIds: [],
  statusIds: [],
  responsibleIds: [],
  createdFrom: null,
  createdTo: null,
  page: overrides?.page ?? 1,
  sources: [],
  privacy: overrides?.privacy ?? ('all' as const),
  behaviors: [...(overrides?.behaviors ?? [])],
  pageSize: 50,
  sort: 'created-desc' as const,
})
