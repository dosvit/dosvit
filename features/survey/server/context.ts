import type { SurveyRepository } from './repository'

export type SurveyActor = {
  readonly actorId: string
  readonly displayName: string | null
  readonly subject: string
  readonly organizationId: string
  readonly scopes: readonly string[]
}

export type SurveyMunicipality = {
  readonly id: string
  readonly organizationId: string | null
  readonly enabledFeatureKeys: readonly string[]
}

export type SurveyRecordSearchAction =
  | 'create'
  | 'update-draft'
  | 'schedule'
  | 'start'
  | 'show'
  | 'hide'
  | 'finish'
  | 'archive'

export type SurveyDictionarySearchAction =
  | 'create-category'
  | 'update-category'
  | 'archive-category'

export type SurveySearchMutation = {
  readonly municipalityId: string
  readonly requestId: string
  readonly action: SurveyRecordSearchAction | SurveyDictionarySearchAction
  readonly targetId: string
}

/**
 * Search delivery belongs to the API host. Implementations absorb transport
 * failures because the feature mutation is already committed at this boundary.
 */
export type SurveySearchPublisher = {
  readonly requestSurveyProjection: (
    mutation: SurveySearchMutation & {
      readonly action: SurveyRecordSearchAction
    },
  ) => Promise<void>
  readonly requestFullRebuild: (
    mutation: SurveySearchMutation & {
      readonly action: SurveyDictionarySearchAction
    },
  ) => Promise<void>
}

/**
 * The host resolves municipality, identity, feature enablement, and time. The
 * repository is already bound to exactly one municipality database.
 */
export type SurveyServerContext = {
  readonly actor: SurveyActor | null
  readonly municipality: SurveyMunicipality
  readonly requestId: string
  readonly now: Date
  readonly surveyRepository: SurveyRepository
  readonly surveySearchPublisher?: SurveySearchPublisher
}
