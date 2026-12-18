import type {
  SurveyCreate,
  SurveyQuestionWrite,
  SurveySubmissionCreate,
} from '@dosvit/contracts/survey'
import { call } from '@orpc/server'
import { beforeEach, describe, expect, it } from 'vitest'

import { surveyFeatureDefinition } from '../definition'
import type { SurveyServerContext } from './context'
import { createInMemorySurveyRepository } from './in-memory-repository'
import type { InMemorySurveyRepository, SurveyRecord } from './repository'
import { surveyRouter } from './router'
import { createSurveyTestFixture, type SurveyTestFixture } from './test-fixture'

const municipalityId = '00000000-0000-4000-8000-000000000001'
const organizationId = 'org_test_hromada'
const now = new Date('2026-08-15T12:00:00.000Z')

const actorWith = (
  scopes: readonly string[],
  actorId = '84000000-0000-4000-8000-000000009001',
  actorOrganizationId = organizationId,
) => ({
  actorId,
  displayName: 'Вигадана тестова учасниця',
  subject: `subject_${actorId}`,
  organizationId: actorOrganizationId,
  scopes,
})

const writeFor = (record: SurveyRecord): SurveyCreate => ({
  title: record.title,
  description: structuredClone(record.description),
  categoryId: record.categoryId,
  commentsEnabled: record.commentsEnabled,
  collectsDemographics: record.collectsDemographics,
  relatedDocumentIds: [...record.relatedDocumentIds],
  questions: record.questions.map((question): SurveyQuestionWrite => {
    if (question.type === 'text') {
      return {
        id: question.id,
        type: 'text',
        title: question.title,
        position: question.position,
        maximumLength: question.maximumLength,
      }
    }
    const common = {
      id: question.id,
      title: question.title,
      position: question.position,
      variants: question.variants.map((variant) => ({
        id: variant.id,
        title: variant.title,
        position: variant.position,
      })),
    }
    return question.type === 'single'
      ? { ...common, type: 'single' }
      : {
          ...common,
          type: 'multiple',
          minimumSelections: question.minimumSelections,
          maximumSelections: question.maximumSelections,
        }
  }),
})

const submissionFor = (fixture: SurveyTestFixture): SurveySubmissionCreate => {
  const record = fixture.surveys.find(
    (survey) => survey.id === fixture.ids.activeSurvey,
  )
  if (!record) throw new Error('Active Survey fixture is missing.')
  const [single, multiple, text] = record.questions
  if (
    single?.type !== 'single' ||
    multiple?.type !== 'multiple' ||
    text?.type !== 'text'
  ) {
    throw new Error('Active Survey fixture questionnaire is incomplete.')
  }
  const singleVariant = single.variants[0]
  const multipleVariant = multiple.variants[0]
  if (!singleVariant || !multipleVariant) {
    throw new Error('Active Survey fixture variants are incomplete.')
  }
  return {
    surveyId: record.id,
    answers: [
      {
        type: 'single',
        questionId: single.id,
        variantId: singleVariant.id,
      },
      {
        type: 'multiple',
        questionId: multiple.id,
        variantIds: [multipleVariant.id],
      },
      {
        type: 'text',
        questionId: text.id,
        text: 'Це повністю вигадана відповідь для тесту.',
      },
    ],
    demographics: {
      ageBand: '26_TO_40',
      gender: 'UNDISCLOSED',
      consentVersion: 'test-consent-v1',
    },
  }
}

let context: SurveyServerContext
let repository: InMemorySurveyRepository
let fixture: SurveyTestFixture
let generatedId: number

beforeEach(() => {
  fixture = createSurveyTestFixture(
    municipalityId,
    'Тестова громада',
    new Date('2026-01-01T00:00:00.000Z'),
  )
  generatedId = 10_000
  repository = createInMemorySurveyRepository(fixture, {
    generateId: () =>
      `89000000-0000-4000-8000-${String(generatedId++).padStart(12, '0')}`,
  })
  context = {
    actor: null,
    municipality: {
      id: municipalityId,
      organizationId,
      enabledFeatureKeys: [surveyFeatureDefinition.key],
    },
    requestId: 'request_survey_test',
    now,
    surveyRepository: repository,
  }
})

describe('Survey router', () => {
  it('derives public lifecycle at exact boundaries and fails closed', async () => {
    await expect(
      call(
        surveyRouter.public.surveys.get,
        { id: fixture.ids.activeSurvey },
        {
          context: {
            ...context,
            now: new Date('2026-08-01T08:59:59.999Z'),
          },
        },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    await expect(
      call(
        surveyRouter.public.surveys.get,
        { id: fixture.ids.activeSurvey },
        {
          context: {
            ...context,
            now: new Date('2026-08-01T09:00:00.000Z'),
          },
        },
      ),
    ).resolves.toMatchObject({ lifecycle: 'active' })

    const active = fixture.surveys.find(
      (survey) => survey.id === fixture.ids.activeSurvey,
    )
    if (!active?.legacyId)
      throw new Error('Fixture legacy Survey ID is missing.')
    await expect(
      call(
        surveyRouter.public.surveys.get,
        { id: active.legacyId },
        {
          context: {
            ...context,
            now: new Date('2026-08-01T09:00:00.000Z'),
          },
        },
      ),
    ).resolves.toMatchObject({
      id: fixture.ids.activeSurvey,
      legacyId: active.legacyId,
      publicPath: `/survey/show/${fixture.ids.activeSurvey}`,
    })

    await expect(
      call(
        surveyRouter.public.surveys.get,
        { id: fixture.ids.activeSurvey },
        {
          context: {
            ...context,
            now: new Date('2026-09-30T18:00:00.000Z'),
          },
        },
      ),
    ).resolves.toMatchObject({ lifecycle: 'finished' })

    const ambiguousFixture = {
      ...fixture,
      surveys: fixture.surveys.map((survey) =>
        survey.id === fixture.ids.finishedSurvey
          ? { ...survey, legacyId: active.legacyId }
          : survey,
      ),
    }
    const ambiguousRepository = createInMemorySurveyRepository(ambiguousFixture)
    await expect(
      call(
        surveyRouter.public.surveys.get,
        { id: active.legacyId },
        {
          context: {
            ...context,
            surveyRepository: ambiguousRepository,
          },
        },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })

    await expect(
      call(
        surveyRouter.admin.surveys.get,
        { id: active.legacyId },
        {
          context: {
            ...context,
            actor: actorWith([surveyFeatureDefinition.permissions.read]),
          },
        },
      ),
    ).rejects.toBeDefined()

    await expect(
      call(
        surveyRouter.public.surveys.get,
        { id: fixture.ids.draftSurvey },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('hides public data and reports disabled admin access for a retained tenant', async () => {
    const disabledFixture = createSurveyTestFixture(
      '00000000-0000-4000-8000-000000000201',
      'Обріївська громада',
      new Date('2026-01-01T00:00:00.000Z'),
    )
    expect(disabledFixture.surveys).not.toHaveLength(0)
    const disabledContext: SurveyServerContext = {
      ...context,
      actor: actorWith([surveyFeatureDefinition.permissions.read]),
      municipality: {
        id: disabledFixture.municipalityId,
        organizationId,
        enabledFeatureKeys: [],
      },
      surveyRepository: createInMemorySurveyRepository(disabledFixture),
    }

    await expect(
      call(surveyRouter.public.overview, {}, { context: disabledContext }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      call(surveyRouter.admin.references, {}, { context: disabledContext }),
    ).rejects.toMatchObject({ code: 'FEATURE_DISABLED' })
  })

  it('takes membership and actor identity only from host context', async () => {
    const preparedSubmission = submissionFor(fixture)
    const submission: SurveySubmissionCreate = {
      ...preparedSubmission,
      answers: [...preparedSubmission.answers].reverse(),
    }
    await expect(
      call(surveyRouter.member.submissions.submit, submission, { context }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    await expect(
      call(surveyRouter.member.submissions.submit, submission, {
        context: {
          ...context,
          actor: actorWith([], undefined, 'org_another_municipality'),
        },
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    context = { ...context, actor: actorWith([]) }
    const saved = await call(
      surveyRouter.member.submissions.submit,
      submission,
      { context },
    )
    expect(saved).toMatchObject({
      surveyId: fixture.ids.activeSurvey,
      demographics: {
        capturedAt: now.toISOString(),
      },
    })
    expect(saved).not.toHaveProperty('actor')
    expect(saved.answers.map((answer) => answer.questionId)).toEqual([
      fixture.ids.singleQuestion,
      fixture.ids.multipleQuestion,
      fixture.ids.textQuestion,
    ])

    await expect(
      call(surveyRouter.member.submissions.submit, submission, { context }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(
        surveyRouter.member.submissions.state,
        { surveyId: fixture.ids.activeSurvey },
        { context },
      ),
    ).resolves.toMatchObject({
      state: 'submitted',
      submission: { id: saved.id },
    })
    await expect(
      call(
        surveyRouter.member.results.get,
        { surveyId: fixture.ids.activeSurvey },
        { context },
      ),
    ).resolves.toMatchObject({ participantCount: 2 })
  })

  it('rejects answer ownership mismatches without accepting a partial submission', async () => {
    const valid = submissionFor(fixture)
    const first = valid.answers[0]
    if (first?.type !== 'single') {
      throw new Error('Expected the first fixture answer to be single-choice.')
    }
    const invalid: SurveySubmissionCreate = {
      ...valid,
      answers: [
        { ...first, variantId: fixture.ids.multipleFirstVariant },
        ...valid.answers.slice(1),
      ],
    }
    context = { ...context, actor: actorWith([]) }
    await expect(
      call(surveyRouter.member.submissions.submit, invalid, { context }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(
      call(surveyRouter.member.submissions.submit, valid, { context }),
    ).resolves.toMatchObject({ surveyId: fixture.ids.activeSurvey })
  })

  it('preserves nested draft identity, sanitizes rich text, and rejects stale revisions', async () => {
    context = {
      ...context,
      actor: actorWith([surveyFeatureDefinition.permissions.write]),
    }
    const draft = fixture.surveys.find(
      (survey) => survey.id === fixture.ids.draftSurvey,
    )
    if (!draft) throw new Error('Draft Survey fixture is missing.')
    const write = writeFor(draft)
    const originalQuestionIds = write.questions.map((question) => question.id)
    const updated = await call(
      surveyRouter.admin.surveys.updateDraft,
      {
        id: draft.id,
        expectedRevision: 0,
        ...write,
        title: 'Оновлена вигадана чернетка',
        description: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: '<script>test()</script>' }],
            },
          ],
        },
      },
      { context },
    )
    expect(updated.questions.map((question) => question.id)).toEqual(
      originalQuestionIds,
    )
    expect(updated.descriptionHtml).not.toContain('<script>')
    expect(updated.descriptionHtml).toContain('&lt;script&gt;')

    await expect(
      call(
        surveyRouter.admin.surveys.updateDraft,
        { id: draft.id, expectedRevision: 0, ...write },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('keeps comments one level deep and exposes reactions without leaking hidden comments', async () => {
    context = { ...context, actor: actorWith([], fixture.ids.secondActor) }
    const target = {
      kind: 'survey' as const,
      surveyId: fixture.ids.activeSurvey,
    }
    const comments = await call(
      surveyRouter.public.comments.list,
      { target },
      { context },
    )
    expect(comments.items).toHaveLength(1)
    expect(comments.items[0]).toMatchObject({
      id: fixture.ids.topLevelComment,
      likesCount: 1,
      reaction: 'like',
      replies: [{ id: fixture.ids.replyComment }],
    })
    expect(
      comments.items.some((item) => item.id === fixture.ids.hiddenComment),
    ).toBe(false)

    await expect(
      call(
        surveyRouter.member.comments.create,
        {
          target,
          parentId: fixture.ids.replyComment,
          message: 'Другий рівень не дозволений.',
        },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })

    const removed = await call(
      surveyRouter.member.reactions.remove,
      {
        target: {
          kind: 'comment',
          surveyId: fixture.ids.activeSurvey,
          commentId: fixture.ids.topLevelComment,
        },
      },
      { context },
    )
    expect(removed).toMatchObject({ reaction: 'none', likesCount: 0 })
  })

  it('does not expose a related Document when that Document is not public', async () => {
    repository = createInMemorySurveyRepository({
      ...fixture,
      selectableDocumentIds: [],
      publicDocumentIds: [],
    })
    context = { ...context, surveyRepository: repository }
    const publicSurvey = await call(
      surveyRouter.public.surveys.get,
      { id: fixture.ids.activeSurvey },
      { context },
    )
    expect(publicSurvey.relatedDocuments).toEqual([])

    context = {
      ...context,
      actor: actorWith([surveyFeatureDefinition.permissions.read]),
    }
    const adminSurvey = await call(
      surveyRouter.admin.surveys.get,
      { id: fixture.ids.activeSurvey },
      { context },
    )
    expect(adminSurvey.relatedDocuments).toHaveLength(1)
  })

  it('protects sensitive result rows and applies audited admin mutations', async () => {
    context = {
      ...context,
      actor: actorWith([
        surveyFeatureDefinition.permissions.read,
        surveyFeatureDefinition.permissions.write,
        surveyFeatureDefinition.permissions.dictionaries,
      ]),
    }
    const results = await call(
      surveyRouter.admin.results.get,
      { surveyId: fixture.ids.finishedSurvey },
      { context },
    )
    expect(results).toMatchObject({
      participantCount: 5,
      demographics: { suppressed: false },
    })
    await expect(
      call(
        surveyRouter.admin.results.submissions,
        { surveyId: fixture.ids.finishedSurvey },
        { context },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    const about = await call(
      surveyRouter.admin.about.update,
      {
        expectedRevision: 0,
        content: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Оновлений тестовий опис.' }],
            },
          ],
        },
      },
      { context },
    )
    expect(about).toMatchObject({ revision: 1 })

    const category = await call(
      surveyRouter.admin.categories.create,
      { slug: 'nova-testova', name: 'Нова тестова категорія', color: null },
      { context },
    )
    expect(category).toMatchObject({ isActive: true, revision: 0 })
    expect(repository.listAuditEvents().map((event) => event.action)).toEqual([
      'survey.about.updated',
      'survey.category.created',
    ])
  })
})
