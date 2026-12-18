import { loadLocalDatabaseConfig } from '@dosvit/database/local-config'
import { createLocalMunicipalityDatabaseRuntime } from '@dosvit/database/local-runtime'
import {
  createInvestmentProjectsTestFixture,
  isInvestmentProjectPublic,
} from '@dosvit/invest-projects/server'
import {
  createMeilisearchClient,
  readMeilisearchConfig,
} from '@dosvit/search-meilisearch'

import {
  createInvestmentProjectsSearchOperations,
  createRuntimeInvestmentProjectsSearchDataSource,
} from './investment-projects-operations'

const fixtureSeededAt = new Date('2026-01-01T00:00:00.000Z')
const environment = process.env
const runtime = createLocalMunicipalityDatabaseRuntime({
  applicationName: 'dosvit-investment-projects-search-proof',
  config: loadLocalDatabaseConfig(environment),
})

try {
  const client = createMeilisearchClient(readMeilisearchConfig(environment))
  const operations = createInvestmentProjectsSearchOperations({
    client,
    dataSource: createRuntimeInvestmentProjectsSearchDataSource(runtime),
  })
  const generation = `proof_${Date.now().toString(36)}`
  const rebuilt = await operations.rebuildInvestmentProjects({ generation })
  const municipalities = (await runtime.listReadyMunicipalities()).filter(
    (municipality) =>
      municipality.enabledFeatures.some(
        (feature) => feature.key === 'invest-projects',
      ),
  )
  if (rebuilt.indexedMunicipalities !== municipalities.length) {
    throw new Error(
      'Investment Projects rebuild did not cover every enabled municipality.',
    )
  }

  const observed: Record<string, number> = {}
  let expectedDocuments = 0
  for (const municipality of municipalities) {
    const fixture = createInvestmentProjectsTestFixture(
      municipality.id,
      municipality.name,
      fixtureSeededAt,
    )
    const publicIds = new Set(
      (fixture.projects ?? [])
        .filter(isInvestmentProjectPublic)
        .map(({ id }) => id),
    )
    expectedDocuments += publicIds.size

    const visibleResult = await client.searchPublic({
      featureKey: 'invest-projects',
      municipalityId: municipality.id,
      locale: 'uk-UA',
      query: 'повністю вигаданий інвестиційний проєкт',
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
        `Investment Projects search isolation failed for ${municipality.key}.`,
      )
    }

    const privateProject = (fixture.projects ?? []).find(
      (project) => !isInvestmentProjectPublic(project),
    )
    if (privateProject) {
      const hiddenResult = await client.searchPublic({
        featureKey: 'invest-projects',
        municipalityId: municipality.id,
        locale: 'uk-UA',
        query: privateProject.title,
        limit: 20,
      })
      if (
        hiddenResult.status !== 'ok' ||
        hiddenResult.value.hits.some(
          (hit) => hit.recordId === privateProject.id,
        )
      ) {
        throw new Error(
          `Investment Projects private-record gating failed for ${municipality.key}.`,
        )
      }
      const cleanup = await operations.syncProject({
        municipalityId: municipality.id,
        recordId: privateProject.id,
      })
      if (cleanup.access !== 'enabled' || cleanup.action !== 'deleted') {
        throw new Error(
          `Investment Projects stale cleanup failed for ${municipality.key}.`,
        )
      }
    }

    const retainedObjectUrl = fixture.objectFixtures[0]?.object.downloadUrl
    if (retainedObjectUrl) {
      const objectResult = await client.searchPublic({
        featureKey: 'invest-projects',
        municipalityId: municipality.id,
        locale: 'uk-UA',
        query: retainedObjectUrl,
        limit: 20,
      })
      if (
        objectResult.status !== 'ok' ||
        objectResult.value.hits.some((hit) => publicIds.has(hit.recordId))
      ) {
        throw new Error(
          `Investment Projects object privacy failed for ${municipality.key}.`,
        )
      }
    }
    observed[municipality.key] = visibleResult.value.hits.length
  }

  if (rebuilt.indexedDocuments !== expectedDocuments) {
    throw new Error(
      'Investment Projects rebuild document count does not match public data.',
    )
  }

  console.info('Investment Projects search fleet proof passed.', {
    ...rebuilt,
    generation,
    municipalities: observed,
  })
} finally {
  await runtime.close()
}
