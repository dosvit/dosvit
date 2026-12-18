import {
  emptySurveyDocument,
  type SurveyAdminDetail,
  type SurveyCreate,
  type SurveyQuestionType,
  type SurveyQuestionWrite,
} from '@dosvit/contracts/survey'

export const createSurveyQuestion = (
  type: SurveyQuestionType,
  position: number,
): SurveyQuestionWrite => {
  const common = { title: '', position }
  if (type === 'text') {
    return { ...common, type, maximumLength: 1_000 }
  }
  const variants = [
    { title: '', position: 0 },
    { title: '', position: 10 },
  ]
  return type === 'single'
    ? { ...common, type, variants }
    : {
        ...common,
        type,
        variants,
        minimumSelections: 1,
        maximumSelections: 2,
      }
}

export const createEmptySurvey = (categoryId = ''): SurveyCreate => ({
  title: '',
  description: structuredClone(emptySurveyDocument),
  categoryId,
  commentsEnabled: true,
  collectsDemographics: false,
  relatedDocumentIds: [],
  questions: [createSurveyQuestion('single', 0)],
})

export const surveyDetailToDraft = (
  survey: SurveyAdminDetail,
): SurveyCreate => ({
  title: survey.title,
  description: structuredClone(survey.description),
  categoryId: survey.category.id,
  commentsEnabled: survey.commentsEnabled,
  collectsDemographics: survey.collectsDemographics,
  relatedDocumentIds: survey.relatedDocuments.map((document) => document.id),
  questions: survey.questions.map((question) => {
    const common = {
      id: question.id,
      title: question.title,
      position: question.position,
    }
    if (question.type === 'text') {
      return {
        ...common,
        type: question.type,
        maximumLength: question.maximumLength,
      }
    }
    const variants = question.variants.map((variant) => ({
      id: variant.id,
      title: variant.title,
      position: variant.position,
    }))
    return question.type === 'single'
      ? { ...common, type: question.type, variants }
      : {
          ...common,
          type: question.type,
          variants,
          minimumSelections: question.minimumSelections,
          maximumSelections: question.maximumSelections,
        }
  }),
})

export const normalizeSurveyPositions = (draft: SurveyCreate): void => {
  draft.questions.forEach((question, questionIndex) => {
    question.position = questionIndex * 10
    if (question.type !== 'text') {
      question.variants.forEach((variant, variantIndex) => {
        variant.position = variantIndex * 10
      })
    }
  })
}
