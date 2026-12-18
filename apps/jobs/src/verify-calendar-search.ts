import { createCalendarTestFixture } from '@dosvit/calendar/server/test-fixture'
import { loadLocalDatabaseConfig } from '@dosvit/database/local-config'
import { createLocalMunicipalityDatabaseRuntime } from '@dosvit/database/local-runtime'
import { testMunicipalities } from '@dosvit/database/test-municipality-fleet'
import {
  createMeilisearchClient,
  readMeilisearchConfig,
} from '@dosvit/search-meilisearch'
import { readImagorConfig } from '@dosvit/storage/config'

import {
  createCalendarSearchOperations,
  createRuntimeCalendarSearchDataSource,
} from './calendar-operations'

const environment = process.env
const runtime = createLocalMunicipalityDatabaseRuntime({
  applicationName: 'dosvit-calendar-search-proof',
  config: loadLocalDatabaseConfig(environment),
})

try {
  const client = createMeilisearchClient(readMeilisearchConfig(environment))
  const operations = createCalendarSearchOperations({
    client,
    dataSource: createRuntimeCalendarSearchDataSource(
      runtime,
      readImagorConfig(environment),
    ),
  })
  const generation = `proof_${Date.now().toString(36)}`
  const rebuilt = await operations.rebuildCalendar({ generation })
  const municipalities = (await runtime.listReadyMunicipalities()).filter(
    (municipality) =>
      municipality.enabledFeatures.some(
        (feature) => feature.key === 'calendar',
      ),
  )
  if (rebuilt.indexedMunicipalities !== municipalities.length) {
    throw new Error(
      'Calendar rebuild did not cover every enabled municipality.',
    )
  }

  const observed: Record<string, number> = {}
  for (const municipality of municipalities) {
    const seed = testMunicipalities.find(
      (candidate) => candidate.id === municipality.id,
    )
    if (!seed) {
      throw new Error(
        `Calendar proof has no fictional seed for ${municipality.key}.`,
      )
    }
    const fixture = createCalendarTestFixture(
      municipality.id,
      municipality.name,
      {
        id: seed.territorialUnit.id,
        label: seed.territorialUnit.name,
      },
      seed.seededAt,
    )
    const visible = fixture.events?.find((event) =>
      event.title.startsWith('Відкрита тестова зустріч'),
    )
    const future = fixture.events?.find(
      (event) =>
        event.state === 'published' && event.startAt.startsWith('2099'),
    )
    const draft = fixture.events?.find((event) => event.state === 'draft')
    if (!visible || !future || !draft) {
      throw new Error(
        `Calendar proof fixture is incomplete for ${municipality.key}.`,
      )
    }

    const visibleResult = await client.searchPublic({
      featureKey: 'calendar',
      municipalityId: municipality.id,
      locale: 'uk-UA',
      query: 'відкрита тестова зустріч',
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
        `Calendar search isolation failed for ${municipality.key}.`,
      )
    }

    const futureResult = await client.searchPublic({
      featureKey: 'calendar',
      municipalityId: municipality.id,
      locale: 'uk-UA',
      query: 'далека майбутня подія',
      limit: 20,
    })
    if (
      futureResult.status !== 'ok' ||
      futureResult.value.hits.length !== 1 ||
      futureResult.value.hits[0]?.recordId !== future.id
    ) {
      throw new Error(
        `Calendar future-event visibility failed for ${municipality.key}.`,
      )
    }

    const draftResult = await client.searchPublic({
      featureKey: 'calendar',
      municipalityId: municipality.id,
      locale: 'uk-UA',
      query: 'чернетка тестової події',
      limit: 20,
    })
    if (draftResult.status !== 'ok' || draftResult.value.hits.length !== 0) {
      throw new Error(`Calendar draft gating failed for ${municipality.key}.`)
    }

    const cleanup = await operations.syncCalendarEvent({
      municipalityId: municipality.id,
      recordId: draft.id,
    })
    if (cleanup.access !== 'enabled' || cleanup.action !== 'deleted') {
      throw new Error(`Calendar stale cleanup failed for ${municipality.key}.`)
    }
    observed[municipality.key] = visibleResult.value.hits.length
  }

  console.info('Calendar search fleet proof passed.', {
    ...rebuilt,
    generation,
    municipalities: observed,
  })
} finally {
  await runtime.close()
}
