import { searchContract } from '@dosvit/contracts/search'
import {
  type MeilisearchClient,
  MeilisearchError,
} from '@dosvit/search-meilisearch'
import { implement } from '@orpc/server'

const searchableFeatures = [
  { key: 'static-pages', version: 1 },
  { key: 'news', version: 1 },
  { key: 'calendar', version: 1 },
  { key: 'documents', version: 1 },
  { key: 'services', version: 1 },
  { key: 'broadcasts', version: 1 },
  { key: 'appeals', version: 1 },
  { key: 'petitions', version: 1 },
  { key: 'jobs', version: 1 },
  { key: 'invest-projects', version: 1 },
  { key: 'survey', version: 1 },
  { key: 'enterprises-registry', version: 1 },
  { key: 'public-discussions', version: 1 },
] as const

export type PublicSearchServerContext = {
  readonly municipality: {
    readonly enabledFeatureKeys: readonly string[]
    readonly id: string
    readonly locale: 'uk-UA'
  }
  readonly now: Date
  readonly publicSearchClient?: Pick<MeilisearchClient, 'searchPublicFederated'>
}

const os = implement(searchContract).$context<PublicSearchServerContext>()

export const searchRouter = os.router({
  public: os.public.handler(async ({ context, input }) => {
    const enabledFeatures = searchableFeatures.filter((feature) =>
      context.municipality.enabledFeatureKeys.includes(feature.key),
    )
    if (enabledFeatures.length === 0) {
      return {
        status: 'ok',
        query: input.query,
        items: [],
        page: input.page,
        pageSize: input.pageSize,
        total: 0,
      }
    }

    if (!context.publicSearchClient) {
      return { status: 'unavailable' }
    }

    try {
      const result = await context.publicSearchClient.searchPublicFederated({
        municipalityId: context.municipality.id,
        featureKeys: enabledFeatures.map((feature) => feature.key),
        indexVersion: 1,
        locale: context.municipality.locale,
        query: input.query,
        page: input.page,
        pageSize: input.pageSize,
        nowUnix: Math.floor(context.now.getTime() / 1_000),
      })
      if (result.status === 'unavailable') {
        return { status: 'unavailable' }
      }

      return {
        status: 'ok',
        query: result.value.query,
        items: result.value.hits.map((hit) => ({
          id: hit.recordId,
          featureKey: hit.featureKey,
          title: hit.title,
          summary: hit.summary,
          path: hit.path,
        })),
        page: input.page,
        pageSize: input.pageSize,
        total: result.value.totalHits,
      }
    } catch (error) {
      if (error instanceof MeilisearchError) {
        return { status: 'unavailable' }
      }
      throw error
    }
  }),
})
