import { loadLocalDatabaseConfig } from '@dosvit/database/local-config'
import { createLocalMunicipalityDatabaseRuntime } from '@dosvit/database/local-runtime'
import { testMunicipalities } from '@dosvit/database/test-municipality-fleet'
import {
  createMeilisearchClient,
  readMeilisearchConfig,
} from '@dosvit/search-meilisearch'
import { createServicesTestFixture } from '@dosvit/services/server/test-fixture'
import { readImagorConfig } from '@dosvit/storage/config'

import {
  createRuntimeServicesSearchDataSource,
  createServicesSearchOperations,
} from './services-operations'

const environment = process.env
const runtime = createLocalMunicipalityDatabaseRuntime({
  applicationName: 'dosvit-services-search-proof',
  config: loadLocalDatabaseConfig(environment),
})

try {
  const client = createMeilisearchClient(readMeilisearchConfig(environment))
  const operations = createServicesSearchOperations({
    client,
    dataSource: createRuntimeServicesSearchDataSource(
      runtime,
      readImagorConfig(environment),
    ),
  })
  const generation = `proof_${Date.now().toString(36)}`
  const rebuilt = await operations.rebuildServices({ generation })
  const municipalities = (await runtime.listReadyMunicipalities()).filter(
    (municipality) =>
      municipality.enabledFeatures.some(
        (feature) => feature.key === 'services',
      ),
  )
  if (rebuilt.indexedMunicipalities !== municipalities.length) {
    throw new Error(
      'Services rebuild did not cover every enabled municipality.',
    )
  }

  const observed: Record<string, number> = {}
  for (const municipality of municipalities) {
    const seed = testMunicipalities.find(
      (candidate) => candidate.id === municipality.id,
    )
    if (!seed) {
      throw new Error(
        `Services proof has no fictional seed for ${municipality.key}.`,
      )
    }
    const fixture = createServicesTestFixture(
      municipality.id,
      municipality.name,
      seed.seededAt,
    )
    const visible = fixture.items.find(
      (item) => item.state === 'published' && item.kind === 'internal',
    )
    const external = fixture.items.find(
      (item) => item.state === 'published' && item.kind === 'external',
    )
    const draft = fixture.items.find((item) => item.state === 'draft')
    const archived = fixture.items.find((item) => item.state === 'archived')
    if (!visible || !external || !draft || !archived) {
      throw new Error(
        `Services proof fixture is incomplete for ${municipality.key}.`,
      )
    }

    const visibleResult = await client.searchPublic({
      featureKey: 'services',
      municipalityId: municipality.id,
      locale: 'uk-UA',
      query: 'отримання тестового витягу',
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
        `Services search isolation failed for ${municipality.key}.`,
      )
    }

    for (const [query, record] of [
      ['зовнішній тестовий сервіс', external],
      ['чернетка тестової послуги', draft],
      ['архівна тестова послуга', archived],
    ] as const) {
      const hiddenResult = await client.searchPublic({
        featureKey: 'services',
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
          `Services hidden-record gating failed for ${municipality.key}:${record.id}.`,
        )
      }
    }

    const cleanup = await operations.syncService({
      municipalityId: municipality.id,
      recordId: draft.id,
    })
    if (cleanup.access !== 'enabled' || cleanup.action !== 'deleted') {
      throw new Error(`Services stale cleanup failed for ${municipality.key}.`)
    }
    observed[municipality.key] = visibleResult.value.hits.length
  }

  console.info('Services search fleet proof passed.', {
    ...rebuilt,
    generation,
    municipalities: observed,
  })
} finally {
  await runtime.close()
}
