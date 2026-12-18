import { loadLocalDatabaseConfig } from '@dosvit/database/local-config'
import { createLocalMunicipalityDatabaseRuntime } from '@dosvit/database/local-runtime'
import { testMunicipalities } from '@dosvit/database/test-municipality-fleet'
import { createDocumentsTestFixture } from '@dosvit/documents/server/test-fixture'
import {
  createMeilisearchClient,
  readMeilisearchConfig,
} from '@dosvit/search-meilisearch'

import {
  createDocumentsSearchOperations,
  createRuntimeDocumentsSearchDataSource,
} from './documents-operations'

const environment = process.env
const runtime = createLocalMunicipalityDatabaseRuntime({
  applicationName: 'dosvit-documents-search-proof',
  config: loadLocalDatabaseConfig(environment),
})

try {
  const client = createMeilisearchClient(readMeilisearchConfig(environment))
  const operations = createDocumentsSearchOperations({
    client,
    dataSource: createRuntimeDocumentsSearchDataSource(runtime),
  })
  const generation = `proof_${Date.now().toString(36)}`
  const rebuilt = await operations.rebuildDocuments({ generation })
  const municipalities = (await runtime.listReadyMunicipalities()).filter(
    (municipality) =>
      municipality.enabledFeatures.some(
        (feature) => feature.key === 'documents',
      ),
  )
  if (rebuilt.indexedMunicipalities !== municipalities.length) {
    throw new Error(
      'Documents rebuild did not cover every enabled municipality.',
    )
  }

  const observed: Record<string, number> = {}
  for (const municipality of municipalities) {
    const seed = testMunicipalities.find(
      (candidate) => candidate.id === municipality.id,
    )
    if (!seed) {
      throw new Error(
        `Documents proof has no fictional seed for ${municipality.key}.`,
      )
    }
    const fixture = createDocumentsTestFixture(
      municipality.id,
      municipality.name,
      seed.seededAt,
    )
    const visible = fixture.documents.find(
      (document) =>
        document.state === 'published' && document.number === 'ТЕСТ-7/2026',
    )
    const draft = fixture.documents.find(
      (document) => document.state === 'draft',
    )
    const archived = fixture.documents.find(
      (document) => document.state === 'archived',
    )
    if (!visible || !draft || !archived) {
      throw new Error(
        `Documents proof fixture is incomplete for ${municipality.key}.`,
      )
    }

    const visibleResult = await client.searchPublic({
      featureKey: 'documents',
      municipalityId: municipality.id,
      locale: 'uk-UA',
      query: 'рішення для повторюваних тестів',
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
        `Documents search isolation failed for ${municipality.key}.`,
      )
    }

    for (const [query, record] of [
      ['чернетка з незавершеним файлом', draft],
      ['архівний тестовий документ', archived],
    ] as const) {
      const hiddenResult = await client.searchPublic({
        featureKey: 'documents',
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
          `Documents hidden-record gating failed for ${municipality.key}:${record.id}.`,
        )
      }
    }

    const cleanup = await operations.syncDocument({
      municipalityId: municipality.id,
      recordId: draft.id,
    })
    if (cleanup.access !== 'enabled' || cleanup.action !== 'deleted') {
      throw new Error(`Documents stale cleanup failed for ${municipality.key}.`)
    }
    observed[municipality.key] = visibleResult.value.hits.length
  }

  console.info('Documents search fleet proof passed.', {
    ...rebuilt,
    generation,
    municipalities: observed,
  })
} finally {
  await runtime.close()
}
