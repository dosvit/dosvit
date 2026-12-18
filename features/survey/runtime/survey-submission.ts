import type {
  SurveyAnswerInput,
  SurveyQuestion,
} from '@dosvit/contracts/survey'
import { ukrainianPlural } from '@dosvit/localization'

const maximumSelectionForms = {
  one: 'варіанта',
  few: 'варіантів',
  many: 'варіантів',
} as const
const characterForms = {
  one: 'символ',
  few: 'символи',
  many: 'символів',
} as const

export type SurveyAnswerDraft = Record<string, string | readonly string[]>

export type SurveyAnswersResult =
  | { readonly ok: true; readonly answers: SurveyAnswerInput[] }
  | { readonly ok: false; readonly messages: string[] }

export const buildSurveyAnswers = (
  questions: readonly SurveyQuestion[],
  draft: SurveyAnswerDraft,
): SurveyAnswersResult => {
  const answers: SurveyAnswerInput[] = []
  const messages: string[] = []
  for (const [index, question] of questions.entries()) {
    const value = draft[question.id]
    const label = `Питання ${index + 1}`
    if (question.type === 'single') {
      if (typeof value !== 'string' || value === '') {
        messages.push(`${label}: оберіть один варіант.`)
      } else {
        answers.push({
          type: 'single',
          questionId: question.id,
          variantId: value,
        })
      }
      continue
    }
    if (question.type === 'multiple') {
      const variantIds = Array.isArray(value) ? [...value] : []
      if (
        variantIds.length < question.minimumSelections ||
        variantIds.length > question.maximumSelections
      ) {
        messages.push(
          `${label}: оберіть від ${question.minimumSelections} до ${question.maximumSelections} ${ukrainianPlural(question.maximumSelections, maximumSelectionForms)}.`,
        )
      } else {
        answers.push({
          type: 'multiple',
          questionId: question.id,
          variantIds,
        })
      }
      continue
    }
    const text = typeof value === 'string' ? value.trim() : ''
    if (!text) {
      messages.push(`${label}: напишіть відповідь.`)
    } else if (text.length > question.maximumLength) {
      messages.push(
        `${label}: відповідь довша за ${question.maximumLength} ${ukrainianPlural(question.maximumLength, characterForms)}.`,
      )
    } else {
      answers.push({ type: 'text', questionId: question.id, text })
    }
  }
  return messages.length ? { ok: false, messages } : { ok: true, answers }
}
