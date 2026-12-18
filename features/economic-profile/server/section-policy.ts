import type {
  EconomicProfileCategory,
  EconomicProfileSectionKey,
  EconomicProfileSectionPayload,
} from '@dosvit/contracts/economic-profile'
import { tiptapDocumentSchema } from '@dosvit/contracts/rich-text'
import { sanitizeRichText } from '@dosvit/rich-text'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const economicProfileValueHasContent = (value: unknown): boolean => {
  if (value === null || typeof value === 'undefined') {
    return false
  }
  if (typeof value === 'string') {
    const normalized = value.trim()
    if (normalized.startsWith('<') && normalized.endsWith('>')) {
      return (
        normalized
          .replace(/<[^>]*>/gu, '')
          .replace(/&(?:nbsp|#160);/gu, ' ')
          .trim().length > 0
      )
    }
    return normalized.length > 0
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return true
  }
  if (Array.isArray(value)) {
    return value.some(economicProfileValueHasContent)
  }
  if (!isRecord(value)) {
    return false
  }
  if (value.type === 'doc') {
    const document = tiptapDocumentSchema.safeParse(value)
    if (document.success) {
      return economicProfileValueHasContent(
        sanitizeRichText(document.data).html,
      )
    }
  }
  return Object.entries(value).some(
    ([key, child]) =>
      !['kind', 'id', 'position', 'sourceUnit'].includes(key) &&
      economicProfileValueHasContent(child),
  )
}

export const economicProfileSectionMetadata = {
  general: {
    category: 'general',
    label: 'Загальні характеристики',
    anchor: 'general',
    preservedFields: [],
  },
  description: {
    category: 'general',
    label: 'Опис громади',
    anchor: 'description',
    preservedFields: ['timeline.excerpt', 'brotherCities'],
  },
  strategy: {
    category: 'general',
    label: 'Стратегія розвитку',
    anchor: 'strategy',
    preservedFields: ['financialSources'],
  },
  'land-resources': {
    category: 'economy',
    label: 'Земельні ресурси',
    anchor: 'land-resources',
    preservedFields: ['commercialParcels'],
  },
  population: {
    category: 'economy',
    label: 'Населення',
    anchor: 'population',
    preservedFields: [
      'byTerritorialUnit',
      'ethnicities',
      'confessions',
      'migration',
    ],
  },
  workforce: {
    category: 'economy',
    label: 'Трудові ресурси',
    anchor: 'workforce',
    preservedFields: ['unemploymentByUnit', 'employmentSpheres'],
  },
  markets: {
    category: 'economy',
    label: 'Ринки та торгівля',
    anchor: 'markets',
    preservedFields: ['biggestEmployers'],
  },
  'economic-base': {
    category: 'economy',
    label: 'Економічна база',
    anchor: 'economic-base',
    preservedFields: ['exports', 'activitySubjects', 'bigCompanies'],
  },
  environment: {
    category: 'society',
    label: 'Довкілля та житло',
    anchor: 'environment',
    preservedFields: ['residentialConstruction', 'housingStockYearly'],
  },
  'quality-of-life': {
    category: 'society',
    label: 'Якість життя',
    anchor: 'quality-of-life',
    preservedFields: [
      'financialInstitutions',
      'schools',
      'culturalInstitutions',
      'sportsInstitutions',
    ],
  },
  transport: {
    category: 'infrastructure',
    label: 'Транспорт',
    anchor: 'transport',
    preservedFields: [],
  },
  utilities: {
    category: 'infrastructure',
    label: 'Комунальна інфраструктура',
    anchor: 'utilities',
    preservedFields: ['water.drinkingConsumption'],
  },
} as const satisfies Readonly<
  Record<
    EconomicProfileSectionKey,
    {
      readonly category: EconomicProfileCategory
      readonly label: string
      readonly anchor: string
      readonly preservedFields: readonly string[]
    }
  >
>

const preservedFieldSnapshot = (
  payload: EconomicProfileSectionPayload,
): unknown => {
  switch (payload.kind) {
    case 'general':
    case 'transport':
      return null
    case 'description':
      return {
        timelineExcerpts: payload.timeline
          .filter((item) => item.excerpt != null)
          .map((item) => ({ id: item.id, excerpt: item.excerpt }))
          .sort((left, right) => left.id.localeCompare(right.id)),
        brotherCities: payload.brotherCities,
      }
    case 'strategy':
      return payload.financialSources
    case 'land-resources':
      return payload.commercialParcels
    case 'population':
      return {
        byTerritorialUnit: payload.byTerritorialUnit,
        ethnicities: payload.ethnicities,
        confessions: payload.confessions,
        migration: payload.migration,
      }
    case 'workforce':
      return {
        unemploymentByUnit: payload.unemploymentByUnit,
        employmentSpheres: payload.employmentSpheres,
      }
    case 'markets':
      return payload.biggestEmployers
    case 'economic-base':
      return {
        exports: payload.exports,
        activitySubjects: payload.activitySubjects,
        bigCompanies: payload.bigCompanies,
      }
    case 'environment':
      return {
        residentialConstruction: payload.residentialConstruction,
        housingStockYearly: payload.housingStockYearly,
      }
    case 'quality-of-life':
      return {
        financialInstitutions: payload.financialInstitutions,
        schools: payload.schools,
        culturalInstitutions: payload.culturalInstitutions,
        sportsInstitutions: payload.sportsInstitutions,
      }
    case 'utilities':
      return payload.water?.drinkingConsumption ?? null
  }
}

export const sectionHasPreservedData = (
  payload: EconomicProfileSectionPayload,
): boolean => economicProfileValueHasContent(preservedFieldSnapshot(payload))

export const sectionHasPreservedStructure = (
  payload: EconomicProfileSectionPayload,
): boolean => {
  const snapshot = preservedFieldSnapshot(payload)
  if (Array.isArray(snapshot)) {
    return snapshot.length > 0
  }
  if (!isRecord(snapshot)) {
    return snapshot != null
  }
  return Object.values(snapshot).some(
    (value) => value != null && (!Array.isArray(value) || value.length > 0),
  )
}

export const preservedFieldsAreUnchanged = (
  current: EconomicProfileSectionPayload,
  next: EconomicProfileSectionPayload,
): boolean =>
  current.kind === next.kind &&
  JSON.stringify(preservedFieldSnapshot(current)) ===
    JSON.stringify(preservedFieldSnapshot(next))

export const calculateLandResourceAreas = (
  payload: Extract<
    EconomicProfileSectionPayload,
    { readonly kind: 'land-resources' }
  >,
): {
  readonly totalAreaHectares: number
  readonly categories: readonly {
    readonly id: string
    readonly effectiveAreaHectares: number
    readonly percentage: number
  }[]
} => {
  type DecimalValue = {
    readonly coefficient: bigint
    readonly scale: number
  }
  const parseDecimal = (value: string | null | undefined): DecimalValue => {
    const [whole = '0', fraction = ''] = (value ?? '0').split('.')
    return {
      coefficient: BigInt(`${whole}${fraction}`),
      scale: fraction.length,
    }
  }
  const addDecimals = (
    left: DecimalValue,
    right: DecimalValue,
  ): DecimalValue => {
    const scale = Math.max(left.scale, right.scale)
    return {
      coefficient:
        left.coefficient * 10n ** BigInt(scale - left.scale) +
        right.coefficient * 10n ** BigInt(scale - right.scale),
      scale,
    }
  }
  const decimalToNumber = (value: DecimalValue): number =>
    Number(value.coefficient) / 10 ** value.scale

  const categories = payload.categories.map((category) => {
    const groupTotal = category.groups.reduce(
      (total, group) => addDecimals(total, parseDecimal(group.areaHectares)),
      parseDecimal('0'),
    )
    const effective =
      groupTotal.coefficient > 0n
        ? groupTotal
        : parseDecimal(category.fallbackAreaHectares)
    return {
      id: category.id,
      exactArea: effective,
      effectiveAreaHectares: decimalToNumber(effective),
    }
  })
  const exactTotal = categories.reduce(
    (total, category) => addDecimals(total, category.exactArea),
    parseDecimal('0'),
  )
  const totalAreaHectares = decimalToNumber(exactTotal)
  return {
    totalAreaHectares,
    categories: categories.map((category) => ({
      id: category.id,
      effectiveAreaHectares: category.effectiveAreaHectares,
      percentage:
        totalAreaHectares > 0
          ? Math.round(
              (category.effectiveAreaHectares / totalAreaHectares) *
                100 *
                1_000_000,
            ) / 1_000_000
          : 0,
    })),
  }
}
