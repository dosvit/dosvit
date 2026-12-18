import { describe, expect, it } from 'vitest'

import {
  surveyAnswerSchema,
  surveyCommentCreateSchema,
  surveyCommentListInputSchema,
  surveyCommentSchema,
  surveyContract,
  surveyCreateSchema,
  surveyDemographicResponseSchema,
  surveyDemographicSnapshotSchema,
  surveyFinishNowInputSchema,
  surveyPublicCardSchema,
  surveyPublicLifecycleSchema,
  surveyPublicListInputSchema,
  surveyQuestionSchema,
  surveyReactionInputSchema,
  surveyScheduleInputSchema,
  surveySubmissionCreateSchema,
  surveyUpdateDraftSchema,
} from './survey'

const ids = {
  survey: '83000000-0000-4000-8000-000000000001',
  otherSurvey: '83000000-0000-4000-8000-000000000002',
  category: '83000000-0000-4000-8000-000000000003',
  document: '83000000-0000-4000-8000-000000000004',
  singleQuestion: '83000000-0000-4000-8000-000000000010',
  multipleQuestion: '83000000-0000-4000-8000-000000000011',
  textQuestion: '83000000-0000-4000-8000-000000000012',
  singleYes: '83000000-0000-4000-8000-000000000020',
  singleNo: '83000000-0000-4000-8000-000000000021',
  multiplePark: '83000000-0000-4000-8000-000000000022',
  multipleLibrary: '83000000-0000-4000-8000-000000000023',
  submission: '83000000-0000-4000-8000-000000000030',
  answer: '83000000-0000-4000-8000-000000000031',
  actor: '83000000-0000-4000-8000-000000000040',
  comment: '83000000-0000-4000-8000-000000000050',
  reply: '83000000-0000-4000-8000-000000000051',
} as const

const timestamp = '2026-08-01T10:00:00+03:00'

const emptyDocument = {
  type: 'doc' as const,
  content: [{ type: 'paragraph' as const }],
}

const validQuestions = [
  {
    id: ids.singleQuestion,
    type: 'single' as const,
    title: 'Чи підтримуєте ви вигадану пропозицію?',
    position: 0,
    variants: [
      { id: ids.singleYes, title: 'Так', position: 0 },
      { id: ids.singleNo, title: 'Ні', position: 1 },
    ],
  },
  {
    id: ids.multipleQuestion,
    type: 'multiple' as const,
    title: 'Які вигадані простори потрібні громаді?',
    position: 1,
    variants: [
      { id: ids.multiplePark, title: 'Парк', position: 0 },
      { id: ids.multipleLibrary, title: 'Бібліотека', position: 1 },
    ],
    minimumSelections: 1,
    maximumSelections: 2,
  },
  {
    id: ids.textQuestion,
    type: 'text' as const,
    title: 'Додайте тестову пропозицію',
    position: 2,
    maximumLength: 1_000,
  },
] as const

const validCreate = {
  title: 'Опитування вигаданої громади',
  description: emptyDocument,
  categoryId: ids.category,
  commentsEnabled: true,
  collectsDemographics: true,
  relatedDocumentIds: [ids.document],
  questions: validQuestions,
}

const validSubmission = {
  surveyId: ids.survey,
  answers: [
    {
      type: 'single' as const,
      questionId: ids.singleQuestion,
      variantId: ids.singleYes,
    },
    {
      type: 'multiple' as const,
      questionId: ids.multipleQuestion,
      variantIds: [ids.multiplePark, ids.multipleLibrary],
    },
    {
      type: 'text' as const,
      questionId: ids.textQuestion,
      text: 'Синтетична відповідь для контрактного тесту.',
    },
  ],
  demographics: {
    ageBand: '26_TO_40' as const,
    gender: 'UNDISCLOSED' as const,
    consentVersion: 'survey-demographics-v1',
  },
}

describe('Survey contract schemas', () => {
  it('derives municipality, organization, permissions, and actor from context', () => {
    expect(surveyCreateSchema.parse(validCreate).title).toBe(validCreate.title)

    for (const invalid of [
      { ...validCreate, municipalityId: ids.otherSurvey },
      { ...validCreate, actorId: ids.actor },
      { ...validCreate, permissions: ['survey:write'] },
    ]) {
      expect(surveyCreateSchema.safeParse(invalid).success).toBe(false)
    }

    expect(
      surveySubmissionCreateSchema.safeParse({
        ...validSubmission,
        actorId: ids.actor,
      }).success,
    ).toBe(false)
    expect(
      surveyCommentCreateSchema.safeParse({
        target: { kind: 'survey', surveyId: ids.survey },
        parentId: null,
        message: 'Тестовий коментар',
        actorId: ids.actor,
      }).success,
    ).toBe(false)
    expect(
      surveyReactionInputSchema.safeParse({
        target: {
          kind: 'comment',
          surveyId: ids.survey,
          commentId: ids.comment,
        },
        reaction: 'like',
        actorId: ids.actor,
      }).success,
    ).toBe(false)
  })

  it('keeps Questions and Variants nested, ordered, and ownership-oriented', () => {
    expect(surveyCreateSchema.safeParse(validCreate).success).toBe(true)

    for (const questions of [
      [validQuestions[0], { ...validQuestions[1], position: 0 }],
      [
        validQuestions[0],
        {
          ...validQuestions[1],
          id: ids.singleQuestion,
        },
      ],
      [
        validQuestions[0],
        {
          ...validQuestions[1],
          variants: [
            { ...validQuestions[1].variants[0], id: ids.singleYes },
            validQuestions[1].variants[1],
          ],
        },
      ],
      [
        {
          ...validQuestions[0],
          variants: [
            validQuestions[0].variants[0],
            { ...validQuestions[0].variants[1], position: 0 },
          ],
        },
      ],
      [
        {
          ...validQuestions[1],
          minimumSelections: 2,
          maximumSelections: 1,
        },
      ],
    ]) {
      expect(
        surveyCreateSchema.safeParse({ ...validCreate, questions }).success,
      ).toBe(false)
    }

    expect(
      surveyCreateSchema.safeParse({
        ...validCreate,
        questions: [
          {
            ...validQuestions[2],
            variants: [{ title: 'Зайвий варіант', position: 0 }],
          },
        ],
      }).success,
    ).toBe(false)
  })

  it('verifies Question and Variant ownership in returned shapes', () => {
    const question = {
      id: ids.singleQuestion,
      surveyId: ids.survey,
      type: 'single' as const,
      title: validQuestions[0].title,
      position: 0,
      variants: [
        {
          id: ids.singleYes,
          questionId: ids.singleQuestion,
          title: 'Так',
          position: 0,
        },
        {
          id: ids.singleNo,
          questionId: ids.singleQuestion,
          title: 'Ні',
          position: 1,
        },
      ],
    }

    expect(surveyQuestionSchema.safeParse(question).success).toBe(true)
    expect(
      surveyQuestionSchema.safeParse({
        ...question,
        variants: [
          question.variants[0],
          { ...question.variants[1], questionId: ids.multipleQuestion },
        ],
      }).success,
    ).toBe(false)

    const answer = {
      id: ids.answer,
      type: 'single' as const,
      questionId: ids.singleQuestion,
      variant: question.variants[0],
    }
    expect(surveyAnswerSchema.safeParse(answer).success).toBe(true)
    expect(
      surveyAnswerSchema.safeParse({
        ...answer,
        variant: { ...answer.variant, questionId: ids.multipleQuestion },
      }).success,
    ).toBe(false)
  })

  it('models one immutable Submission per actor without accepting identity claims', () => {
    expect(
      surveySubmissionCreateSchema.safeParse(validSubmission).success,
    ).toBe(true)
    expect(
      surveySubmissionCreateSchema.safeParse({
        ...validSubmission,
        answers: [
          validSubmission.answers[0],
          {
            ...validSubmission.answers[1],
            questionId: ids.singleQuestion,
          },
        ],
      }).success,
    ).toBe(false)
    expect(
      surveySubmissionCreateSchema.safeParse({
        ...validSubmission,
        answers: [
          validSubmission.answers[0],
          {
            ...validSubmission.answers[1],
            variantIds: [ids.multiplePark, ids.multiplePark],
          },
          validSubmission.answers[2],
        ],
      }).success,
    ).toBe(false)
    expect(
      surveySubmissionCreateSchema.safeParse({
        ...validSubmission,
        submittedAt: timestamp,
        revision: 0,
      }).success,
    ).toBe(false)

    expect(Object.keys(surveyContract.member.submissions).sort()).toEqual([
      'state',
      'submit',
    ])
  })

  it('captures only coarse demographics and derives the immutable timestamp', () => {
    expect(
      surveyDemographicResponseSchema.parse(validSubmission.demographics),
    ).toMatchObject({ consentVersion: 'survey-demographics-v1' })
    expect(
      surveyDemographicResponseSchema.safeParse({
        ...validSubmission.demographics,
        birthDate: '1990-01-01',
      }).success,
    ).toBe(false)
    expect(
      surveyDemographicResponseSchema.safeParse({
        ...validSubmission.demographics,
        capturedAt: timestamp,
      }).success,
    ).toBe(false)
    expect(
      surveyDemographicSnapshotSchema.safeParse({
        ...validSubmission.demographics,
        capturedAt: timestamp,
      }).success,
    ).toBe(true)
    expect(
      surveyDemographicSnapshotSchema.safeParse({
        ...validSubmission.demographics,
      }).success,
    ).toBe(false)
  })

  it('keeps lifecycle, visibility, and schedule changes out of draft writes', () => {
    expect(surveyPublicLifecycleSchema.safeParse('active').success).toBe(true)
    expect(surveyPublicLifecycleSchema.safeParse('finished').success).toBe(true)
    expect(surveyPublicLifecycleSchema.safeParse('draft').success).toBe(false)
    expect(
      surveyUpdateDraftSchema.safeParse({
        id: ids.survey,
        expectedRevision: 3,
        ...validCreate,
        lifecycle: 'active',
        visibility: 'public',
      }).success,
    ).toBe(false)

    expect(
      surveyScheduleInputSchema.safeParse({
        id: ids.survey,
        expectedRevision: 3,
        startsAt: '2026-08-05T09:00:00+03:00',
        endsAt: '2026-08-20T18:00:00+03:00',
      }).success,
    ).toBe(true)
    expect(
      surveyScheduleInputSchema.safeParse({
        id: ids.survey,
        expectedRevision: 3,
        startsAt: '2026-08-20T18:00:00+03:00',
        endsAt: '2026-08-20T18:00:00+03:00',
      }).success,
    ).toBe(false)
    expect(
      surveyScheduleInputSchema.safeParse({
        id: ids.survey,
        startsAt: '2026-08-05T09:00:00+03:00',
        endsAt: '2026-08-20T18:00:00+03:00',
      }).success,
    ).toBe(false)
    expect(
      surveyFinishNowInputSchema.safeParse({
        id: ids.survey,
        expectedRevision: 3,
        reason: '   ',
      }).success,
    ).toBe(false)
  })

  it('accepts only safe Tiptap JSON at rich-text write boundaries', () => {
    expect(surveyCreateSchema.safeParse(validCreate).success).toBe(true)
    expect(
      surveyCreateSchema.safeParse({
        ...validCreate,
        description: {
          type: 'doc',
          content: [{ type: 'rawHtml', html: '<script>alert(1)</script>' }],
        },
      }).success,
    ).toBe(false)
    expect(
      surveyCreateSchema.safeParse({
        ...validCreate,
        description: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'Небезпечне посилання',
                  marks: [
                    {
                      type: 'link',
                      attrs: { href: 'javascript:alert(1)' },
                    },
                  ],
                },
              ],
            },
          ],
        },
      }).success,
    ).toBe(false)
    expect(
      surveyCreateSchema.safeParse({
        ...validCreate,
        descriptionHtml: '<p>Browser supplied HTML</p>',
      }).success,
    ).toBe(false)
  })

  it('bounds product list filters and rejects raw query controls', () => {
    expect(surveyPublicListInputSchema.parse({})).toMatchObject({
      page: 1,
      pageSize: 24,
      lifecycle: [],
      categoryIds: [],
      view: 'grid',
    })
    expect(
      surveyPublicListInputSchema.safeParse({ pageSize: 51 }).success,
    ).toBe(false)
    expect(
      surveyPublicListInputSchema.safeParse({
        categoryIds: [ids.category, ids.category],
      }).success,
    ).toBe(false)
    expect(
      surveyPublicListInputSchema.safeParse({
        startsFrom: '2026-08-10T00:00:00+03:00',
        startsTo: '2026-08-01T00:00:00+03:00',
      }).success,
    ).toBe(false)
    expect(
      surveyPublicListInputSchema.safeParse({
        municipalityId: ids.otherSurvey,
        rawWhere: { lifecycle: 'draft' },
      }).success,
    ).toBe(false)
  })

  it('uses ownership-bearing Comment and reaction targets with one reply level', () => {
    const target = { kind: 'survey' as const, surveyId: ids.survey }
    const reactionTarget = {
      kind: 'comment' as const,
      surveyId: ids.survey,
      commentId: ids.comment,
    }
    expect(
      surveyCommentCreateSchema.safeParse({
        target,
        parentId: null,
        message: 'Синтетичний коментар',
      }).success,
    ).toBe(true)
    expect(
      surveyReactionInputSchema.safeParse({
        target: reactionTarget,
        reaction: 'like',
      }).success,
    ).toBe(true)
    expect(
      surveyReactionInputSchema.safeParse({
        target: { kind: 'comment', commentId: ids.comment },
        reaction: 'like',
      }).success,
    ).toBe(false)

    const commentBase = {
      target,
      author: { displayName: 'Тестова учасниця' },
      message: 'Синтетичний коментар',
      likesCount: 1,
      dislikesCount: 0,
      reaction: 'like' as const,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    const reply = {
      ...commentBase,
      id: ids.reply,
      parentId: ids.comment,
    }
    const comment = {
      ...commentBase,
      id: ids.comment,
      parentId: null,
      replies: [reply],
    }
    expect(surveyCommentSchema.safeParse(comment).success).toBe(true)
    expect(
      surveyCommentSchema.safeParse({
        ...comment,
        replies: [{ ...reply, replies: [] }],
      }).success,
    ).toBe(false)
    expect(
      surveyCommentListInputSchema.safeParse({
        target,
        pageSize: 51,
      }).success,
    ).toBe(false)
  })

  it('restricts public cards to public lifecycle values and legacy route shape', () => {
    const category = {
      id: ids.category,
      slug: 'hromadski-prostory',
      name: 'Громадські простори',
      color: '#336699',
      isActive: true,
      revision: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
      archivedAt: null,
    }
    const card = {
      id: ids.survey,
      legacyId: null,
      title: validCreate.title,
      category,
      lifecycle: 'active' as const,
      startsAt: '2026-08-01T09:00:00+03:00',
      endsAt: '2026-08-31T18:00:00+03:00',
      commentsEnabled: true,
      collectsDemographics: true,
      participantCount: 5,
      commentsCount: 2,
      attachmentsCount: 1,
      publicPath: `/survey/show/${ids.survey}`,
    }
    expect(surveyPublicCardSchema.safeParse(card).success).toBe(true)
    expect(
      surveyPublicCardSchema.safeParse({ ...card, lifecycle: 'draft' }).success,
    ).toBe(false)
    expect(
      surveyPublicCardSchema.safeParse({
        ...card,
        publicPath: `/admin/survey/${ids.survey}`,
      }).success,
    ).toBe(false)
  })

  it('keeps public, member, and administration procedure trees separate', () => {
    expect(Object.keys(surveyContract)).toEqual(['public', 'member', 'admin'])
    expect('submit' in surveyContract.public.surveys).toBe(false)
    expect('create' in surveyContract.public.comments).toBe(false)
    expect('surveys' in surveyContract.admin).toBe(true)
    expect('categories' in surveyContract.admin).toBe(true)
  })
})
