import { loadLocalDatabaseConfig } from '@dosvit/database/local-config'
import { createLocalMunicipalityDatabaseRuntime } from '@dosvit/database/local-runtime'
import {
  createPublicDiscussionsSearchRecordId,
  type PublicDiscussionsSearchRecordKind,
} from '@dosvit/public-discussions/server'
import {
  createPublicDiscussionsTestFixture,
  type PublicDiscussionsTestFixture,
} from '@dosvit/public-discussions/server/test-fixture'
import {
  createMeilisearchClient,
  readMeilisearchConfig,
} from '@dosvit/search-meilisearch'
import { readImagorConfig } from '@dosvit/storage/config'

import {
  createPublicDiscussionsSearchOperations,
  createRuntimePublicDiscussionsSearchDataSource,
} from './public-discussions-operations'

const fixtureSeededAt = new Date('2026-01-01T00:00:00.000Z')

type ExpectedRecord = {
  readonly kind: PublicDiscussionsSearchRecordKind
  readonly publicFrom: string | null
  readonly recordId: string
  readonly searchRecordId: string
  readonly title: string
}

const expectedPublicRecords = (
  fixture: PublicDiscussionsTestFixture,
): readonly ExpectedRecord[] => {
  const categories = new Map(
    fixture.categories.map((category) => [category.id, category]),
  )
  const types = new Map(fixture.types.map((type) => [type.id, type]))
  const tags = new Map(fixture.tags.map((tag) => [tag.id, tag]))

  const acts = fixture.acts
    .filter(
      (act) =>
        act.visibility === 'public' &&
        act.lifecycle !== 'draft' &&
        act.archivedAt === null &&
        categories.get(act.categoryId)?.isActive === true &&
        types.get(act.typeId)?.isActive === true &&
        act.tagIds.every((id) => tags.get(id)?.isActive === true),
    )
    .map((act) => ({
      kind: 'act' as const,
      publicFrom: act.opensAt,
      recordId: act.id,
      searchRecordId: createPublicDiscussionsSearchRecordId('act', act.id),
      title: act.title,
    }))
  const consultations = fixture.consultations
    .filter(
      (consultation) =>
        consultation.visibility === 'public' &&
        consultation.archivedAt === null,
    )
    .map((consultation) => ({
      kind: 'consultation' as const,
      publicFrom: null,
      recordId: consultation.id,
      searchRecordId: createPublicDiscussionsSearchRecordId(
        'consultation',
        consultation.id,
      ),
      title: consultation.title,
    }))
  return [...acts, ...consultations]
}

const environment = process.env
const runtime = createLocalMunicipalityDatabaseRuntime({
  applicationName: 'dosvit-public-discussions-search-proof',
  config: loadLocalDatabaseConfig(environment),
})

try {
  const client = createMeilisearchClient(readMeilisearchConfig(environment))
  const proofClock = new Date()
  const operations = createPublicDiscussionsSearchOperations({
    client,
    dataSource: createRuntimePublicDiscussionsSearchDataSource(
      runtime,
      readImagorConfig(environment),
    ),
    now: () => proofClock,
  })
  const generation = `proof_${Date.now().toString(36)}`
  const rebuilt = await operations.rebuildPublicDiscussions({ generation })
  const municipalities = (await runtime.listReadyMunicipalities()).filter(
    (municipality) =>
      municipality.enabledFeatures.some(
        (feature) => feature.key === 'public-discussions',
      ),
  )
  if (rebuilt.indexedMunicipalities !== municipalities.length) {
    throw new Error(
      'Public Discussions rebuild did not cover every enabled municipality.',
    )
  }

  const observed: Record<string, number> = {}
  let expectedDocuments = 0
  for (const municipality of municipalities) {
    const fixture = createPublicDiscussionsTestFixture(
      municipality.id,
      municipality.name,
      fixtureSeededAt,
    )
    const publicRecords = expectedPublicRecords(fixture)
    const publicIds = new Set(
      publicRecords.map(({ searchRecordId }) => searchRecordId),
    )
    expectedDocuments += publicIds.size

    const visibleRecord = publicRecords.find(
      ({ publicFrom }) =>
        publicFrom === null || Date.parse(publicFrom) <= proofClock.getTime(),
    )
    const visibleResult = await client.searchPublic({
      featureKey: 'public-discussions',
      municipalityId: municipality.id,
      locale: 'uk-UA',
      query: visibleRecord?.title ?? 'відсутнє вигадане обговорення',
      limit: 50,
    })
    if (
      visibleResult.status !== 'ok' ||
      visibleResult.value.hits.some(
        (hit) =>
          hit.municipalityId !== municipality.id ||
          !publicIds.has(hit.recordId),
      ) ||
      (visibleRecord !== undefined &&
        !visibleResult.value.hits.some(
          (hit) => hit.recordId === visibleRecord.searchRecordId,
        ))
    ) {
      throw new Error(
        `Public Discussions search isolation failed for ${municipality.key}.`,
      )
    }

    const unavailableRecord = publicRecords.find(
      ({ publicFrom }) =>
        publicFrom !== null && Date.parse(publicFrom) > proofClock.getTime(),
    )
    if (unavailableRecord) {
      const unavailableResult = await client.searchPublic({
        featureKey: 'public-discussions',
        municipalityId: municipality.id,
        locale: 'uk-UA',
        query: unavailableRecord.title,
        limit: 20,
      })
      if (
        unavailableResult.status !== 'ok' ||
        unavailableResult.value.hits.some(
          (hit) => hit.recordId === unavailableRecord.searchRecordId,
        )
      ) {
        throw new Error(
          `Public Discussions availability gating failed for ${municipality.key}.`,
        )
      }
    }

    const privateAct = fixture.acts.find(
      (act) =>
        !publicIds.has(createPublicDiscussionsSearchRecordId('act', act.id)),
    )
    if (privateAct) {
      const hiddenResult = await client.searchPublic({
        featureKey: 'public-discussions',
        municipalityId: municipality.id,
        locale: 'uk-UA',
        query: privateAct.title,
        limit: 20,
      })
      const privateSearchRecordId = createPublicDiscussionsSearchRecordId(
        'act',
        privateAct.id,
      )
      if (
        hiddenResult.status !== 'ok' ||
        hiddenResult.value.hits.some(
          (hit) => hit.recordId === privateSearchRecordId,
        )
      ) {
        throw new Error(
          `Public Discussions private Act gating failed for ${municipality.key}.`,
        )
      }
      const cleanup = await operations.syncPublicDiscussionRecord({
        municipalityId: municipality.id,
        kind: 'act',
        recordId: privateAct.id,
      })
      if (cleanup.access !== 'enabled' || cleanup.action !== 'deleted') {
        throw new Error(
          `Public Discussions stale Act cleanup failed for ${municipality.key}.`,
        )
      }
    }

    const privateConsultation = fixture.consultations.find(
      (consultation) =>
        !publicIds.has(
          createPublicDiscussionsSearchRecordId(
            'consultation',
            consultation.id,
          ),
        ),
    )
    if (privateConsultation) {
      const cleanup = await operations.syncPublicDiscussionRecord({
        municipalityId: municipality.id,
        kind: 'consultation',
        recordId: privateConsultation.id,
      })
      if (cleanup.access !== 'enabled' || cleanup.action !== 'deleted') {
        throw new Error(
          `Public Discussions stale Consultation cleanup failed for ${municipality.key}.`,
        )
      }
    }

    const retainedActor = fixture.comments.find(
      (comment) => comment.actor.id === fixture.ids.firstActor,
    )?.actor
    if (retainedActor) {
      const retainedActorSearchToken =
        retainedActor.displayName.split(/\s+/u).at(-1) ??
        retainedActor.displayName
      const identityResult = await client.searchPublic({
        featureKey: 'public-discussions',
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
          `Public Discussions participant privacy failed for ${municipality.key}.`,
        )
      }
    }
    observed[municipality.key] = visibleResult.value.hits.length
  }

  if (rebuilt.indexedDocuments !== expectedDocuments) {
    throw new Error(
      'Public Discussions rebuild document count does not match public data.',
    )
  }

  console.info('Public Discussions search fleet proof passed.', {
    ...rebuilt,
    generation,
    proofClock: proofClock.toISOString(),
    municipalities: observed,
  })
} finally {
  await runtime.close()
}
