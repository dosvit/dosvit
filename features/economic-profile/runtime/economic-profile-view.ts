export const economicProfileNavigation = [
  {
    key: 'general',
    label: 'Загальна інформація',
    shortLabel: 'Загальне',
    sections: ['general', 'description', 'strategy'],
  },
  {
    key: 'economy',
    label: 'Економіка',
    shortLabel: 'Економіка',
    sections: [
      'land-resources',
      'population',
      'workforce',
      'markets',
      'economic-base',
    ],
  },
  {
    key: 'society',
    label: 'Суспільство',
    shortLabel: 'Суспільство',
    sections: ['environment', 'quality-of-life'],
  },
  {
    key: 'infrastructure',
    label: 'Інфраструктура',
    shortLabel: 'Інфраструктура',
    sections: ['transport', 'utilities'],
  },
] as const

export type EconomicProfileCategoryKey =
  (typeof economicProfileNavigation)[number]['key']

export type EconomicProfileSectionKey =
  (typeof economicProfileNavigation)[number]['sections'][number]

export const economicProfileSectionLabels = {
  general: 'Загальна характеристика громади',
  description: 'Опис громади',
  strategy: 'Стратегія розвитку',
  'land-resources': 'Місцеве економічне середовище',
  population: 'Населення',
  workforce: 'Трудові ресурси',
  markets: 'Ринки',
  'economic-base': 'Економічна база',
  environment: 'Навколишнє середовище',
  'quality-of-life': 'Життя у громаді',
  transport: 'Транспортна інфраструктура',
  utilities: 'Комунікації та комунальні послуги',
} as const satisfies Record<EconomicProfileSectionKey, string>

const categoryKeys = new Set<EconomicProfileCategoryKey>(
  economicProfileNavigation.map((category) => category.key),
)
const sectionKeys = new Set<EconomicProfileSectionKey>(
  economicProfileNavigation.flatMap((category) => category.sections),
)

export function parseEconomicProfileCategory(
  value: unknown,
): EconomicProfileCategoryKey | null {
  return typeof value === 'string' &&
    categoryKeys.has(value as EconomicProfileCategoryKey)
    ? (value as EconomicProfileCategoryKey)
    : null
}

export function parseEconomicProfileSection(
  value: unknown,
): EconomicProfileSectionKey | null {
  return typeof value === 'string' &&
    sectionKeys.has(value as EconomicProfileSectionKey)
    ? (value as EconomicProfileSectionKey)
    : null
}

export function categoryForSection(
  section: EconomicProfileSectionKey,
): EconomicProfileCategoryKey {
  const owner = economicProfileNavigation.find((category) =>
    category.sections.some((candidate) => candidate === section),
  )
  if (!owner) {
    throw new TypeError(`Unknown Economic Profile section: ${section}`)
  }
  return owner.key
}

export function economicProfileCategoryPath(
  category: EconomicProfileCategoryKey,
): string {
  return `/economic-profile/${category}`
}

export function economicProfileSectionPath(
  section: EconomicProfileSectionKey,
): string {
  return `/economic-profile/${section}`
}

export function initialOpenSection(
  category: EconomicProfileCategoryKey,
  availableSections: readonly EconomicProfileSectionKey[],
  fragment: string,
): EconomicProfileSectionKey | null {
  const categoryDefinition = economicProfileNavigation.find(
    (item) => item.key === category,
  )
  if (!categoryDefinition) {
    return null
  }

  const available = new Set(availableSections)
  const rawFragment = fragment.replace(/^#/, '')
  let decodedFragment = rawFragment
  try {
    decodedFragment = decodeURIComponent(rawFragment)
  } catch {
    // A malformed fragment must not break category rendering.
  }
  const normalizedFragment = decodedFragment
    .split('--')[0]
    ?.replace(/^economic-profile-/, '')
  const fragmentSection = parseEconomicProfileSection(normalizedFragment)
  if (fragmentSection && available.has(fragmentSection)) {
    return fragmentSection
  }

  return (
    categoryDefinition.sections.find((section) => available.has(section)) ??
    null
  )
}

type NumericProfileValue = string | number | null | undefined

export function finiteProfileNumber(value: NumericProfileValue): number | null {
  if (value === null || value === undefined || value === '') {
    return null
  }
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export function formatProfileNumber(
  value: NumericProfileValue,
  maximumFractionDigits = 2,
): string {
  const parsed = finiteProfileNumber(value)
  if (parsed === null) {
    return '—'
  }
  return new Intl.NumberFormat('uk-UA', {
    maximumFractionDigits,
  }).format(parsed)
}

export function formatSquareKilometres(value: NumericProfileValue): string {
  const formatted = formatProfileNumber(value, 3)
  return formatted === '—' ? formatted : `${formatted} км²`
}

export function formatHectares(value: NumericProfileValue): string {
  const formatted = formatProfileNumber(value, 3)
  return formatted === '—' ? formatted : `${formatted} га`
}

export type LandAreaSource = {
  readonly fallbackAreaHectares?: NumericProfileValue
  readonly groups: readonly {
    readonly areaHectares?: NumericProfileValue
  }[]
}

export type LandAreaSummary = {
  readonly effectiveAreas: readonly number[]
  readonly totalArea: number
  readonly percentages: readonly number[]
}

/**
 * Legacy category area is a fallback only: positive group values win. The
 * calculation is presentation-only so an aggregate can never drift in storage.
 */
export function calculateLandAreas(
  categories: readonly LandAreaSource[],
): LandAreaSummary {
  const effectiveAreas = categories.map((category) => {
    const groupTotal = category.groups.reduce(
      (sum, group) => sum + (finiteProfileNumber(group.areaHectares) ?? 0),
      0,
    )
    return groupTotal > 0
      ? groupTotal
      : (finiteProfileNumber(category.fallbackAreaHectares) ?? 0)
  })
  const totalArea = effectiveAreas.reduce((sum, area) => sum + area, 0)
  return {
    effectiveAreas,
    totalArea,
    percentages: effectiveAreas.map((area) =>
      totalArea > 0 ? (area / totalArea) * 100 : 0,
    ),
  }
}

export function moveOrderedItem<T>(
  items: readonly T[],
  index: number,
  direction: -1 | 1,
): T[] {
  const target = index + direction
  if (
    index < 0 ||
    index >= items.length ||
    target < 0 ||
    target >= items.length
  ) {
    return [...items]
  }
  const reordered = [...items]
  const current = reordered[index]
  const replacement = reordered[target]
  if (current === undefined || replacement === undefined) {
    return reordered
  }
  reordered[index] = replacement
  reordered[target] = current
  return reordered
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Preserved field paths are server-authored metadata, not editable form
 * definitions. Resolving them here lets administrators inspect dormant import
 * values without turning the active editor into a reflection-based form.
 */
export function readPreservedFieldPath(
  payload: unknown,
  path: string,
): unknown {
  const segments = path.split('.').filter(Boolean)
  const visit = (value: unknown, segmentIndex: number): unknown => {
    if (segmentIndex >= segments.length) {
      return value
    }
    const segment = segments[segmentIndex]
    if (!segment) {
      return undefined
    }
    const isCollection = segment.endsWith('[]')
    const key = isCollection ? segment.slice(0, -2) : segment
    if (!isRecord(value)) {
      return undefined
    }
    const next = value[key]
    if (!isCollection) {
      return visit(next, segmentIndex + 1)
    }
    if (!Array.isArray(next)) {
      return []
    }
    return next.map((item) => visit(item, segmentIndex + 1))
  }
  return visit(payload, 0)
}

export function formatPreservedValue(value: unknown): string {
  if (value === undefined) {
    return 'Поле відсутнє у цьому імпорті'
  }
  if (value === null) {
    return 'Не заповнено'
  }
  if (typeof value === 'string') {
    return value || 'Порожній текст'
  }
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return String(value)
  }
  return JSON.stringify(value, null, 2)
}
