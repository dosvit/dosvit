import { loadLocalDatabaseConfig } from '@dosvit/database/local-config'
import { createLocalMunicipalityDatabaseRuntime } from '@dosvit/database/local-runtime'
import { createEnterprisesRegistryTestFixture } from '@dosvit/enterprises-registry/server/test-fixture'
import {
  createMeilisearchClient,
  readMeilisearchConfig,
} from '@dosvit/search-meilisearch'

import {
  createEnterprisesRegistrySearchOperations,
  createRuntimeEnterprisesRegistrySearchDataSource,
} from './enterprises-registry-operations'

const fixtureSeededAt = new Date('2026-01-01T00:00:00.000Z')
const environment = process.env
const runtime = createLocalMunicipalityDatabaseRuntime({
  applicationName: 'dosvit-enterprises-registry-search-proof',
  config: loadLocalDatabaseConfig(environment),
})

try {
  const client = createMeilisearchClient(readMeilisearchConfig(environment))
  const operations = createEnterprisesRegistrySearchOperations({
    client,
    dataSource: createRuntimeEnterprisesRegistrySearchDataSource(runtime),
  })
  const generation = `proof_${Date.now().toString(36)}`
  const rebuilt = await operations.rebuildEnterprisesRegistry({ generation })
  const municipalities = (await runtime.listReadyMunicipalities()).filter(
    (municipality) =>
      municipality.enabledFeatures.some(
        (feature) => feature.key === 'enterprises-registry',
      ),
  )
  if (rebuilt.indexedMunicipalities !== municipalities.length) {
    throw new Error(
      'Enterprises Registry rebuild did not cover every enabled municipality.',
    )
  }

  const observed: Record<string, number> = {}
  let expectedDocuments = 0
  for (const municipality of municipalities) {
    const fixture = createEnterprisesRegistryTestFixture(
      municipality.id,
      municipality.name,
      fixtureSeededAt,
    )
    const publicEnterprises = fixture.enterprises.filter(
      (enterprise) =>
        enterprise.status === 'active' &&
        enterprise.publishedAt !== null &&
        enterprise.archivedAt === null,
    )
    const publicIds = new Set(publicEnterprises.map(({ id }) => id))
    expectedDocuments += publicIds.size

    const visibleEnterprise = publicEnterprises[0]
    const visibleResult = await client.searchPublic({
      featureKey: 'enterprises-registry',
      municipalityId: municipality.id,
      locale: 'uk-UA',
      query: visibleEnterprise?.title ?? 'відсутнє вигадане підприємство',
      limit: 50,
    })
    if (
      visibleResult.status !== 'ok' ||
      visibleResult.value.hits.some(
        (hit) =>
          hit.municipalityId !== municipality.id ||
          !publicIds.has(hit.recordId),
      ) ||
      (visibleEnterprise !== undefined &&
        !visibleResult.value.hits.some(
          (hit) => hit.recordId === visibleEnterprise.id,
        ))
    ) {
      throw new Error(
        `Enterprises Registry search isolation failed for ${municipality.key}.`,
      )
    }

    const privateEnterprise = fixture.enterprises.find(
      (enterprise) => !publicIds.has(enterprise.id),
    )
    if (privateEnterprise) {
      const hiddenResult = await client.searchPublic({
        featureKey: 'enterprises-registry',
        municipalityId: municipality.id,
        locale: 'uk-UA',
        query: privateEnterprise.title,
        limit: 20,
      })
      if (
        hiddenResult.status !== 'ok' ||
        hiddenResult.value.hits.some(
          (hit) => hit.recordId === privateEnterprise.id,
        )
      ) {
        throw new Error(
          `Enterprises Registry private-record gating failed for ${municipality.key}.`,
        )
      }
      const cleanup = await operations.syncEnterprise({
        municipalityId: municipality.id,
        recordId: privateEnterprise.id,
      })
      if (cleanup.access !== 'enabled' || cleanup.action !== 'deleted') {
        throw new Error(
          `Enterprises Registry stale cleanup failed for ${municipality.key}.`,
        )
      }
    }

    const retainedEmail = publicEnterprises[0]?.emails[0]
    if (retainedEmail) {
      const identityResult = await client.searchPublic({
        featureKey: 'enterprises-registry',
        municipalityId: municipality.id,
        locale: 'uk-UA',
        query: retainedEmail,
        limit: 20,
      })
      if (
        identityResult.status !== 'ok' ||
        identityResult.value.hits.some((hit) => publicIds.has(hit.recordId))
      ) {
        throw new Error(
          `Enterprises Registry contact privacy failed for ${municipality.key}.`,
        )
      }
    }
    observed[municipality.key] = visibleResult.value.hits.length
  }

  if (rebuilt.indexedDocuments !== expectedDocuments) {
    throw new Error(
      'Enterprises Registry rebuild document count does not match public data.',
    )
  }

  console.info('Enterprises Registry search fleet proof passed.', {
    ...rebuilt,
    generation,
    municipalities: observed,
  })
} finally {
  await runtime.close()
}
