import type { RebuildFeatureIndexInput } from '@dosvit/search-meilisearch'
import { describe, expect, it, vi } from 'vitest'

import { createInMemorySurveyRepository } from './in-memory-repository'
import {
  createSurveySearchProjection,
  loadSurveySearchProjection,
  loadSurveySearchProjections,
  rebuildSurveySearchIndex,
  syncSurveySearchProjection,
} from './search-projection'
import { createSurveyTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const secondMunicipalityId = '00000000-0000-4000-8000-000000000101'
const now = new Date('2026-08-15T12:00:00.000Z')
const fixture = createSurveyTestFixture(
  municipalityId,
  'Тестова громада',
  new Date('2026-01-01T00:00:00.000Z'),
)

const task = {
  uid: 1,
  status: 'succeeded',
  type: 'documentAdditionOrUpdate',
} as const

const createClient = () => ({
  addOrUpdateDocuments: vi.fn(async () => task),
  deleteDocuments: vi.fn(async () => task),
  ensureFeatureIndex: vi.fn(async () => 'dosvit_survey_v1'),
  getIndexOrNull: vi.fn(async () => ({
    uid: 'dosvit_survey_v1',
    primaryKey: 'id',
  })),
  rebuildFeatureIndex: vi.fn(async (input: RebuildFeatureIndexInput) => ({
    liveIndexUid: 'dosvit_survey_v1',
    indexedDocuments: input.documents.length,
  })),
})

describe('Survey search projection', () => {
  it('projects only the public description, category, and questionnaire', async () => {
    const survey = await createInMemorySurveyRepository(fixture).findPublic(
      fixture.ids.activeSurvey,
      now,
    )
    if (!survey) throw new Error('Public Survey fixture is missing.')

    const projection = createSurveySearchProjection(municipalityId, survey)

    expect(projection).toMatchObject({
      id: `${municipalityId}_${survey.id}`,
      municipalityId,
      featureKey: 'survey',
      recordId: survey.id,
      visibility: 'public',
      publicationState: 'published',
      path: `/survey/show/${survey.id}`,
      title: survey.title,
      summary: `${survey.category.name} · Триває`,
      publishedAtUnix: Math.floor(Date.parse(survey.startsAt) / 1_000),
      sourceVersion: Date.parse(survey.updatedAt),
    })
    expect(projection.text).toContain('Повністю вигаданий опис опитування')
    expect(projection.text).toContain(
      'Який тестовий простір варто облаштувати першим?',
    )
    expect(projection.text).toContain('Навчальний сад')
    expect(projection.text).toContain('Додайте коротку вигадану пропозицію')
    expect(projection.text).not.toContain('<p>')
    expect(projection.keywords).toEqual(
      expect.arrayContaining([
        'active',
        'Триває',
        survey.category.slug,
        survey.category.name,
        `category:${survey.category.id}`,
      ]),
    )
  })

  it('never copies submissions, free-text answers, demographics, comments, or actors', async () => {
    const survey = await createInMemorySurveyRepository(fixture).findPublic(
      fixture.ids.activeSurvey,
      now,
    )
    if (!survey) throw new Error('Public Survey fixture is missing.')

    const serialized = JSON.stringify(
      createSurveySearchProjection(municipalityId, survey),
    )
    const privateValues = [
      ...(fixture.submissions ?? []).flatMap(({ actor, submission }) => [
        actor.id,
        actor.displayName,
        submission.id,
        submission.submittedAt,
        ...submission.answers.flatMap((answer) =>
          answer.type === 'text' ? [answer.id, answer.text] : [answer.id],
        ),
        ...(submission.demographics
          ? [
              submission.demographics.ageBand,
              submission.demographics.gender,
              submission.demographics.consentVersion,
              submission.demographics.capturedAt,
            ]
          : []),
      ]),
      ...(fixture.comments ?? []).flatMap((comment) => [
        comment.id,
        comment.actor.id,
        comment.actor.displayName,
        comment.message,
      ]),
      ...(fixture.reactions ?? []).flatMap((reaction) => [
        reaction.actor.id,
        reaction.actor.displayName,
      ]),
    ]

    for (const value of privateValues) {
      expect(serialized).not.toContain(value)
    }
    for (const field of [
      'participantCount',
      'commentsCount',
      'collectsDemographics',
      'resultsAvailable',
      'legacyId',
    ]) {
      expect(serialized).not.toContain(field)
    }
  })

  it('loads all and only currently public active or finished Surveys', async () => {
    const projections = await loadSurveySearchProjections(
      createInMemorySurveyRepository(fixture),
      municipalityId,
      now,
    )
    const secondFixture = createSurveyTestFixture(
      secondMunicipalityId,
      'Вигадана громада Веселка',
      new Date('2026-01-01T00:00:00.000Z'),
    )
    const secondProjections = await loadSurveySearchProjections(
      createInMemorySurveyRepository(secondFixture),
      secondMunicipalityId,
      now,
    )

    expect(projections.map(({ recordId }) => recordId).sort()).toEqual(
      [fixture.ids.activeSurvey, fixture.ids.finishedSurvey].sort(),
    )
    expect(secondProjections).toHaveLength(1)
    expect(
      secondProjections.some(
        ({ recordId }) => recordId === secondFixture.ids.scheduledSurvey,
      ),
    ).toBe(false)
    await expect(
      loadSurveySearchProjection(
        createInMemorySurveyRepository(fixture),
        municipalityId,
        fixture.ids.draftSurvey,
        now,
      ),
    ).resolves.toBeNull()
  })

  it('re-reads visibility and removes a stale private projection', async () => {
    const client = createClient()

    await expect(
      syncSurveySearchProjection({
        client,
        municipalityId,
        now,
        recordId: fixture.ids.draftSurvey,
        repository: createInMemorySurveyRepository(fixture),
      }),
    ).resolves.toEqual({
      action: 'deleted',
      recordId: fixture.ids.draftSurvey,
    })
    expect(client.deleteDocuments).toHaveBeenCalledWith(
      'survey',
      [`${municipalityId}_${fixture.ids.draftSurvey}`],
      1,
    )
  })

  it('atomically rebuilds a sorted fleet index at one fixed clock', async () => {
    const secondFixture = createSurveyTestFixture(
      secondMunicipalityId,
      'Вигадана громада Веселка',
      new Date('2026-01-01T00:00:00.000Z'),
    )
    const client = createClient()

    await expect(
      rebuildSurveySearchIndex({
        client,
        generation: 'testseed_20260801',
        municipalities: [
          {
            id: municipalityId,
            repository: createInMemorySurveyRepository(fixture),
          },
          {
            id: secondMunicipalityId,
            repository: createInMemorySurveyRepository(secondFixture),
          },
        ],
        now,
      }),
    ).resolves.toMatchObject({
      liveIndexUid: 'dosvit_survey_v1',
      indexedDocuments: 3,
    })
    const request = client.rebuildFeatureIndex.mock.calls[0]?.[0]
    expect(request?.definition).toEqual({ featureKey: 'survey', version: 1 })
    expect(request?.documents.map((document) => document.id)).toEqual(
      [...(request?.documents ?? [])]
        .map((document) => document.id)
        .sort((left, right) => left.localeCompare(right)),
    )
  })
})
