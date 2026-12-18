import type {
  SurveyLifecycle,
  SurveyPublicLifecycle,
  SurveyVisibility,
} from '@dosvit/contracts/survey'

export const surveyLifecycleLabels: Record<SurveyLifecycle, string> = {
  draft: 'Чернетка',
  scheduled: 'Заплановано',
  active: 'Триває',
  finished: 'Завершено',
  archived: 'В архіві',
}

export const surveyPublicLifecycleLabels: Record<
  SurveyPublicLifecycle,
  string
> = {
  active: 'Триває',
  finished: 'Завершено',
}

export const surveyVisibilityLabels: Record<SurveyVisibility, string> = {
  public: 'Видиме',
  hidden: 'Приховане',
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

export const formatSurveyDate = (value: string | null): string =>
  value ? dateFormatter.format(new Date(value)) : 'Без дати'

export const formatSurveyDateTime = (value: string | null): string =>
  value ? dateTimeFormatter.format(new Date(value)) : 'Не визначено'

export const surveyDurationLabel = (
  startsAt: string | null,
  endsAt: string | null,
): string => {
  if (!startsAt && !endsAt) return 'Термін не визначено'
  if (!startsAt) return `до ${formatSurveyDate(endsAt)}`
  if (!endsAt) return `від ${formatSurveyDate(startsAt)}`
  return `${formatSurveyDate(startsAt)} — ${formatSurveyDate(endsAt)}`
}

export const clampPercentage = (value: number): number =>
  Math.min(100, Math.max(0, value))

export const surveyLocalDateTime = (value: string | null): string => {
  if (!value) return ''
  const date = new Date(value)
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Europe/Kyiv',
  }).formatToParts(date)
  const valueFor = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? ''
  return `${valueFor('year')}-${valueFor('month')}-${valueFor('day')}T${valueFor('hour')}:${valueFor('minute')}`
}

export const surveyIsoDateTime = (value: string): string =>
  new Date(value).toISOString()
