import {
  SEARCH_FILTERABLE_ATTRIBUTES,
  SEARCH_PROJECTION_ATTRIBUTES,
  SEARCH_SORTABLE_ATTRIBUTES,
} from './document'
import { MeilisearchError } from './error'
import { assertFeatureKey, createFeatureIndexUid } from './identifiers'

const defaultRankingRules = [
  'words',
  'typo',
  'proximity',
  'attribute',
  'sort',
  'exactness',
] as const

export type FeatureSearchIndexDefinition = {
  readonly featureKey: string
  readonly rankingRules?: readonly string[]
  readonly stopWords?: readonly string[]
  readonly synonyms?: Readonly<Record<string, readonly string[]>>
  readonly version?: number
}

export type FeatureSearchIndexSettings = {
  readonly displayedAttributes: readonly string[]
  readonly filterableAttributes: readonly string[]
  readonly rankingRules: readonly string[]
  readonly searchableAttributes: readonly string[]
  readonly sortableAttributes: readonly string[]
  readonly stopWords: readonly string[]
  readonly synonyms: Readonly<Record<string, readonly string[]>>
}

const assertWordList = (
  values: readonly string[],
  field: string,
  maximumItems: number,
): void => {
  if (
    values.length > maximumItems ||
    values.some(
      (value) =>
        value.length < 1 || value.length > 100 || value.trim().length < 1,
    )
  ) {
    throw new MeilisearchError(
      'REQUEST_REJECTED',
      `${field} contains an invalid value.`,
    )
  }
}

export const normalizeFeatureSearchIndexDefinition = (
  definition: FeatureSearchIndexDefinition,
): {
  readonly indexUid: string
  readonly settings: FeatureSearchIndexSettings
  readonly version: number
} => {
  assertFeatureKey(definition.featureKey)
  const version = definition.version ?? 1
  const rankingRules = definition.rankingRules ?? defaultRankingRules
  const stopWords = definition.stopWords ?? []
  const synonyms = definition.synonyms ?? {}
  assertWordList(rankingRules, 'rankingRules', 20)
  assertWordList(stopWords, 'stopWords', 1_000)
  if (Object.keys(synonyms).length > 1_000) {
    throw new MeilisearchError(
      'REQUEST_REJECTED',
      'synonyms contains too many entries.',
    )
  }
  for (const [word, alternatives] of Object.entries(synonyms)) {
    assertWordList([word], 'synonyms', 1)
    assertWordList(alternatives, 'synonyms', 100)
  }

  return {
    indexUid: createFeatureIndexUid(definition.featureKey, version),
    version,
    settings: {
      searchableAttributes: ['title', 'summary', 'text', 'keywords'],
      displayedAttributes: SEARCH_PROJECTION_ATTRIBUTES,
      filterableAttributes: SEARCH_FILTERABLE_ATTRIBUTES,
      sortableAttributes: SEARCH_SORTABLE_ATTRIBUTES,
      rankingRules,
      stopWords,
      synonyms,
    },
  }
}
