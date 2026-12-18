import type {
  PublicDiscussionLifecycle,
  PublicDiscussionReaction,
} from '@dosvit/contracts/public-discussions'

export const lifecycleLabels: Readonly<
  Record<PublicDiscussionLifecycle, string>
> = {
  draft: 'Чернетка',
  scheduled: 'Заплановано',
  open: 'Триває',
  closed: 'Завершено',
  archived: 'В архіві',
}

export const reactionLabels: Readonly<
  Record<PublicDiscussionReaction, string>
> = {
  none: 'Без реакції',
  like: 'Підтримую',
  dislike: 'Не підтримую',
}

const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

export const formatDiscussionDate = (value: string): string =>
  dateTimeFormatter.format(new Date(value))

export const toDateTimeLocal = (value: string): string => {
  const date = new Date(value)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

export const fromDateTimeLocal = (value: string): string =>
  new Date(value).toISOString()

export const discussionReferenceLabel = (reference: {
  readonly kind: 'community-structure-unit' | 'enterprise'
  readonly unit?: { readonly label: string }
  readonly enterprise?: { readonly title: string }
}): string =>
  reference.kind === 'community-structure-unit'
    ? (reference.unit?.label ?? 'Підрозділ громади')
    : (reference.enterprise?.title ?? 'Підприємство громади')
