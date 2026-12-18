import type {
  PetitionLifecycle,
  PetitionResponsible,
} from '@dosvit/contracts/petitions'

type PetitionNotificationState =
  | 'pending'
  | 'delivered'
  | 'failed'
  | 'cancelled'

type PetitionSignatureReason =
  | 'available'
  | 'anonymous'
  | 'already-signed'
  | 'author'
  | 'ineligible'
  | 'not-collecting'
  | 'deadline-passed'

export const petitionLifecycleLabels: Record<PetitionLifecycle, string> = {
  'pending-moderation': 'На модерації',
  collecting: 'Збір підписів',
  'insufficient-support': 'Недостатньо підтримки',
  'awaiting-response': 'Очікує відповіді',
  answered: 'Отримала відповідь',
  rejected: 'Відхилено',
}

export const petitionNotificationStateLabels: Record<
  PetitionNotificationState,
  string
> = {
  pending: 'Очікує',
  delivered: 'Доставлено',
  failed: 'Помилка',
  cancelled: 'Скасовано',
}

export const petitionSignatureReasonLabels: Record<
  PetitionSignatureReason,
  string
> = {
  available: 'Ви можете підтримати цю петицію.',
  anonymous: 'Увійдіть до кабінету жителя, щоб підписати.',
  'already-signed': 'Ви вже підтримали цю петицію.',
  author: 'Автор не може підписати власну петицію.',
  ineligible: 'Профіль не відповідає вимогам громади.',
  'not-collecting': 'Збір підписів для цієї петиції не триває.',
  'deadline-passed': 'Термін збору підписів завершився.',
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

export const formatPetitionDate = (value: string | null): string =>
  value ? dateFormatter.format(new Date(value)) : 'Не визначено'

export const formatPetitionDateTime = (value: string | null): string =>
  value ? dateTimeFormatter.format(new Date(value)) : 'Не визначено'

export const petitionLocalDateTime = (value: string | null): string => {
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

export const petitionIsoDateTime = (value: string): string =>
  new Date(value).toISOString()

export const petitionProgress = (signed: number, required: number): number =>
  Math.min(100, Math.max(0, Math.round((signed / required) * 100)))

export const petitionRemainingDays = (
  deadline: string,
  now = new Date(),
): number =>
  Math.max(0, Math.ceil((Date.parse(deadline) - now.getTime()) / 86_400_000))

export const petitionResponsibleLabel = (
  responsible: PetitionResponsible | null,
): string => responsible?.title ?? 'Ще не визначено'

export const petitionFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} Б`
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} КБ`
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`
}
