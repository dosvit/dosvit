import type {
  EDataSpendingContractListInput,
  EDataSpendingFreshness,
  EDataSpendingTransactionListInput,
} from '@dosvit/contracts/e-data-spending'

export const formatEDataSpendingMoney = (
  amount: string,
  currency: string,
): string => {
  const [integer = '0', fraction = ''] = amount.split('.')
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/gu, ' ')
  return `${grouped}${fraction ? `,${fraction}` : ''} ${currency}`
}

export const formatEDataSpendingDate = (value: string | null): string =>
  value
    ? new Intl.DateTimeFormat('uk-UA', {
        dateStyle: 'medium',
        timeZone: 'Europe/Kyiv',
      }).format(new Date(`${value}T00:00:00.000Z`))
    : 'Не вказано'

export const formatEDataSpendingDateTime = (value: string | null): string =>
  value
    ? new Intl.DateTimeFormat('uk-UA', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Europe/Kyiv',
      }).format(new Date(value))
    : 'Не вказано'

export const eDataSpendingFreshnessLabel = (
  freshness: EDataSpendingFreshness,
): string => {
  if (freshness.state === 'never-imported') return 'Дані ще не імпортовано'
  if (freshness.state === 'failed')
    return 'Останнє оновлення завершилося помилкою'
  if (freshness.state === 'stale') return 'Дані потребують оновлення'
  return 'Дані актуальні'
}

const optionalText = (value: string | undefined) =>
  value?.trim() ? value.trim() : undefined

export const createEDataSpendingTransactionListInput = (input: {
  readonly search?: string
  readonly ownerIds?: readonly string[]
  readonly dateFrom?: string
  readonly dateTo?: string
  readonly page?: number
}): EDataSpendingTransactionListInput => ({
  ...(optionalText(input.search) ? { search: input.search?.trim() } : {}),
  ownerIds: [...(input.ownerIds ?? [])],
  ...(optionalText(input.dateFrom) ? { dateFrom: input.dateFrom } : {}),
  ...(optionalText(input.dateTo) ? { dateTo: input.dateTo } : {}),
  page: input.page ?? 1,
  pageSize: 30,
  sort: 'transaction-date-desc',
})

export const createEDataSpendingContractListInput = (input: {
  readonly search?: string
  readonly ownerIds?: readonly string[]
  readonly dateFrom?: string
  readonly dateTo?: string
  readonly amountFrom?: string
  readonly amountTo?: string
  readonly currency?: string
  readonly page?: number
}): EDataSpendingContractListInput => ({
  ...(optionalText(input.search) ? { search: input.search?.trim() } : {}),
  ownerIds: [...(input.ownerIds ?? [])],
  ...(optionalText(input.dateFrom) ? { dateFrom: input.dateFrom } : {}),
  ...(optionalText(input.dateTo) ? { dateTo: input.dateTo } : {}),
  ...(optionalText(input.amountFrom) ? { amountFrom: input.amountFrom } : {}),
  ...(optionalText(input.amountTo) ? { amountTo: input.amountTo } : {}),
  ...(optionalText(input.currency)
    ? { currency: input.currency?.trim().toUpperCase() }
    : {}),
  page: input.page ?? 1,
  pageSize: 30,
  sort: 'signed-date-desc',
})

export const parseEDataSpendingOwnerIds = (
  value: unknown,
): readonly string[] => {
  const candidate = Array.isArray(value)
    ? value.find((item): item is string => typeof item === 'string')
    : typeof value === 'string'
      ? value
      : undefined
  if (!candidate) return []
  try {
    const parsed: unknown = JSON.parse(candidate)
    return Array.isArray(parsed)
      ? parsed.filter(
          (item): item is string =>
            typeof item === 'string' &&
            /^[0-9a-f]{8}-[0-9a-f-]{27}$/iu.test(item),
        )
      : []
  } catch {
    return []
  }
}
