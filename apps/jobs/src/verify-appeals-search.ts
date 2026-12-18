import { createAppealsTestFixture } from '@dosvit/appeals/server/test-fixture'
import { loadLocalDatabaseConfig } from '@dosvit/database/local-config'
import { createLocalMunicipalityDatabaseRuntime } from '@dosvit/database/local-runtime'
import { testMunicipalities } from '@dosvit/database/test-municipality-fleet'
import {
  createMeilisearchClient,
  readMeilisearchConfig,
} from '@dosvit/search-meilisearch'

import {
  createAppealsSearchOperations,
  createRuntimeAppealsSearchDataSource,
} from './appeals-operations'

const environment = process.env
const runtime = createLocalMunicipalityDatabaseRuntime({
  applicationName: 'dosvit-appeals-search-proof',
  config: loadLocalDatabaseConfig(environment),
})

try {
  const client = createMeilisearchClient(readMeilisearchConfig(environment))
  const operations = createAppealsSearchOperations({
    client,
    dataSource: createRuntimeAppealsSearchDataSource(runtime),
  })
  const generation = `proof_${Date.now().toString(36)}`
  const rebuilt = await operations.rebuildAppeals({ generation })
  const municipalities = (await runtime.listReadyMunicipalities()).filter(
    (municipality) =>
      municipality.enabledFeatures.some((feature) => feature.key === 'appeals'),
  )
  if (rebuilt.indexedMunicipalities !== municipalities.length) {
    throw new Error('Appeals rebuild did not cover every enabled municipality.')
  }

  const observed: Record<string, number> = {}
  let expectedDocuments = 0
  for (const municipality of municipalities) {
    const seed = testMunicipalities.find(
      (candidate) => candidate.id === municipality.id,
    )
    if (!seed) {
      throw new Error(
        `Appeals proof has no fictional seed for ${municipality.key}.`,
      )
    }
    const fixture = createAppealsTestFixture(
      municipality.id,
      municipality.name,
      seed.seededAt,
    )
    const publicIds = new Set(
      fixture.appeals
        .filter(
          (appeal) =>
            appeal.isPublic &&
            fixture.statuses.some(
              (status) => status.id === appeal.statusId && status.isPublic,
            ),
        )
        .map(({ id }) => id),
    )
    expectedDocuments += publicIds.size

    const visibleResult = await client.searchPublic({
      featureKey: 'appeals',
      municipalityId: municipality.id,
      locale: 'uk-UA',
      query: 'повністю вигадана',
      limit: 20,
    })
    if (
      visibleResult.status !== 'ok' ||
      visibleResult.value.hits.some(
        (hit) =>
          hit.municipalityId !== municipality.id ||
          !publicIds.has(hit.recordId),
      ) ||
      (publicIds.size > 0 && visibleResult.value.hits.length < 1)
    ) {
      throw new Error(
        `Appeals search isolation failed for ${municipality.key}.`,
      )
    }

    const privateAppeal = fixture.appeals.find((appeal) => !appeal.isPublic)
    if (privateAppeal) {
      const hiddenResult = await client.searchPublic({
        featureKey: 'appeals',
        municipalityId: municipality.id,
        locale: 'uk-UA',
        query: privateAppeal.bodyText,
        limit: 20,
      })
      if (
        hiddenResult.status !== 'ok' ||
        hiddenResult.value.hits.some((hit) => hit.recordId === privateAppeal.id)
      ) {
        throw new Error(
          `Appeals private-record gating failed for ${municipality.key}.`,
        )
      }
      const cleanup = await operations.syncAppeal({
        municipalityId: municipality.id,
        recordId: privateAppeal.id,
      })
      if (cleanup.access !== 'enabled' || cleanup.action !== 'deleted') {
        throw new Error(`Appeals stale cleanup failed for ${municipality.key}.`)
      }
    }
    observed[municipality.key] = visibleResult.value.hits.length
  }

  if (rebuilt.indexedDocuments !== expectedDocuments) {
    throw new Error(
      'Appeals rebuild document count does not match public data.',
    )
  }

  console.info('Appeals search fleet proof passed.', {
    ...rebuilt,
    generation,
    municipalities: observed,
  })
} finally {
  await runtime.close()
}
