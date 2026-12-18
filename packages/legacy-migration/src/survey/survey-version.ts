import { SurveyImportError } from './survey-error'

export const surveyServingVersion = '0.1.1-beta.18' as const
export type SurveySourceVersion = typeof surveyServingVersion

/** Git identity of the only authoritative Survey version in the Core cohort. */
export const surveyServingCommit =
  '0f5d1a21ecba8918779d620016cf80fe1080859e' as const
export const surveyServingRootTree =
  'f933d49574551e03471e039b4288e59ca475dbf3' as const
export const surveyServingApplicationTree =
  'e493b8d417a3ac8100541b2fe0401f0c426756b2' as const
export const surveyServingDatamodelTree =
  '2b9a36f00fc65313aff8864766dcea75da80033e' as const
export const surveyServingManifestBlob =
  'e5e72d9146c2ab264ce6500b21649b336e002383' as const

export const surveyServingDatamodelBlobs = {
  'about.graphql': '67363633a7ddd701a8d09d33286565d5179f9891',
  'category.graphql': '72a166f0df42b606afd88cd3684175eccaf5f14f',
  'comment.graphql': '9db80a87cccfa5b0870de205bcf8f541fc0e1f36',
  'file.graphql': '14a2e933382bd3ca90184460ff34ca98d839a8c7',
  'like.graphql': 'e3863f666439b43931651b9dc42f153d44b6d4cd',
  'question.graphql': '20a0b852c920f00e6abf5496b5979ca3052a0ff6',
  'response.graphql': '079650d854c84e1e8cf2e96b1c1bdd0b8175f117',
  'status.graphql': '57fa015a50d42546227f65bed327f03b902d589b',
  'survey.graphql': '4e94804564bd242df5364574702b5a4bd1de70a9',
  'surveyAttachment.graphql': '992050129aa44d2dfb03e59ea99397c07001b060',
  'user.graphql': '890f90f29c9e2fc5a48ef97f0e801ef65bb68178',
  'variant.graphql': '9ebe4277d3ba197b7d2773d60fa65dd1505e4d8d',
} as const

export type SurveySourceAdapter = {
  readonly version: SurveySourceVersion
  readonly adapter: 'prisma-1-survey-beta18'
  readonly sourceCommit: typeof surveyServingCommit
  readonly rootTree: typeof surveyServingRootTree
  readonly applicationTree: typeof surveyServingApplicationTree
  readonly datamodelTree: typeof surveyServingDatamodelTree
}

export const selectSurveySourceAdapter = (
  version: string,
): SurveySourceAdapter => {
  if (version !== surveyServingVersion) {
    throw new SurveyImportError(
      'SURVEY_SOURCE_VERSION_UNSUPPORTED',
      'Survey import accepts only the authoritative 0.1.1-beta.18 serving version',
    )
  }
  return {
    version,
    adapter: 'prisma-1-survey-beta18',
    sourceCommit: surveyServingCommit,
    rootTree: surveyServingRootTree,
    applicationTree: surveyServingApplicationTree,
    datamodelTree: surveyServingDatamodelTree,
  }
}
