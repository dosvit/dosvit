export {
  createMeilisearchClient,
  type MeilisearchClient,
  type MeilisearchTask,
  type PublicFederatedSearchInput,
  type PublicFederatedSearchResponse,
  type PublicFederatedSearchResult,
  type PublicSearchInput,
  type PublicSearchResponse,
  type PublicSearchResult,
  type RebuildFeatureIndexInput,
  type RebuildFeatureIndexResult,
} from './client'
export {
  DEFAULT_MEILISEARCH_REQUEST_TIMEOUT_MS,
  DEFAULT_MEILISEARCH_TASK_POLL_INTERVAL_MS,
  DEFAULT_MEILISEARCH_TASK_TIMEOUT_MS,
  type MeilisearchConfig,
  readMeilisearchConfig,
} from './config'
export {
  assertSearchProjectionDocument,
  parseSearchProjectionDocument,
  SEARCH_FILTERABLE_ATTRIBUTES,
  SEARCH_PROJECTION_ATTRIBUTES,
  SEARCH_PROJECTION_TEXT_MAX_LENGTH,
  SEARCH_SORTABLE_ATTRIBUTES,
  type SearchProjectionDocument,
  type SearchPublicationState,
  type SearchVisibility,
  truncateSearchProjectionText,
} from './document'
export { MeilisearchError, type MeilisearchErrorCode } from './error'
export {
  assertFeatureKey,
  assertLocale,
  assertMunicipalityId,
  assertRecordId,
  createFeatureIndexUid,
  createProjectionDocumentId,
  createRebuildIndexUid,
} from './identifiers'
export {
  type FeatureSearchIndexDefinition,
  type FeatureSearchIndexSettings,
  normalizeFeatureSearchIndexDefinition,
} from './settings'
