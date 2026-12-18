import { loadLocalDatabaseConfig } from '@dosvit/database/local-config'
import { createLocalMunicipalityDatabaseRuntime } from '@dosvit/database/local-runtime'
import { createPetitionsTestFixture } from '@dosvit/petitions/server/test-fixture'
import {
  createMeilisearchClient,
  readMeilisearchConfig,
} from '@dosvit/search-meilisearch'

import {
  createPetitionsSearchOperations,
  createRuntimePetitionsSearchDataSource,
} from './petitions-operations'

const publicLifecycles = new Set([
  'collecting',
  'insufficient-support',
  'awaiting-response',
  'answered',
])

const environment = process.env
const runtime = createLocalMunicipalityDatabaseRuntime({
  applicationName: 'dosvit-petitions-search-proof',
  config: loadLocalDatabaseConfig(environment),
})

try {
  const client = createMeilisearchClient(readMeilisearchConfig(environment))
  const operations = createPetitionsSearchOperations({
    client,
    dataSource: createRuntimePetitionsSearchDataSource(runtime),
  })
  const generation = `proof_${Date.now().toString(36)}`
  const rebuilt = await operations.rebuildPetitions({ generation })
  const municipalities = (await runtime.listReadyMunicipalities()).filter(
    (municipality) =>
      municipality.enabledFeatures.some(
        (feature) => feature.key === 'petitions',
      ),
  )
  if (rebuilt.indexedMunicipalities !== municipalities.length) {
    throw new Error(
      'Petitions rebuild did not cover every enabled municipality.',
    )
  }

  const observed: Record<string, number> = {}
  let expectedDocuments = 0
  for (const municipality of municipalities) {
    const fixture = createPetitionsTestFixture(municipality.id)
    const publicIds = new Set(
      fixture.petitions
        .filter((petition) => publicLifecycles.has(petition.lifecycle))
        .map(({ id }) => id),
    )
    expectedDocuments += publicIds.size

    const visibleResult = await client.searchPublic({
      featureKey: 'petitions',
      municipalityId: municipality.id,
      locale: 'uk-UA',
      query: 'вигадана',
      limit: 50,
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
        `Petitions search isolation failed for ${municipality.key}.`,
      )
    }

    const privatePetition = fixture.petitions.find(
      (petition) => !publicLifecycles.has(petition.lifecycle),
    )
    if (privatePetition) {
      const hiddenResult = await client.searchPublic({
        featureKey: 'petitions',
        municipalityId: municipality.id,
        locale: 'uk-UA',
        query: privatePetition.bodyText,
        limit: 20,
      })
      if (
        hiddenResult.status !== 'ok' ||
        hiddenResult.value.hits.some(
          (hit) => hit.recordId === privatePetition.id,
        )
      ) {
        throw new Error(
          `Petitions private-record gating failed for ${municipality.key}.`,
        )
      }
      const cleanup = await operations.syncPetition({
        municipalityId: municipality.id,
        recordId: privatePetition.id,
      })
      if (cleanup.access !== 'enabled' || cleanup.action !== 'deleted') {
        throw new Error(
          `Petitions stale cleanup failed for ${municipality.key}.`,
        )
      }
    }

    const retainedIdentity = fixture.petitions[0]?.author.email
    if (retainedIdentity) {
      const identityResult = await client.searchPublic({
        featureKey: 'petitions',
        municipalityId: municipality.id,
        locale: 'uk-UA',
        query: retainedIdentity,
        limit: 20,
      })
      if (
        identityResult.status !== 'ok' ||
        identityResult.value.hits.some((hit) => publicIds.has(hit.recordId))
      ) {
        throw new Error(
          `Petitions identity privacy failed for ${municipality.key}.`,
        )
      }
    }
    observed[municipality.key] = visibleResult.value.hits.length
  }

  if (rebuilt.indexedDocuments !== expectedDocuments) {
    throw new Error(
      'Petitions rebuild document count does not match public data.',
    )
  }

  console.info('Petitions search fleet proof passed.', {
    ...rebuilt,
    generation,
    municipalities: observed,
  })
} finally {
  await runtime.close()
}
