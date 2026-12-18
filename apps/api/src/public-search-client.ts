import type { TelemetryFetch } from '@dosvit/observability'
import {
  createMeilisearchClient,
  type MeilisearchClient,
  readMeilisearchConfig,
} from '@dosvit/search-meilisearch'

type Environment = Readonly<Record<string, string | undefined>>

/**
 * Search is a degradable read capability. With no search settings the API
 * remains usable and reports search as unavailable; a partial configuration
 * is rejected by the shared strict configuration reader.
 */
export const createOptionalPublicSearchClient = (
  environment: Environment,
  dependencies: { readonly fetch?: TelemetryFetch } = {},
): MeilisearchClient | undefined => {
  const configured =
    Boolean(environment.DOSVIT_MEILISEARCH_URL?.trim()) ||
    Boolean(environment.DOSVIT_MEILISEARCH_API_KEY?.trim())
  return configured
    ? createMeilisearchClient(readMeilisearchConfig(environment), {
        ...(dependencies.fetch ? { fetch: dependencies.fetch } : {}),
      })
    : undefined
}
