import { loadLocalDatabaseConfig } from '@dosvit/database/local-config'
import { createLocalMunicipalityDatabaseRuntime } from '@dosvit/database/local-runtime'
import { createJobsTestFixture } from '@dosvit/jobs-feature/server/test-fixture'
import {
  createMeilisearchClient,
  readMeilisearchConfig,
} from '@dosvit/search-meilisearch'

import {
  createJobsFeatureSearchOperations,
  createRuntimeJobsSearchDataSource,
} from './jobs-feature-operations'

const publicStates = new Set(['published', 'archived'])
const fixtureSeededAt = new Date('2026-01-01T00:00:00.000Z')
const environment = process.env
const runtime = createLocalMunicipalityDatabaseRuntime({
  applicationName: 'dosvit-jobs-feature-search-proof',
  config: loadLocalDatabaseConfig(environment),
})

try {
  const client = createMeilisearchClient(readMeilisearchConfig(environment))
  const operations = createJobsFeatureSearchOperations({
    client,
    dataSource: createRuntimeJobsSearchDataSource(runtime),
  })
  const generation = `proof_${Date.now().toString(36)}`
  const rebuilt = await operations.rebuildJobs({ generation })
  const municipalities = (await runtime.listReadyMunicipalities()).filter(
    (municipality) =>
      municipality.enabledFeatures.some((feature) => feature.key === 'jobs'),
  )
  if (rebuilt.indexedMunicipalities !== municipalities.length) {
    throw new Error('Jobs rebuild did not cover every enabled municipality.')
  }

  const observed: Record<string, number> = {}
  let expectedDocuments = 0
  for (const municipality of municipalities) {
    const territorialUnits = await runtime.listMunicipalityTerritorialUnits(
      municipality.id,
    )
    const territorialUnit =
      territorialUnits.find(({ isAdministrativeCentre }) =>
        Boolean(isAdministrativeCentre),
      ) ?? territorialUnits[0]
    if (!territorialUnit) {
      throw new Error(
        `Jobs search proof requires a territorial unit for ${municipality.key}.`,
      )
    }
    const fixture = createJobsTestFixture(
      municipality.id,
      municipality.name,
      { id: territorialUnit.id, label: territorialUnit.label },
      fixtureSeededAt,
    )
    const publicIds = new Set(
      fixture.vacancies
        .filter((vacancy) => publicStates.has(vacancy.state))
        .map(({ id }) => id),
    )
    expectedDocuments += publicIds.size

    const visibleResult = await client.searchPublic({
      featureKey: 'jobs',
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
      throw new Error(`Jobs search isolation failed for ${municipality.key}.`)
    }

    const privateVacancy = fixture.vacancies.find(
      (vacancy) => !publicStates.has(vacancy.state),
    )
    if (privateVacancy) {
      const hiddenResult = await client.searchPublic({
        featureKey: 'jobs',
        municipalityId: municipality.id,
        locale: 'uk-UA',
        query: privateVacancy.title,
        limit: 20,
      })
      if (
        hiddenResult.status !== 'ok' ||
        hiddenResult.value.hits.some(
          (hit) => hit.recordId === privateVacancy.id,
        )
      ) {
        throw new Error(
          `Jobs private-record gating failed for ${municipality.key}.`,
        )
      }
      const cleanup = await operations.syncVacancy({
        municipalityId: municipality.id,
        recordId: privateVacancy.id,
      })
      if (cleanup.access !== 'enabled' || cleanup.action !== 'deleted') {
        throw new Error(`Jobs stale cleanup failed for ${municipality.key}.`)
      }
    }

    const retainedIdentity = fixture.members[0]?.email
    if (retainedIdentity) {
      const identityResult = await client.searchPublic({
        featureKey: 'jobs',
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
          `Jobs applicant privacy failed for ${municipality.key}.`,
        )
      }
    }
    observed[municipality.key] = visibleResult.value.hits.length
  }

  if (rebuilt.indexedDocuments !== expectedDocuments) {
    throw new Error('Jobs rebuild document count does not match public data.')
  }

  console.info('Jobs feature search fleet proof passed.', {
    ...rebuilt,
    generation,
    municipalities: observed,
  })
} finally {
  await runtime.close()
}
