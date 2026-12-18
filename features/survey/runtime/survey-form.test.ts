import {
  emptySurveyDocument,
  type SurveyAdminDetail,
} from '@dosvit/contracts/survey'
import { describe, expect, it } from 'vitest'

import {
  createEmptySurvey,
  createSurveyQuestion,
  normalizeSurveyPositions,
  surveyDetailToDraft,
} from './survey-form'

describe('Survey form mapping', () => {
  it('creates a contract-shaped questionnaire blank', () => {
    const draft = createEmptySurvey('8f000000-0000-4000-8000-000000000001')
    expect(draft).toMatchObject({
      categoryId: '8f000000-0000-4000-8000-000000000001',
      commentsEnabled: true,
      collectsDemographics: false,
    })
    expect(draft.questions[0]).toMatchObject({
      type: 'single',
      variants: [{ position: 0 }, { position: 10 }],
    })
  })

  it('preserves retained question and variant identities', () => {
    const detail = {
      title: 'Міський простір',
      description: emptySurveyDocument,
      category: { id: '8f000000-0000-4000-8000-000000000001' },
      commentsEnabled: true,
      collectsDemographics: false,
      relatedDocuments: [{ id: '8f000000-0000-4000-8000-000000000002' }],
      questions: [
        {
          id: '8f000000-0000-4000-8000-000000000003',
          title: 'Оберіть простір',
          position: 0,
          type: 'single',
          variants: [
            {
              id: '8f000000-0000-4000-8000-000000000004',
              title: 'Парк',
              position: 0,
            },
            {
              id: '8f000000-0000-4000-8000-000000000005',
              title: 'Площа',
              position: 10,
            },
          ],
        },
      ],
    } as unknown as SurveyAdminDetail
    const draft = surveyDetailToDraft(detail)
    expect(draft.questions[0]?.id).toBe(detail.questions[0]?.id)
    const question = draft.questions[0]
    expect(question?.type === 'single' && question.variants[0]?.id).toBe(
      '8f000000-0000-4000-8000-000000000004',
    )
  })

  it('normalizes reordered questionnaire positions', () => {
    const draft = createEmptySurvey()
    draft.questions.push(createSurveyQuestion('text', 99))
    const first = draft.questions[0]
    if (first?.type === 'single') first.variants[1]!.position = 99
    normalizeSurveyPositions(draft)
    expect(draft.questions.map((question) => question.position)).toEqual([
      0, 10,
    ])
    expect(
      first?.type === 'single'
        ? first.variants.map((variant) => variant.position)
        : [],
    ).toEqual([0, 10])
  })
})
