import type {
  ProzorroTenderListInput,
  ProzorroTenderStatusGroup,
} from '@dosvit/contracts/prozorro-tenders'

export const prozorroStatusGroupLabels: Readonly<
  Record<ProzorroTenderStatusGroup, string>
> = {
  active: 'Активні',
  completed: 'Завершені',
  unsuccessful: 'Неуспішні',
  cancelled: 'Скасовані',
  other: 'Інші',
}

const statusLabels: Readonly<Record<string, string>> = {
  active: 'Активна',
  'active.tendering': 'Подання пропозицій',
  'active.enquiries': 'Період уточнень',
  'active.auction': 'Аукціон',
  'active.qualification': 'Кваліфікація переможця',
  'active.qualification.stand-still':
    'Кваліфікація переможця (період оскарження)',
  'active.awarded': 'Пропозиції розглянуті',
  unsuccessful: 'Торги не відбулися',
  cancelled: 'Торги відмінено',
  complete: 'Завершена',
  'active.pre-qualification': 'Прекваліфікація',
  'active.pre-qualification.stand-still': 'Прекваліфікація (період оскарження)',
  'draft.pending': 'Неактивоване запрошення',
  'draft.unsuccessful': 'Неуспішна закупівля',
}

const procurementTypeLabels: Readonly<Record<string, string>> = {
  aboveThresholdUA: 'Відкриті торги',
  aboveThresholdEU: 'Відкриті торги з публікацією англійською мовою',
  belowThreshold: 'Допорогові закупівлі',
  closeFrameworkAgreementUA: 'Рамкова угода',
  negotiation: 'Переговорна процедура',
  'negotiation.quick': 'Переговорна процедура, скорочена',
  reporting: 'Звіт про укладений договір',
}

export const prozorroStatusLabel = (status: string): string =>
  statusLabels[status] ?? status

export const prozorroProcurementTypeLabel = (type: string): string =>
  procurementTypeLabels[type] ?? type

export const formatProzorroMoney = (
  amount: string,
  currency: string,
): string => {
  const [integer = '0', fraction = ''] = amount.split('.')
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/gu, ' ')
  return `${grouped}${fraction ? `,${fraction}` : ''} ${currency}`
}

export const formatProzorroDateTime = (value: string | null): string =>
  value
    ? new Intl.DateTimeFormat('uk-UA', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Europe/Kyiv',
      }).format(new Date(value))
    : 'Не вказано'

export const createProzorroTenderListInput = (input: {
  readonly query?: string
  readonly ownerId?: string
  readonly statusGroup?: ProzorroTenderStatusGroup | ''
  readonly procurementMethodType?: string
  readonly page?: number
  readonly sort?: ProzorroTenderListInput['sort']
}): ProzorroTenderListInput => ({
  ...(input.query?.trim() ? { search: input.query.trim() } : {}),
  ownerIds: input.ownerId ? [input.ownerId] : [],
  edrpous: [],
  statuses: [],
  statusGroups: input.statusGroup ? [input.statusGroup] : [],
  procurementMethodTypes: input.procurementMethodType
    ? [input.procurementMethodType]
    : [],
  page: input.page ?? 1,
  pageSize: 50,
  sort: input.sort ?? 'source-modified-desc',
})
