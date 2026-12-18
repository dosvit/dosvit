import { loadLocalDatabaseConfig } from '@dosvit/database/local-config'
import { createLocalMunicipalityDatabaseRuntime } from '@dosvit/database/local-runtime'
import { testMunicipalities } from '@dosvit/database/test-municipality-fleet'
import { createNewsTestFixture } from '@dosvit/news/server/test-fixture'
import {
  createMeilisearchClient,
  readMeilisearchConfig,
} from '@dosvit/search-meilisearch'
import { readImagorConfig } from '@dosvit/storage/config'

import {
  createNewsSearchOperations,
  createRuntimeNewsSearchDataSource,
} from './news-operations'

const environment = process.env
const runtime = createLocalMunicipalityDatabaseRuntime({
  applicationName: 'dosvit-news-search-proof',
  config: loadLocalDatabaseConfig(environment),
})

try {
  const client = createMeilisearchClient(readMeilisearchConfig(environment))
  const operations = createNewsSearchOperations({
    client,
    dataSource: createRuntimeNewsSearchDataSource(
      runtime,
      readImagorConfig(environment),
    ),
  })
  const generation = `proof_${Date.now().toString(36)}`
  const rebuilt = await operations.rebuildNews({ generation })
  const municipalities = (await runtime.listReadyMunicipalities()).filter(
    (municipality) =>
      municipality.enabledFeatures.some((feature) => feature.key === 'news'),
  )
  if (rebuilt.indexedMunicipalities !== municipalities.length) {
    throw new Error('News rebuild did not cover every enabled municipality.')
  }

  const observed: Record<string, number> = {}
  for (const municipality of municipalities) {
    const seed = testMunicipalities.find(
      (candidate) => candidate.id === municipality.id,
    )
    if (!seed) {
      throw new Error(
        `News proof has no fictional seed for ${municipality.key}.`,
      )
    }
    const fixture = createNewsTestFixture(
      municipality.id,
      municipality.name,
      seed.seededAt,
    )
    const pinned = fixture.articles.find((article) => article.isPinned)
    const scheduled = fixture.articles.find(
      (article) =>
        article.state === 'published' &&
        article.publishedAt !== null &&
        new Date(article.publishedAt).getTime() > Date.now(),
    )
    const archived = fixture.articles.find(
      (article) => article.state === 'archived',
    )
    if (!pinned || !scheduled || !archived) {
      throw new Error(
        `News proof fixture is incomplete for ${municipality.key}.`,
      )
    }

    const visible = await client.searchPublic({
      featureKey: 'news',
      municipalityId: municipality.id,
      locale: 'uk-UA',
      query: 'головна тестова новина',
      limit: 20,
    })
    if (
      visible.status !== 'ok' ||
      visible.value.hits.length < 1 ||
      visible.value.hits.some(
        (hit) => hit.municipalityId !== municipality.id,
      ) ||
      !visible.value.hits.some((hit) => hit.recordId === pinned.id)
    ) {
      throw new Error(`News search isolation failed for ${municipality.key}.`)
    }

    const future = await client.searchPublic({
      featureKey: 'news',
      municipalityId: municipality.id,
      locale: 'uk-UA',
      query: 'запланована тестова новина',
      limit: 20,
    })
    if (future.status !== 'ok' || future.value.hits.length !== 0) {
      throw new Error(
        `Scheduled News search gating failed for ${municipality.key}.`,
      )
    }

    const cleanup = await operations.syncNewsArticle({
      municipalityId: municipality.id,
      recordId: archived.id,
    })
    if (cleanup.access !== 'enabled' || cleanup.action !== 'deleted') {
      throw new Error(`News stale cleanup failed for ${municipality.key}.`)
    }
    observed[municipality.key] = visible.value.hits.length
  }

  console.info('News search fleet proof passed.', {
    ...rebuilt,
    generation,
    municipalities: observed,
  })
} finally {
  await runtime.close()
}
