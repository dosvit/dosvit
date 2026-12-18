import { createBroadcastsTestFixture } from '@dosvit/broadcasts/server/test-fixture'
import { loadLocalDatabaseConfig } from '@dosvit/database/local-config'
import { createLocalMunicipalityDatabaseRuntime } from '@dosvit/database/local-runtime'
import { testMunicipalities } from '@dosvit/database/test-municipality-fleet'
import {
  createMeilisearchClient,
  readMeilisearchConfig,
} from '@dosvit/search-meilisearch'

import {
  createBroadcastsSearchOperations,
  createRuntimeBroadcastsSearchDataSource,
} from './broadcasts-operations'

const environment = process.env
const runtime = createLocalMunicipalityDatabaseRuntime({
  applicationName: 'dosvit-broadcasts-search-proof',
  config: loadLocalDatabaseConfig(environment),
})

try {
  const client = createMeilisearchClient(readMeilisearchConfig(environment))
  const operations = createBroadcastsSearchOperations({
    client,
    dataSource: createRuntimeBroadcastsSearchDataSource(runtime),
  })
  const generation = `proof_${Date.now().toString(36)}`
  const rebuilt = await operations.rebuildBroadcasts({ generation })
  const municipalities = (await runtime.listReadyMunicipalities()).filter(
    (municipality) =>
      municipality.enabledFeatures.some(
        (feature) => feature.key === 'broadcasts',
      ),
  )
  if (rebuilt.indexedMunicipalities !== municipalities.length) {
    throw new Error(
      'Broadcasts rebuild did not cover every enabled municipality.',
    )
  }

  const observed: Record<string, number> = {}
  for (const municipality of municipalities) {
    const seed = testMunicipalities.find(
      (candidate) => candidate.id === municipality.id,
    )
    if (!seed) {
      throw new Error(
        `Broadcasts proof has no fictional seed for ${municipality.key}.`,
      )
    }
    const fixture = createBroadcastsTestFixture(
      municipality.id,
      municipality.name,
      seed.seededAt,
    )
    const visible = fixture.videos.find(
      (video) => video.state === 'published' && video.kind === 'board_meeting',
    )
    const draft = fixture.videos.find((video) => video.state === 'draft')
    const archived = fixture.videos.find((video) => video.state === 'archived')
    if (!visible || !draft || !archived) {
      throw new Error(
        `Broadcasts proof fixture is incomplete for ${municipality.key}.`,
      )
    }

    const visibleResult = await client.searchPublic({
      featureKey: 'broadcasts',
      municipalityId: municipality.id,
      locale: 'uk-UA',
      query: 'вигаданий запис засідання',
      limit: 20,
    })
    if (
      visibleResult.status !== 'ok' ||
      visibleResult.value.hits.length < 1 ||
      visibleResult.value.hits.some(
        (hit) => hit.municipalityId !== municipality.id,
      ) ||
      !visibleResult.value.hits.some((hit) => hit.recordId === visible.id)
    ) {
      throw new Error(
        `Broadcasts search isolation failed for ${municipality.key}.`,
      )
    }

    for (const [query, record] of [
      ['чернетка тестової трансляції', draft],
      ['архівна тестова трансляція', archived],
    ] as const) {
      const hiddenResult = await client.searchPublic({
        featureKey: 'broadcasts',
        municipalityId: municipality.id,
        locale: 'uk-UA',
        query,
        limit: 20,
      })
      if (
        hiddenResult.status !== 'ok' ||
        hiddenResult.value.hits.length !== 0
      ) {
        throw new Error(
          `Broadcasts hidden-record gating failed for ${municipality.key}:${record.id}.`,
        )
      }
    }

    const cleanup = await operations.syncBroadcast({
      municipalityId: municipality.id,
      recordId: draft.id,
    })
    if (cleanup.access !== 'enabled' || cleanup.action !== 'deleted') {
      throw new Error(
        `Broadcasts stale cleanup failed for ${municipality.key}.`,
      )
    }
    observed[municipality.key] = visibleResult.value.hits.length
  }

  console.info('Broadcasts search fleet proof passed.', {
    ...rebuilt,
    generation,
    municipalities: observed,
  })
} finally {
  await runtime.close()
}
