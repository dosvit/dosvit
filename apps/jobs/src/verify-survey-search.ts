import { loadLocalDatabaseConfig } from '@dosvit/database/local-config'
import { createLocalMunicipalityDatabaseRuntime } from '@dosvit/database/local-runtime'
import {
  createMeilisearchClient,
  readMeilisearchConfig,
} from '@dosvit/search-meilisearch'
import { deriveSurveyLifecycle } from '@dosvit/survey/server'
import {
  createSurveyTestFixture,
  type SurveyTestFixture,
} from '@dosvit/survey/server/test-fixture'

import {
  createRuntimeSurveySearchDataSource,
  createSurveySearchOperations,
} from './survey-operations'

const fixtureSeededAt = new Date('2026-01-01T00:00:00.000Z')

const isSurveyPublicAt = (
  survey: SurveyTestFixture['surveys'][number],
  now: Date,
): boolean => {
  if (
    survey.visibility !== 'public' ||
    survey.startsAt === null ||
    survey.endsAt === null ||
    now.getTime() < Date.parse(survey.startsAt)
  ) {
    return false
  }
  const lifecycle = deriveSurveyLifecycle(survey, now)
  return lifecycle === 'active' || lifecycle === 'finished'
}

const environment = process.env
const runtime = createLocalMunicipalityDatabaseRuntime({
  applicationName: 'dosvit-survey-search-proof',
  config: loadLocalDatabaseConfig(environment),
})

try {
  const client = createMeilisearchClient(readMeilisearchConfig(environment))
  const proofClock = new Date()
  const operations = createSurveySearchOperations({
    client,
    dataSource: createRuntimeSurveySearchDataSource(runtime),
    now: () => proofClock,
  })
  const generation = `proof_${Date.now().toString(36)}`
  const rebuilt = await operations.rebuildSurvey({ generation })
  const municipalities = (await runtime.listReadyMunicipalities()).filter(
    (municipality) =>
      municipality.enabledFeatures.some((feature) => feature.key === 'survey'),
  )
  if (rebuilt.indexedMunicipalities !== municipalities.length) {
    throw new Error('Survey rebuild did not cover every enabled municipality.')
  }

  const observed: Record<string, number> = {}
  let expectedDocuments = 0
  for (const municipality of municipalities) {
    const fixture = createSurveyTestFixture(
      municipality.id,
      municipality.name,
      fixtureSeededAt,
    )
    const publicSurveys = fixture.surveys.filter((survey) =>
      isSurveyPublicAt(survey, proofClock),
    )
    const publicIds = new Set(publicSurveys.map(({ id }) => id))
    expectedDocuments += publicIds.size

    const visibleSurvey = publicSurveys[0]
    const visibleResult = await client.searchPublic({
      featureKey: 'survey',
      municipalityId: municipality.id,
      locale: 'uk-UA',
      query: visibleSurvey?.title ?? 'відсутнє вигадане опитування',
      limit: 50,
    })
    if (
      visibleResult.status !== 'ok' ||
      visibleResult.value.hits.some(
        (hit) =>
          hit.municipalityId !== municipality.id ||
          !publicIds.has(hit.recordId),
      ) ||
      (visibleSurvey !== undefined &&
        !visibleResult.value.hits.some(
          (hit) => hit.recordId === visibleSurvey.id,
        ))
    ) {
      throw new Error(`Survey search isolation failed for ${municipality.key}.`)
    }

    const privateSurvey = fixture.surveys.find(
      (survey) => !isSurveyPublicAt(survey, proofClock),
    )
    if (privateSurvey) {
      const hiddenResult = await client.searchPublic({
        featureKey: 'survey',
        municipalityId: municipality.id,
        locale: 'uk-UA',
        query: privateSurvey.title,
        limit: 20,
      })
      if (
        hiddenResult.status !== 'ok' ||
        hiddenResult.value.hits.some((hit) => hit.recordId === privateSurvey.id)
      ) {
        throw new Error(
          `Survey private-record gating failed for ${municipality.key}.`,
        )
      }
      const cleanup = await operations.syncSurvey({
        municipalityId: municipality.id,
        recordId: privateSurvey.id,
      })
      if (cleanup.access !== 'enabled' || cleanup.action !== 'deleted') {
        throw new Error(`Survey stale cleanup failed for ${municipality.key}.`)
      }
    }

    const retainedActorDisplayName = fixture.submissions?.[0]?.actor.displayName
    if (retainedActorDisplayName) {
      const retainedActorSearchToken =
        retainedActorDisplayName.split(/\s+/u).at(-1) ??
        retainedActorDisplayName
      const identityResult = await client.searchPublic({
        featureKey: 'survey',
        municipalityId: municipality.id,
        locale: 'uk-UA',
        query: retainedActorSearchToken,
        limit: 20,
      })
      if (
        identityResult.status !== 'ok' ||
        identityResult.value.hits.some((hit) => publicIds.has(hit.recordId))
      ) {
        throw new Error(
          `Survey respondent privacy failed for ${municipality.key}.`,
        )
      }
    }
    observed[municipality.key] = visibleResult.value.hits.length
  }

  if (rebuilt.indexedDocuments !== expectedDocuments) {
    throw new Error('Survey rebuild document count does not match public data.')
  }

  console.info('Survey search fleet proof passed.', {
    ...rebuilt,
    generation,
    proofClock: proofClock.toISOString(),
    municipalities: observed,
  })
} finally {
  await runtime.close()
}
