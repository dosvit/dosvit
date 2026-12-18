import { call } from '@orpc/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { surveyFeatureDefinition } from '../definition'
import type { SurveySearchPublisher, SurveyServerContext } from './context'
import { createInMemorySurveyRepository } from './in-memory-repository'
import type { InMemorySurveyRepository } from './repository'
import { surveyRouter } from './router'
import { createSurveyTestFixture, type SurveyTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const now = new Date('2026-08-15T12:00:00.000Z')

const createProjectionPublisherMock = () =>
  vi.fn<SurveySearchPublisher['requestSurveyProjection']>(async () => undefined)
const createRebuildPublisherMock = () =>
  vi.fn<SurveySearchPublisher['requestFullRebuild']>(async () => undefined)

let context: SurveyServerContext
let fixture: SurveyTestFixture
let repository: InMemorySurveyRepository
let requestSurveyProjection: ReturnType<typeof createProjectionPublisherMock>
let requestFullRebuild: ReturnType<typeof createRebuildPublisherMock>

beforeEach(() => {
  fixture = createSurveyTestFixture(
    municipalityId,
    'Тестова громада',
    new Date('2026-01-01T00:00:00.000Z'),
  )
  repository = createInMemorySurveyRepository(fixture, {
    generateId: (() => {
      let sequence = 1
      return () =>
        `99000000-0000-4000-8000-${String(sequence++).padStart(12, '0')}`
    })(),
  })
  requestSurveyProjection = createProjectionPublisherMock()
  requestFullRebuild = createRebuildPublisherMock()
  context = {
    actor: {
      actorId: fixture.ids.firstActor,
      displayName: 'Вигадана адміністраторка Survey',
      subject: 'subject_survey_search_staff',
      organizationId,
      scopes: [
        surveyFeatureDefinition.permissions.publish,
        surveyFeatureDefinition.permissions.dictionaries,
      ],
    },
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [surveyFeatureDefinition.key],
    },
    requestId: 'request_survey_search_test',
    now,
    surveyRepository: repository,
    surveySearchPublisher: {
      requestSurveyProjection,
      requestFullRebuild,
    },
  }
})

describe('Survey search mutation signaling', () => {
  it('requests an authoritative record sync only after a successful lifecycle write', async () => {
    requestSurveyProjection.mockImplementationOnce(async () => {
      const persisted = repository
        .snapshot()
        .surveys.find(({ id }) => id === fixture.ids.activeSurvey)
      expect(persisted?.visibility).toBe('hidden')
      expect(persisted?.revision).toBe(1)
    })

    await call(
      surveyRouter.admin.surveys.hide,
      { id: fixture.ids.activeSurvey, expectedRevision: 0 },
      { context },
    )

    expect(requestSurveyProjection).toHaveBeenCalledOnce()
    expect(requestSurveyProjection).toHaveBeenCalledWith({
      municipalityId,
      requestId: 'request_survey_search_test',
      action: 'hide',
      targetId: fixture.ids.activeSurvey,
    })

    await expect(
      call(
        surveyRouter.admin.surveys.show,
        { id: fixture.ids.activeSurvey, expectedRevision: 0 },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(requestSurveyProjection).toHaveBeenCalledOnce()
  })

  it('requests a full rebuild for category label changes only after success', async () => {
    requestFullRebuild.mockImplementationOnce(async () => {
      const persisted = repository
        .snapshot()
        .categories.find(({ id }) => id === fixture.ids.usedCategory)
      expect(persisted?.name).toBe('Оновлена вигадана категорія опитувань')
      expect(persisted?.revision).toBe(1)
    })

    const saved = await call(
      surveyRouter.admin.categories.update,
      {
        id: fixture.ids.usedCategory,
        expectedRevision: 0,
        slug: 'onovleni-opytuvannia',
        name: 'Оновлена вигадана категорія опитувань',
        color: '#2468a2',
      },
      { context },
    )

    expect(requestFullRebuild).toHaveBeenCalledOnce()
    expect(requestFullRebuild).toHaveBeenCalledWith({
      municipalityId,
      requestId: 'request_survey_search_test',
      action: 'update-category',
      targetId: saved.id,
    })

    await expect(
      call(
        surveyRouter.admin.categories.update,
        {
          id: fixture.ids.usedCategory,
          expectedRevision: 0,
          slug: 'zastarili-opytuvannia',
          name: 'Застаріла вигадана категорія',
          color: null,
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(requestFullRebuild).toHaveBeenCalledOnce()
  })

  it('does not publish participation or comment content to search', async () => {
    context = {
      ...context,
      actor: {
        actorId: fixture.ids.secondActor,
        displayName: 'Вигаданий учасник громади',
        subject: 'subject_survey_search_member',
        organizationId,
        scopes: [],
      },
    }

    await call(
      surveyRouter.member.comments.create,
      {
        target: {
          kind: 'survey',
          surveyId: fixture.ids.activeSurvey,
        },
        parentId: null,
        message: 'Цей приватний сигнал ніколи не потрапляє до пошуку.',
      },
      { context },
    )

    expect(requestSurveyProjection).not.toHaveBeenCalled()
    expect(requestFullRebuild).not.toHaveBeenCalled()
  })
})
