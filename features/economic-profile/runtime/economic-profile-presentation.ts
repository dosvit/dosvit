import type {
  EconomicProfileAsset,
  EconomicProfileCoreProjection,
  EconomicProfilePublicSection,
} from '@dosvit/contracts/economic-profile'
import { ukrainianPlural } from '@dosvit/localization'

import {
  calculateLandAreas,
  finiteProfileNumber,
  formatHectares,
  formatProfileNumber,
  formatSquareKilometres,
} from './economic-profile-view'

const personForms = {
  one: 'особа',
  few: 'особи',
  many: 'осіб',
} as const
const clientForms = {
  one: 'клієнт',
  few: 'клієнти',
  many: 'клієнтів',
} as const

type ProfileMetric = {
  readonly label: string
  readonly value: string
  readonly note?: string | null
}

type ProfileTableColumn = {
  readonly key: string
  readonly label: string
  readonly numeric?: boolean
}

type ProfileTableRow = {
  readonly id: string
  readonly values: Readonly<Record<string, string>>
}

type ProfileListItem = {
  readonly id: string
  readonly title: string
  readonly meta?: string | null
  readonly html?: string | null
  readonly assets?: readonly EconomicProfileAsset[]
  readonly children?: readonly {
    readonly id: string
    readonly title: string
    readonly html?: string | null
  }[]
}

export type EconomicProfilePresentationBlock =
  | {
      readonly kind: 'metrics'
      readonly id: string
      readonly title: string
      readonly metrics: readonly ProfileMetric[]
    }
  | {
      readonly kind: 'rich'
      readonly id: string
      readonly title: string
      readonly html: string
    }
  | {
      readonly kind: 'table'
      readonly id: string
      readonly title: string
      readonly columns: readonly ProfileTableColumn[]
      readonly rows: readonly ProfileTableRow[]
    }
  | {
      readonly kind: 'bars'
      readonly id: string
      readonly title: string
      readonly unit?: string
      readonly items: readonly {
        readonly id: string
        readonly label: string
        readonly value: string | number | null | undefined
        readonly color?: string
      }[]
    }
  | {
      readonly kind: 'list'
      readonly id: string
      readonly title: string
      readonly items: readonly ProfileListItem[]
    }
  | {
      readonly kind: 'assets'
      readonly id: string
      readonly title: string
      readonly assets: readonly EconomicProfileAsset[]
    }

export type EconomicProfileSectionPresentation = {
  readonly blocks: readonly EconomicProfilePresentationBlock[]
}

type ReadonlyRecord = Readonly<Record<string, unknown>>

function isRecord(value: unknown): value is ReadonlyRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function record(value: unknown): ReadonlyRecord {
  return isRecord(value) ? value : {}
}

function records(value: unknown): readonly ReadonlyRecord[] {
  return Array.isArray(value) ? value.filter(isRecord) : []
}

function valueAt(value: unknown, path: string): unknown {
  return path
    .split('.')
    .filter(Boolean)
    .reduce<unknown>((current, key) => record(current)[key], value)
}

function textAt(value: unknown, path: string): string | null {
  const resolved = valueAt(value, path)
  return typeof resolved === 'string' && resolved.trim()
    ? resolved.trim()
    : null
}

function htmlAt(value: unknown, path: string): string | null {
  return textAt(value, path) ?? textAt(value, `${path}Html`)
}

function identifier(value: ReadonlyRecord, index: number): string {
  const id = value.id
  return typeof id === 'string' ? id : `row-${index}`
}

function compactMetrics(
  metrics: readonly (ProfileMetric | null)[],
): readonly ProfileMetric[] {
  return metrics.filter((metric): metric is ProfileMetric => metric !== null)
}

function formattedCell(
  value: unknown,
  unit?: 'км²' | 'га' | 'км' | 'осіб' | '%' | 'грн',
): string {
  const numeric = finiteProfileNumber(
    value as string | number | null | undefined,
  )
  if (numeric === null) {
    return '—'
  }
  if (unit === 'км²') {
    return formatSquareKilometres(numeric)
  }
  if (unit === 'га') {
    return formatHectares(numeric)
  }
  return `${formatProfileNumber(numeric)}${unit ? ` ${unit}` : ''}`
}

function numericMetric(
  payload: unknown,
  path: string,
  label: string,
  unit?: 'km²' | 'га' | 'км' | 'осіб' | 'об’єктів' | '%' | 'грн',
): ProfileMetric | null {
  const value = valueAt(payload, path)
  if (
    finiteProfileNumber(value as string | number | null | undefined) === null
  ) {
    return null
  }
  const formatted =
    unit === 'km²'
      ? formatSquareKilometres(value as string | number)
      : unit === 'га'
        ? formatHectares(value as string | number)
        : `${formatProfileNumber(value as string | number)}${unit ? ` ${unit}` : ''}`
  return { label, value: formatted }
}

function pushMetrics(
  blocks: EconomicProfilePresentationBlock[],
  id: string,
  title: string,
  metrics: readonly (ProfileMetric | null)[],
): void {
  const present = compactMetrics(metrics)
  if (present.length > 0) {
    blocks.push({ kind: 'metrics', id, title, metrics: present })
  }
}

function pushRich(
  blocks: EconomicProfilePresentationBlock[],
  payload: unknown,
  path: string,
  id: string,
  title: string,
): void {
  const html = htmlAt(payload, path)
  if (html) {
    blocks.push({ kind: 'rich', id, title, html })
  }
}

function pushPlainList(
  blocks: EconomicProfilePresentationBlock[],
  payload: unknown,
  path: string,
  id: string,
  title: string,
): void {
  const items = records(valueAt(payload, path))
    .map((item, index) => ({
      id: identifier(item, index),
      title: textAt(item, 'value'),
    }))
    .filter(
      (item): item is { readonly id: string; readonly title: string } =>
        item.title !== null,
    )
  if (items.length > 0) {
    blocks.push({ kind: 'list', id, title, items })
  }
}

function generalBlocks(
  payload: unknown,
  core: EconomicProfileCoreProjection,
): EconomicProfilePresentationBlock[] {
  const blocks: EconomicProfilePresentationBlock[] = []
  const municipality = core.municipality
  pushMetrics(blocks, 'general-core', 'Громада', [
    { label: 'Громада', value: municipality.name },
    municipality.headName
      ? { label: 'Голова громади', value: municipality.headName }
      : null,
    municipality.regionName
      ? { label: 'Область', value: municipality.regionName }
      : null,
    municipality.administrativeCentre
      ? {
          label: 'Адміністративний центр',
          value: municipality.administrativeCentre,
        }
      : null,
    municipality.edrpou
      ? { label: 'Код ЄДРПОУ', value: municipality.edrpou }
      : null,
    municipality.totalAreaSquareKilometres !== null
      ? {
          label: 'Загальна площа',
          value: formatSquareKilometres(municipality.totalAreaSquareKilometres),
        }
      : null,
    municipality.latestPopulation !== null
      ? {
          label: 'Населення',
          value: `${formatProfileNumber(municipality.latestPopulation)} ${ukrainianPlural(municipality.latestPopulation, personForms)}`,
        }
      : null,
    municipality.hotline
      ? { label: 'Гаряча лінія', value: municipality.hotline }
      : null,
    municipality.email
      ? { label: 'Електронна пошта', value: municipality.email }
      : null,
    municipality.postalAddress
      ? { label: 'Поштова адреса', value: municipality.postalAddress }
      : null,
  ])
  pushMetrics(blocks, 'general-profile', 'Показники профілю', [
    numericMetric(payload, 'foundationYear', 'Рік заснування'),
    numericMetric(payload, 'legalEntitiesCount', 'Юридичні особи'),
    numericMetric(
      payload,
      'areas.agriculturalSquareKilometres',
      'Сільськогосподарські угіддя',
      'km²',
    ),
    numericMetric(
      payload,
      'areas.residentialSquareKilometres',
      'Житлова забудова',
      'km²',
    ),
    numericMetric(
      payload,
      'areas.recreationalSquareKilometres',
      'Рекреаційні території',
      'km²',
    ),
    numericMetric(
      payload,
      'areas.forestSquareKilometres',
      'Лісові насадження',
      'km²',
    ),
    numericMetric(payload, 'areas.waterSquareKilometres', 'Водойми', 'km²'),
    numericMetric(
      payload,
      'distanceToRegionalCentreKilometres',
      'До обласного центру',
      'км',
    ),
    numericMetric(payload, 'institutionCounts.cultural', 'Заклади культури'),
    numericMetric(payload, 'institutionCounts.educational', 'Заклади освіти'),
    numericMetric(
      payload,
      'institutionCounts.healthcare',
      'Заклади охорони здоров’я',
    ),
    numericMetric(payload, 'entrepreneursCount', 'Підприємці'),
  ])

  if (core.territorialUnits.length > 0) {
    blocks.push({
      kind: 'table',
      id: 'general-territorial-units',
      title: 'Населені пункти громади',
      columns: [
        { key: 'name', label: 'Населений пункт' },
        { key: 'kind', label: 'Тип' },
        { key: 'area', label: 'Площа', numeric: true },
        { key: 'population', label: 'Населення', numeric: true },
        { key: 'head', label: 'Староста / голова' },
        { key: 'contacts', label: 'Контакти' },
      ],
      rows: core.territorialUnits.map((unit) => ({
        id: unit.id,
        values: {
          name: unit.name,
          kind: unit.kind ?? '—',
          area:
            unit.areaSquareKilometres === null
              ? '—'
              : formatSquareKilometres(unit.areaSquareKilometres),
          population:
            unit.population === null
              ? '—'
              : formatProfileNumber(unit.population),
          head: unit.headName ?? '—',
          contacts:
            [unit.address, unit.phone, unit.email]
              .filter(Boolean)
              .join(' · ') || '—',
        },
      })),
    })
  }
  return blocks
}

function descriptionBlocks(
  payload: unknown,
  assets: readonly EconomicProfileAsset[],
): EconomicProfilePresentationBlock[] {
  const blocks: EconomicProfilePresentationBlock[] = []
  pushRich(blocks, payload, 'history', 'description-history', 'Історія')
  pushPlainList(
    blocks,
    payload,
    'traditions',
    'description-traditions',
    'Традиції',
  )
  pushRich(blocks, payload, 'location', 'description-location', 'Розташування')
  pushRich(
    blocks,
    payload,
    'regionalSignificance',
    'description-regional-significance',
    'Регіональне значення',
  )

  const timeline = records(valueAt(payload, 'timeline')).map((item, index) => ({
    id: identifier(item, index),
    title: textAt(item, 'dateText') ?? `Подія ${index + 1}`,
    html: htmlAt(item, 'body'),
    assets: assets.filter(
      (asset) =>
        asset.role === 'timeline-image' &&
        asset.itemKey === identifier(item, index),
    ),
  }))
  if (timeline.length > 0) {
    blocks.push({
      kind: 'list',
      id: 'description-timeline',
      title: 'Хронологія громади',
      items: timeline,
    })
  }
  return blocks
}

function strategyBlocks(payload: unknown): EconomicProfilePresentationBlock[] {
  const blocks: EconomicProfilePresentationBlock[] = []
  pushRich(blocks, payload, 'vision', 'strategy-vision', 'Бачення громади')
  pushPlainList(
    blocks,
    payload,
    'values',
    'strategy-values',
    'Ключові цінності',
  )
  pushRich(
    blocks,
    payload,
    'economicActivity',
    'strategy-economic-activity',
    'Економічна діяльність',
  )

  const targets = records(valueAt(payload, 'targets')).map((target, index) => ({
    id: identifier(target, index),
    title: textAt(target, 'title') ?? `Стратегічна ціль ${index + 1}`,
    children: records(target.tactics).map((tactic, tacticIndex) => ({
      id: identifier(tactic, tacticIndex),
      title: textAt(tactic, 'title') ?? `Тактична ціль ${tacticIndex + 1}`,
      html: htmlAt(tactic, 'actions'),
    })),
  }))
  if (targets.length > 0) {
    blocks.push({
      kind: 'list',
      id: 'strategy-targets',
      title: 'Стратегічні й тактичні цілі',
      items: targets,
    })
  }
  return blocks
}

function landBlocks(payload: unknown): EconomicProfilePresentationBlock[] {
  const blocks: EconomicProfilePresentationBlock[] = []
  const categories = records(valueAt(payload, 'categories'))
  const sources = categories.map((category) => ({
    fallbackAreaHectares: valueAt(category, 'fallbackAreaHectares') as
      | string
      | number
      | null
      | undefined,
    groups: records(category.groups).map((group) => ({
      areaHectares: valueAt(group, 'areaHectares') as
        | string
        | number
        | null
        | undefined,
    })),
  }))
  const summary = calculateLandAreas(sources)
  if (categories.length > 0) {
    blocks.push({
      kind: 'bars',
      id: 'land-resources-structure',
      title: `Структура земельного фонду · ${formatHectares(summary.totalArea)}`,
      unit: 'га',
      items: categories.map((category, index) => ({
        id: identifier(category, index),
        label: textAt(category, 'title') ?? `Категорія ${index + 1}`,
        value: summary.effectiveAreas[index] ?? 0,
      })),
    })
    blocks.push({
      kind: 'table',
      id: 'land-resources-groups',
      title: 'Деталізація земельного фонду',
      columns: [
        { key: 'category', label: 'Категорія' },
        { key: 'group', label: 'Група' },
        { key: 'area', label: 'Площа', numeric: true },
      ],
      rows: categories.flatMap((category, categoryIndex) => {
        const groups = records(category.groups)
        const categoryTitle =
          textAt(category, 'title') ?? `Категорія ${categoryIndex + 1}`
        if (groups.length === 0) {
          return [
            {
              id: identifier(category, categoryIndex),
              values: {
                category: categoryTitle,
                group: 'Без деталізації',
                area: formattedCell(
                  valueAt(category, 'fallbackAreaHectares'),
                  'га',
                ),
              },
            },
          ]
        }
        return groups.map((group, groupIndex) => ({
          id: identifier(group, groupIndex),
          values: {
            category: categoryTitle,
            group: textAt(group, 'title') ?? `Група ${groupIndex + 1}`,
            area: formattedCell(valueAt(group, 'areaHectares'), 'га'),
          },
        }))
      }),
    })
  }
  return blocks
}

function populationBlocks(
  payload: unknown,
): EconomicProfilePresentationBlock[] {
  const blocks: EconomicProfilePresentationBlock[] = []
  const yearly = records(valueAt(payload, 'yearly'))
  if (yearly.length > 0) {
    blocks.push({
      kind: 'table',
      id: 'population-yearly',
      title: 'Динаміка населення',
      columns: [
        { key: 'year', label: 'Рік', numeric: true },
        { key: 'residents', label: 'Мешканці', numeric: true },
        { key: 'median', label: 'Медіана', numeric: true },
        { key: 'density', label: 'Щільність', numeric: true },
        { key: 'growth', label: 'Приріст', numeric: true },
      ],
      rows: yearly.map((item, index) => ({
        id: identifier(item, index),
        values: {
          year: formattedCell(valueAt(item, 'year')),
          residents: formattedCell(valueAt(item, 'residents')),
          median: textAt(item, 'medianText') ?? '—',
          density: formattedCell(valueAt(item, 'density')),
          growth: formattedCell(valueAt(item, 'growthPercent'), '%'),
        },
      })),
    })
  }
  pushRich(
    blocks,
    payload,
    'demographicTrends',
    'population-demographic-trends',
    'Демографічні тенденції',
  )
  const ageGroups = records(valueAt(payload, 'ageGroups'))
  if (ageGroups.length > 0) {
    blocks.push({
      kind: 'table',
      id: 'population-age-groups',
      title: 'Вікова структура',
      columns: [
        { key: 'group', label: 'Вік' },
        { key: 'male', label: 'Чоловіки', numeric: true },
        { key: 'female', label: 'Жінки', numeric: true },
      ],
      rows: ageGroups.map((item, index) => {
        const from = finiteProfileNumber(
          valueAt(item, 'fromAge') as number | null,
        )
        const to = finiteProfileNumber(valueAt(item, 'toAge') as number | null)
        const group =
          from === null
            ? to === null
              ? 'Вік не вказано'
              : `До ${formatProfileNumber(to)}`
            : to === null
              ? `${formatProfileNumber(from)}+`
              : `${formatProfileNumber(from)}–${formatProfileNumber(to)}`
        return {
          id: identifier(item, index),
          values: {
            group,
            male: `${formattedCell(valueAt(item, 'maleCount'))} · ${formattedCell(
              valueAt(item, 'malePercent'),
              '%',
            )}`,
            female: `${formattedCell(
              valueAt(item, 'femaleCount'),
            )} · ${formattedCell(valueAt(item, 'femalePercent'), '%')}`,
          },
        }
      }),
    })
  }
  return blocks
}

function workforceBlocks(
  payload: unknown,
  core: EconomicProfileCoreProjection,
): EconomicProfilePresentationBlock[] {
  const blocks: EconomicProfilePresentationBlock[] = []
  pushMetrics(blocks, 'workforce-summary', 'Ключові показники', [
    numericMetric(
      payload,
      'ableBodiedCurrent',
      'Працездатне населення',
      'осіб',
    ),
    numericMetric(payload, 'employedCurrent', 'Працевлаштовані', 'осіб'),
    numericMetric(payload, 'comfortableSalary', 'Комфортна зарплата', 'грн'),
    numericMetric(payload, 'dailyMigration', 'Щоденна міграція'),
    numericMetric(payload, 'selfEmployed', 'Самозайняті', 'осіб'),
  ])

  const ableBodiedYearly = records(valueAt(payload, 'ableBodiedYearly'))
  if (ableBodiedYearly.length > 0) {
    blocks.push({
      kind: 'table',
      id: 'workforce-able-bodied-yearly',
      title: 'Працездатне населення за роками',
      columns: [
        { key: 'year', label: 'Рік', numeric: true },
        { key: 'value', label: 'Кількість', numeric: true },
      ],
      rows: ableBodiedYearly.map((item, index) => ({
        id: identifier(item, index),
        values: {
          year: formattedCell(valueAt(item, 'year')),
          value: formattedCell(valueAt(item, 'value'), 'осіб'),
        },
      })),
    })
  }

  for (const [path, id, title] of [
    ['employmentAreas', 'workforce-employment', 'Сфери зайнятості'],
    ['educationLevels', 'workforce-education', 'Освіта працівників'],
  ] as const) {
    const items = records(valueAt(payload, path))
    if (items.length > 0) {
      blocks.push({
        kind: 'bars',
        id,
        title,
        unit: '%',
        items: items.map((item, index) => ({
          id: identifier(item, index),
          label:
            textAt(item, 'title') ??
            textAt(item, 'key') ??
            `Група ${index + 1}`,
          value: (valueAt(item, 'percent') ?? valueAt(item, 'value')) as
            | string
            | number
            | null,
        })),
      })
    }
  }

  const unemployment = record(valueAt(payload, 'unemployment'))
  const unemploymentGroups = records(unemployment.groups)
  if (unemploymentGroups.length > 0) {
    blocks.push({
      kind: 'table',
      id: 'workforce-unemployment-groups',
      title: 'Безробіття за групами',
      columns: [
        { key: 'group', label: 'Група' },
        { key: 'value', label: 'Значення', numeric: true },
        { key: 'percent', label: 'Частка', numeric: true },
      ],
      rows: unemploymentGroups.map((item, index) => {
        const from = finiteProfileNumber(
          valueAt(item, 'fromAge') as number | null,
        )
        const to = finiteProfileNumber(valueAt(item, 'toAge') as number | null)
        const age =
          from === null
            ? to === null
              ? null
              : `до ${formatProfileNumber(to)}`
            : to === null
              ? `${formatProfileNumber(from)}+`
              : `${formatProfileNumber(from)}–${formatProfileNumber(to)}`
        const sex =
          textAt(item, 'sex') === 'male'
            ? 'Чоловіки'
            : textAt(item, 'sex') === 'female'
              ? 'Жінки'
              : 'Усі'
        return {
          id: identifier(item, index),
          values: {
            group: [sex, age].filter(Boolean).join(', '),
            value: formattedCell(valueAt(item, 'value')),
            percent: formattedCell(valueAt(item, 'percent'), '%'),
          },
        }
      }),
    })
  }

  const unemploymentDuration = records(unemployment.meanDurationYearly)
  if (unemploymentDuration.length > 0) {
    blocks.push({
      kind: 'table',
      id: 'workforce-unemployment-duration',
      title: 'Середня тривалість безробіття',
      columns: [
        { key: 'year', label: 'Рік', numeric: true },
        { key: 'duration', label: 'Тривалість', numeric: true },
      ],
      rows: unemploymentDuration.map((item, index) => ({
        id: identifier(item, index),
        values: {
          year: formattedCell(valueAt(item, 'year')),
          duration: formattedCell(valueAt(item, 'duration')),
        },
      })),
    })
  }

  const unitNames = new Map(
    core.territorialUnits.map((unit) => [unit.id, unit.name]),
  )
  const salaryRows = records(valueAt(payload, 'meanSalariesByUnit')).flatMap(
    (unit, unitIndex) =>
      records(unit.yearly).map((item, yearIndex) => {
        const unitId = textAt(unit, 'territorialUnitId')
        return {
          id: `${identifier(unit, unitIndex)}-${identifier(item, yearIndex)}`,
          values: {
            unit: (unitId && unitNames.get(unitId)) ?? unitId ?? '—',
            year: formattedCell(valueAt(item, 'year')),
            value: formattedCell(valueAt(item, 'value'), 'грн'),
          },
        }
      }),
  )
  if (salaryRows.length > 0) {
    blocks.push({
      kind: 'table',
      id: 'workforce-salaries',
      title: 'Середня зарплата за населеними пунктами',
      columns: [
        { key: 'unit', label: 'Населений пункт' },
        { key: 'year', label: 'Рік', numeric: true },
        { key: 'value', label: 'Зарплата', numeric: true },
      ],
      rows: salaryRows,
    })
  }
  return blocks
}

function marketsBlocks(payload: unknown): EconomicProfilePresentationBlock[] {
  const blocks: EconomicProfilePresentationBlock[] = []
  pushMetrics(blocks, 'markets-summary', 'Торгівля і споживчий ринок', [
    numericMetric(payload, 'tradingArea', 'Торгова площа'),
    numericMetric(payload, 'tradingCompanies', 'Торгові підприємства'),
    numericMetric(payload, 'registeredMarkets', 'Зареєстровані ринки'),
    numericMetric(payload, 'registeredMarketsArea', 'Площа ринків'),
    numericMetric(payload, 'groceryStores', 'Продуктові магазини'),
    numericMetric(payload, 'otherStores', 'Інші магазини'),
    numericMetric(
      payload,
      'entertainmentCentres',
      'Торгово-розважальні центри',
    ),
    numericMetric(payload, 'supermarkets', 'Супермаркети'),
    numericMetric(
      payload,
      'cateringEstablishments',
      'Заклади громадського харчування',
    ),
  ])
  pushRich(
    blocks,
    payload,
    'localEconomicSupport',
    'markets-support',
    'Підтримка місцевої економіки',
  )
  return blocks
}

function economicBaseBlocks(
  payload: unknown,
): EconomicProfilePresentationBlock[] {
  const blocks: EconomicProfilePresentationBlock[] = []
  pushRich(
    blocks,
    payload,
    'overview',
    'economic-base-overview',
    'Огляд секторів',
  )
  const production = records(valueAt(payload, 'production'))
  if (production.length > 0) {
    blocks.push({
      kind: 'table',
      id: 'economic-base-production',
      title: 'Виробництво',
      columns: [
        { key: 'category', label: 'Категорія' },
        { key: 'year', label: 'Рік', numeric: true },
        { key: 'value', label: 'Значення', numeric: true },
      ],
      rows: production.flatMap((item, itemIndex) => {
        const category =
          textAt(item, 'title') ??
          textAt(item, 'categoryKey') ??
          `Категорія ${itemIndex + 1}`
        const yearly = records(item.yearly)
        return yearly.length > 0
          ? yearly.map((year, yearIndex) => ({
              id: `${identifier(item, itemIndex)}-${identifier(year, yearIndex)}`,
              values: {
                category,
                year: formattedCell(valueAt(year, 'year')),
                value: formattedCell(valueAt(year, 'value')),
              },
            }))
          : [
              {
                id: identifier(item, itemIndex),
                values: { category, year: '—', value: '—' },
              },
            ]
      }),
    })
  }
  pushRich(
    blocks,
    payload,
    'forecast',
    'economic-base-forecast',
    'Економічний прогноз',
  )
  const investments = records(valueAt(payload, 'investments'))
  if (investments.length > 0) {
    blocks.push({
      kind: 'list',
      id: 'economic-base-investments',
      title: 'Інвестиційні проєкти',
      items: investments.map((item, index) => ({
        id: identifier(item, index),
        title: textAt(item, 'title') ?? `Проєкт ${index + 1}`,
        meta: [
          textAt(item, 'address.displayLabel'),
          finiteProfileNumber(valueAt(item, 'yearFrom') as number | null) !==
            null &&
          finiteProfileNumber(valueAt(item, 'yearTo') as number | null) !== null
            ? `${formattedCell(valueAt(item, 'yearFrom'))}–${formattedCell(
                valueAt(item, 'yearTo'),
              )}`
            : null,
          finiteProfileNumber(valueAt(item, 'worth') as string | null) !== null
            ? formattedCell(valueAt(item, 'worth'), 'грн')
            : null,
          finiteProfileNumber(
            valueAt(item, 'financing.total') as string | null,
          ) !== null
            ? `Фінансування: ${formattedCell(
                valueAt(item, 'financing.total'),
                'грн',
              )}`
            : null,
        ]
          .filter(Boolean)
          .join(' · '),
        html: htmlAt(item, 'description'),
      })),
    })
  }
  const businesses = records(valueAt(payload, 'businesses'))
  pushMetrics(
    blocks,
    'economic-base-businesses',
    'Підприємницька структура',
    businesses.map((item) =>
      numericMetric(item, 'number', textAt(item, 'category') ?? 'Підприємства'),
    ),
  )
  return blocks
}

function environmentBlocks(
  payload: unknown,
): EconomicProfilePresentationBlock[] {
  const blocks: EconomicProfilePresentationBlock[] = []
  pushRich(
    blocks,
    payload,
    'environmentalStrategy',
    'environment-strategy',
    'Екологічна стратегія',
  )
  const construction = records(valueAt(payload, 'commercialConstruction'))
  if (construction.length > 0) {
    blocks.push({
      kind: 'table',
      id: 'environment-commercial-construction',
      title: 'Комерційне будівництво',
      columns: [
        { key: 'type', label: 'Тип' },
        { key: 'ownership', label: 'Власність' },
        { key: 'objects', label: 'Об’єкти', numeric: true },
        { key: 'price', label: 'Ціна за м²', numeric: true },
        { key: 'occupied', label: 'Зайнято', numeric: true },
        { key: 'free', label: 'Вільно', numeric: true },
        { key: 'unfinished', label: 'Незавершено', numeric: true },
      ],
      rows: construction.map((item, index) => ({
        id: identifier(item, index),
        values: {
          type: textAt(item, 'type') ?? '—',
          ownership: textAt(item, 'ownership') ?? '—',
          objects: formatProfileNumber(
            valueAt(item, 'objectsCount') as number | null,
          ),
          price: formatProfileNumber(
            valueAt(item, 'averageSquareMetrePrice') as string | null,
          ),
          occupied: formatProfileNumber(
            valueAt(item, 'occupied') as number | null,
          ),
          free: formatProfileNumber(valueAt(item, 'free') as number | null),
          unfinished: formatProfileNumber(
            valueAt(item, 'unfinished') as number | null,
          ),
        },
      })),
    })
  }
  return blocks
}

const qualityCountLabels: Readonly<Record<string, string>> = {
  fireStations: 'Пожежні частини',
  policeStations: 'Відділення поліції',
  emergencyUnits: 'Підрозділи екстреної допомоги',
  residentialBuildings: 'Житлові будинки',
  osbb: 'ОСББ',
  healthcareInstitutions: 'Заклади охорони здоров’я',
  medicalSocialInstitutions: 'Медико-соціальні заклади',
  sanatoriums: 'Санаторії',
  libraries: 'Бібліотеки',
  naturalMonuments: 'Пам’ятки природи',
  architecturalMonuments: 'Пам’ятки архітектури',
  stadiums: 'Стадіони',
  sportsPlaces: 'Спортивні майданчики',
  gyms: 'Спортивні зали',
  playgrounds: 'Дитячі майданчики',
  hotels: 'Готелі',
  cateringEstablishments: 'Заклади харчування',
  museums: 'Музеї',
  historicalMonuments: 'Історичні пам’ятки',
  entertainmentEstablishments: 'Розважальні заклади',
  massMedia: 'Медіа',
}

function qualityBlocks(payload: unknown): EconomicProfilePresentationBlock[] {
  const blocks: EconomicProfilePresentationBlock[] = []
  const education = records(valueAt(payload, 'educationalInstitutions'))
  if (education.length > 0) {
    blocks.push({
      kind: 'table',
      id: 'quality-education',
      title: 'Освітні послуги',
      columns: [
        { key: 'type', label: 'Тип закладу' },
        { key: 'number', label: 'Кількість', numeric: true },
        { key: 'comment', label: 'Коментар' },
      ],
      rows: education.map((item, index) => ({
        id: identifier(item, index),
        values: {
          type: textAt(item, 'typeKey') ?? '—',
          number: formatProfileNumber(valueAt(item, 'number') as number | null),
          comment: textAt(item, 'comment') ?? '—',
        },
      })),
    })
  }
  const counts = record(valueAt(payload, 'counts'))
  pushMetrics(
    blocks,
    'quality-counts',
    'Послуги, культура і добробут',
    Object.entries(qualityCountLabels).map(([key, label]) =>
      numericMetric(counts, key, label),
    ),
  )
  const communications = records(valueAt(payload, 'communications'))
  if (communications.length > 0) {
    blocks.push({
      kind: 'list',
      id: 'quality-communications',
      title: 'Комунікаційні установи',
      items: communications.map((item, index) => {
        const clients = finiteProfileNumber(
          valueAt(item, 'clients') as number | null,
        )
        return {
          id: identifier(item, index),
          title: textAt(item, 'title') ?? `Установа ${index + 1}`,
          meta: [
            textAt(item, 'head'),
            textAt(item, 'phone'),
            textAt(item, 'address.displayLabel'),
            clients !== null
              ? `${formattedCell(clients)} ${ukrainianPlural(clients, clientForms)}`
              : null,
          ]
            .filter(Boolean)
            .join(' · '),
        }
      }),
    })
  }
  return blocks
}

function transportBlocks(payload: unknown): EconomicProfilePresentationBlock[] {
  const blocks: EconomicProfilePresentationBlock[] = []
  pushMetrics(blocks, 'transport-roads', 'Автомобільні дороги', [
    numericMetric(
      payload,
      'totalRoadLengthKilometres',
      'Загальна довжина доріг',
      'км',
    ),
    numericMetric(
      payload,
      'hardSurfaceRoadLengthKilometres',
      'Дороги з твердим покриттям',
      'км',
    ),
  ])
  for (const [path, id, title, fallback] of [
    ['railwayStations', 'transport-railway', 'Залізничні станції', 'Станція'],
    ['busStations', 'transport-bus', 'Автостанції', 'Автостанція'],
  ] as const) {
    const items = records(valueAt(payload, path)).map((item, index) => ({
      id: identifier(item, index),
      title: textAt(item, 'name') ?? `${fallback} ${index + 1}`,
      html: htmlAt(item, 'description'),
    }))
    if (items.length > 0) {
      blocks.push({ kind: 'list', id, title, items })
    }
  }
  return blocks
}

function utilitiesBlocks(payload: unknown): EconomicProfilePresentationBlock[] {
  const blocks: EconomicProfilePresentationBlock[] = []
  pushMetrics(blocks, 'utilities-water', 'Водопостачання', [
    numericMetric(
      payload,
      'water.networkLengthKilometres',
      'Довжина мережі',
      'км',
    ),
    numericMetric(payload, 'water.suppliedVolume', 'Подано води'),
    numericMetric(
      payload,
      'water.wastewaterNetworkLengthKilometres',
      'Мережа водовідведення',
      'км',
    ),
  ])
  pushRich(
    blocks,
    payload,
    'water.type',
    'utilities-water-type',
    'Тип водопостачання',
  )
  pushRich(
    blocks,
    payload,
    'water.quality',
    'utilities-water-quality',
    'Якість води',
  )
  pushRich(
    blocks,
    payload,
    'water.state',
    'utilities-water-state',
    'Стан мережі',
  )
  pushMetrics(blocks, 'utilities-sewerage', 'Каналізація й очищення', [
    numericMetric(payload, 'sewerage.volume', 'Обсяг'),
    numericMetric(
      payload,
      'sewerage.networkLengthKilometres',
      'Довжина мережі',
      'км',
    ),
    numericMetric(payload, 'sewerage.treatmentPlants', 'Очисні споруди'),
  ])
  pushRich(
    blocks,
    payload,
    'sewerage.networkState',
    'utilities-sewerage-state',
    'Стан каналізаційної мережі',
  )
  pushRich(
    blocks,
    payload,
    'sewerage.treatmentPlantState',
    'utilities-treatment-state',
    'Стан очисних споруд',
  )
  pushMetrics(blocks, 'utilities-heat-gas', 'Тепло й газ', [
    numericMetric(
      payload,
      'heat.populationNetworkLengthKilometres',
      'Тепломережа для населення',
      'км',
    ),
    numericMetric(
      payload,
      'heat.enterpriseNetworkLengthKilometres',
      'Тепломережа для підприємств',
      'км',
    ),
    numericMetric(
      payload,
      'gas.networkLengthKilometres',
      'Газова мережа',
      'км',
    ),
    numericMetric(
      payload,
      'gas.gasifiedHouseholds',
      'Газифіковані домогосподарства',
    ),
  ])
  const electricity = records(valueAt(payload, 'electricityYearly'))
  if (electricity.length > 0) {
    blocks.push({
      kind: 'table',
      id: 'utilities-electricity',
      title: 'Споживання електроенергії',
      columns: [
        { key: 'year', label: 'Рік', numeric: true },
        { key: 'consumption', label: 'Споживання', numeric: true },
      ],
      rows: electricity.map((item, index) => ({
        id: identifier(item, index),
        values: {
          year: formatProfileNumber(valueAt(item, 'year') as number | null),
          consumption: formatProfileNumber(
            valueAt(item, 'consumption') as string | null,
          ),
        },
      })),
    })
  }
  pushMetrics(blocks, 'utilities-waste', 'Поводження з відходами', [
    numericMetric(
      payload,
      'waste.servicedHouseholdsPercent',
      'Охоплення домогосподарств',
      '%',
    ),
    numericMetric(payload, 'waste.sortingStations', 'Сортувальні станції'),
  ])
  pushRich(
    blocks,
    payload,
    'waste.utilization',
    'utilities-waste-utilization',
    'Утилізація відходів',
  )
  pushRich(
    blocks,
    payload,
    'waste.disposalGrounds',
    'utilities-waste-grounds',
    'Місця видалення відходів',
  )
  return blocks
}

export function createEconomicProfileSectionPresentation(
  section: EconomicProfilePublicSection,
  core: EconomicProfileCoreProjection,
): EconomicProfileSectionPresentation {
  const payload = section.payload
  let blocks: EconomicProfilePresentationBlock[]
  switch (section.key) {
    case 'general':
      blocks = generalBlocks(payload, core)
      break
    case 'description':
      blocks = descriptionBlocks(payload, section.assets)
      break
    case 'strategy':
      blocks = strategyBlocks(payload)
      break
    case 'land-resources':
      blocks = landBlocks(payload)
      break
    case 'population':
      blocks = populationBlocks(payload)
      break
    case 'workforce':
      blocks = workforceBlocks(payload, core)
      break
    case 'markets':
      blocks = marketsBlocks(payload)
      break
    case 'economic-base':
      blocks = economicBaseBlocks(payload)
      break
    case 'environment':
      blocks = environmentBlocks(payload)
      break
    case 'quality-of-life':
      blocks = qualityBlocks(payload)
      break
    case 'transport':
      blocks = transportBlocks(payload)
      break
    case 'utilities':
      blocks = utilitiesBlocks(payload)
      break
    default: {
      const exhaustive: never = section
      return exhaustive
    }
  }
  const trailingAssets =
    section.key === 'description'
      ? section.assets.filter((asset) => asset.role !== 'timeline-image')
      : section.assets
  if (trailingAssets.length > 0) {
    blocks.push({
      kind: 'assets',
      id: `${section.key}-assets`,
      title: 'Файли секції',
      assets: trailingAssets,
    })
  }
  return { blocks }
}
