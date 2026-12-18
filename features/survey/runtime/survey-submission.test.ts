import type { SurveyQuestion } from '@dosvit/contracts/survey'
import { describe, expect, it } from 'vitest'

import { buildSurveyAnswers } from './survey-submission'

const surveyId = '8f000000-0000-4000-8000-000000000001'
const questions = [
  {
    id: '8f000000-0000-4000-8000-000000000002',
    surveyId,
    title: 'Один',
    type: 'single',
    position: 0,
    variants: [
      {
        id: '8f000000-0000-4000-8000-000000000003',
        questionId: '8f000000-0000-4000-8000-000000000002',
        title: 'Так',
        position: 0,
      },
      {
        id: '8f000000-0000-4000-8000-000000000004',
        questionId: '8f000000-0000-4000-8000-000000000002',
        title: 'Ні',
        position: 10,
      },
    ],
  },
  {
    id: '8f000000-0000-4000-8000-000000000005',
    surveyId,
    title: 'Кілька',
    type: 'multiple',
    position: 10,
    minimumSelections: 1,
    maximumSelections: 2,
    variants: [
      {
        id: '8f000000-0000-4000-8000-000000000006',
        questionId: '8f000000-0000-4000-8000-000000000005',
        title: 'Парк',
        position: 0,
      },
      {
        id: '8f000000-0000-4000-8000-000000000007',
        questionId: '8f000000-0000-4000-8000-000000000005',
        title: 'Площа',
        position: 10,
      },
    ],
  },
  {
    id: '8f000000-0000-4000-8000-000000000008',
    surveyId,
    title: 'Текст',
    type: 'text',
    position: 20,
    maximumLength: 50,
  },
] as SurveyQuestion[]

describe('Survey submission builder', () => {
  it('builds typed answers in questionnaire order', () => {
    const result = buildSurveyAnswers(questions, {
      [questions[0]!.id]: '8f000000-0000-4000-8000-000000000003',
      [questions[1]!.id]: ['8f000000-0000-4000-8000-000000000006'],
      [questions[2]!.id]: '  Зробити більше зелені  ',
    })
    expect(result).toEqual({
      ok: true,
      answers: [
        {
          type: 'single',
          questionId: questions[0]!.id,
          variantId: '8f000000-0000-4000-8000-000000000003',
        },
        {
          type: 'multiple',
          questionId: questions[1]!.id,
          variantIds: ['8f000000-0000-4000-8000-000000000006'],
        },
        {
          type: 'text',
          questionId: questions[2]!.id,
          text: 'Зробити більше зелені',
        },
      ],
    })
  })

  it('returns accessible per-question validation messages', () => {
    const result = buildSurveyAnswers(questions, {})
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.messages).toHaveLength(3)
      expect(result.messages).toContain(
        'Питання 2: оберіть від 1 до 2 варіантів.',
      )
    }
  })

  it('uses context-appropriate Ukrainian singular forms in limits', () => {
    const singularLimits = [
      {
        ...questions[1]!,
        minimumSelections: 1,
        maximumSelections: 1,
      },
      {
        ...questions[2]!,
        maximumLength: 1,
      },
    ] as SurveyQuestion[]

    const result = buildSurveyAnswers(singularLimits, {
      [singularLimits[1]!.id]: 'два',
    })

    expect(result).toEqual({
      ok: false,
      messages: [
        'Питання 1: оберіть від 1 до 1 варіанта.',
        'Питання 2: відповідь довша за 1 символ.',
      ],
    })
  })
})
