import type { JsonValue, PreparedMigrationRecord } from '../migration-model'
import type { SurveySourceAdapter } from './survey-version'

export type SurveyCoreAssignment = {
  readonly assignmentId: number
  readonly applicationVersionId: 1196
  readonly slug: 'survey'
  readonly status: 'active' | 'inactive'
  readonly favorite: boolean
  readonly migrateFromAssignmentId: number | null
  readonly createdAt: string
  readonly updatedAt: string
}

export type SurveyIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'ambiguous-timestamp'
    | 'counter-drift'
    | 'decision-conflict'
    | 'duplicate-source-identity'
    | 'duplicate-target-value'
    | 'invalid-answer'
    | 'invalid-graph'
    | 'invalid-lifecycle'
    | 'invalid-object-evidence'
    | 'invalid-reference'
    | 'invalid-rich-text'
    | 'invalid-target-value'
    | 'missing-decision'
    | 'missing-object-evidence'
    | 'missing-reference-mapping'
    | 'route-continuity'
    | 'target-model-gap'
    | 'unused-decision'
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type SurveyMigrationValue =
  | {
      readonly kind: 'survey-settings'
      readonly about: JsonValue
      readonly aboutHtml: string
      readonly revision: 0
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'survey-category'
      readonly slug: string
      readonly name: string
      readonly color: string | null
      readonly isActive: boolean
      readonly revision: 0
      readonly createdAt: string
      readonly updatedAt: string
      readonly archivedAt: string | null
    }
  | {
      readonly kind: 'survey-stored-object'
      readonly originalName: string
      readonly mediaType: string
      readonly sizeBytes: number
      readonly sha256: string
      readonly objectKey: string
      readonly createdAt: string
      readonly readyAt: string
    }
  | {
      readonly kind: 'survey-survey'
      readonly legacyId: string
      readonly title: string
      readonly description: JsonValue
      readonly descriptionHtml: string
      readonly categoryId: string
      readonly lifecycle: 'draft' | 'scheduled' | 'active' | 'finished'
      readonly visibility: 'public' | 'hidden'
      readonly startsAt: string | null
      readonly endsAt: string | null
      readonly commentsEnabled: boolean
      readonly collectsDemographics: boolean
      readonly revision: 0
      readonly createdAt: string
      readonly updatedAt: string
      readonly finishedAt: string | null
      readonly archivedAt: null
      readonly manualFinishReason: string | null
    }
  | {
      readonly kind: 'survey-document'
      readonly surveyId: string
      readonly documentId: string
      readonly sourcePosition: number
      readonly sourceExternalId: string
    }
  | {
      readonly kind: 'survey-attachment'
      readonly surveyId: string
      readonly objectId: string
      readonly title: string | null
      readonly position: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'survey-question'
      readonly surveyId: string
      readonly type: 'single' | 'multiple' | 'text'
      readonly title: string
      readonly position: number
      readonly minimumSelections: number | null
      readonly maximumSelections: number | null
      readonly maximumLength: number | null
    }
  | {
      readonly kind: 'survey-variant'
      readonly surveyId: string
      readonly questionId: string
      readonly title: string
      readonly position: number
    }
  | {
      readonly kind: 'survey-submission'
      readonly surveyId: string
      readonly actorId: string
      readonly actorDisplayName: string
      readonly submittedAt: string
      readonly ageBand:
        | 'UP_TO_18'
        | '19_TO_25'
        | '26_TO_40'
        | '41_TO_60'
        | 'OVER_60'
        | 'UNDISCLOSED'
        | null
      readonly gender: 'FEMALE' | 'MALE' | 'OTHER' | 'UNDISCLOSED' | null
      readonly consentVersion: string | null
      readonly demographicsCapturedAt: string | null
    }
  | {
      readonly kind: 'survey-answer'
      readonly surveyId: string
      readonly submissionId: string
      readonly questionId: string
      readonly type: 'single' | 'multiple' | 'text'
      readonly text: string | null
    }
  | {
      readonly kind: 'survey-answer-variant'
      readonly answerId: string
      readonly questionId: string
      readonly variantId: string
    }
  | {
      readonly kind: 'survey-comment'
      readonly surveyId: string
      readonly parentId: string | null
      readonly actorId: string
      readonly actorDisplayName: string
      readonly message: string
      readonly moderation: 'visible' | 'hidden'
      readonly revision: 0
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'survey-reaction'
      readonly commentId: string
      readonly actorId: string
      readonly actorDisplayName: string
      readonly reaction: 'like' | 'dislike'
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'survey-mapping-evidence'
      readonly sourceEntityType: string
      readonly sourceLegacyId: string
      readonly disposition: string
    }

export type SurveyPlanRecord = PreparedMigrationRecord<SurveyMigrationValue>

export type SurveyPlannedObject = {
  readonly source: {
    readonly storageArea: 'survey' | 'attachments'
    readonly objectKey: string
    readonly byteSize: number
    readonly sha256: string
    readonly mediaType: string
  }
  readonly target: {
    readonly municipalityId: string
    readonly objectId: string
    readonly objectKey: string
    readonly mediaType: string
  }
}

export type SurveyActorReference = {
  readonly legacyActorId: string
  readonly targetActorId: string
  readonly targetDisplayName: string
}

export type SurveyDocumentReference = {
  readonly legacyDocumentId: string
  readonly targetDocumentId: string
}

export type SurveyPlan = {
  readonly featureEnabled: boolean
  readonly sourceAdapter: SurveySourceAdapter
  readonly coreAssignment: SurveyCoreAssignment
  readonly records: readonly SurveyPlanRecord[]
  readonly objects: readonly SurveyPlannedObject[]
  readonly actors: readonly SurveyActorReference[]
  readonly documents: readonly SurveyDocumentReference[]
  readonly issues: readonly SurveyIssue[]
  readonly counts: Readonly<Record<SurveyMigrationValue['kind'], number>>
  readonly sourceCounts: Readonly<Record<string, number>>
  readonly lifecycleCounts: Readonly<
    Record<'draft' | 'scheduled' | 'active' | 'finished', number>
  >
  readonly publicRoutes: readonly string[]
  readonly legacyRoutes: readonly {
    readonly legacyPath: string
    readonly canonicalPath: string
  }[]
  readonly sourceInventoryChecksum: string
}

export type SurveyExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}

export type SurveyObjectTransferReport = {
  readonly verified: number
  readonly copied: number
  readonly replacedOrphans: number
  readonly unchanged: number
  readonly objects: readonly {
    readonly objectId: string
    readonly byteSize: number
    readonly sha256: string
  }[]
}
