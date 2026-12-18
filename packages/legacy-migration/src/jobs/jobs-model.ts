import type {
  JobAddress,
  JobApplicantSnapshot,
  JobSettings,
} from '@dosvit/contracts/jobs'

import type {
  JsonValue,
  MigrationRecord,
  PreparedMigrationRecord,
} from '../migration-model'
import type { JobsSourceAdapter, JobsSourceVersion } from './jobs-version'

export type JobsMigrationValue =
  | {
      readonly kind: 'settings'
      readonly addressMode: JobSettings['addressMode']
      readonly addressFields: JobSettings['addressFields']
      readonly requireBirthDate: boolean
      readonly requirePhone: boolean
      readonly requireEmail: boolean
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'category'
      readonly name: string
      readonly color: string
      readonly isActive: boolean
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'vacancy'
      readonly legacyId: string
      readonly title: string
      readonly state: 'draft' | 'published' | 'archived'
      readonly categoryId: string
      readonly owner: {
        readonly kind: 'community-structure-unit' | 'enterprise'
        readonly id: string
      }
      readonly contact: {
        readonly kind: 'community-structure-unit' | 'enterprise'
        readonly id: string
      } | null
      readonly territorialUnitId: string | null
      readonly education: string | null
      readonly experience: JsonValue
      readonly experienceHtml: string
      readonly experienceText: string
      readonly languageProficiency: string | null
      readonly appointmentType: 'fixed-term' | 'indefinite'
      readonly appointmentNote: string | null
      readonly legislationKnowledge: JsonValue
      readonly legislationKnowledgeHtml: string
      readonly legislationKnowledgeText: string
      readonly employmentType:
        | 'full-time'
        | 'part-time'
        | 'internship'
        | 'remote'
        | 'project'
      readonly civilServiceCategory: 'a' | 'b' | 'c' | 'other'
      readonly salaryAmount: string
      readonly salaryNote: string | null
      readonly applicationsCloseAt: string | null
      readonly competitionAt: string | null
      readonly competitionAddress: JobAddress | null
      readonly revision: number
      readonly archivedAt: string | null
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'requirement'
      readonly vacancyId: string
      readonly requirementKind:
        | 'additional-requirement'
        | 'responsibility'
        | 'required-document'
      readonly text: string
      readonly position: number
    }
  | {
      readonly kind: 'stored-object'
      readonly municipalityId: string
      readonly ownerFeature: 'jobs'
      readonly objectKey: string
      readonly originalName: string
      readonly mediaType: 'application/pdf'
      readonly sizeBytes: number
      readonly sha256: string
      readonly state: 'ready'
      readonly hasPdfSignature: true
      readonly createdAt: string
      readonly readyAt: string
    }
  | {
      readonly kind: 'competition-result'
      readonly vacancyId: string
      readonly objectId: string
      readonly originalName: string
      readonly mediaType: 'application/pdf'
      readonly byteSize: number
    }
  | {
      readonly kind: 'application'
      readonly legacyId: string
      readonly vacancyId: string
      readonly applicantActorId: string
      readonly applicantSnapshot: JobApplicantSnapshot
      readonly submittedByActorId: string
      readonly source: 'citizen' | 'admin'
      readonly status:
        | 'new'
        | 'in-work'
        | 'rejected'
        | 'participation'
        | 'winner'
      readonly resumeKind: 'text' | 'file'
      readonly resumeDocument: JsonValue | null
      readonly resumeHtml: string | null
      readonly resumeText: string | null
      readonly accompanyingText: string | null
      readonly internalNotes: JsonValue
      readonly internalNotesHtml: string
      readonly anonymizedAt: null
      readonly revision: number
      readonly submittedAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'resume-file'
      readonly applicationId: string
      readonly objectId: string
      readonly originalName: string
      readonly mediaType: 'application/pdf'
      readonly byteSize: number
    }

export type JobsPlanRecord = PreparedMigrationRecord<JobsMigrationValue>

export type JobsIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'decision-conflict'
    | 'duplicate-applicant-vacancy'
    | 'duplicate-source-identity'
    | 'invalid-address'
    | 'invalid-category'
    | 'invalid-file-policy'
    | 'invalid-file-relation'
    | 'invalid-rich-text'
    | 'invalid-settings'
    | 'invalid-target-value'
    | 'invalid-timestamp-order'
    | 'invalid-ukrainian-translation'
    | 'missing-decision'
    | 'missing-object-evidence'
    | 'orphan-source-row'
    | 'relation-conflict'
    | 'resume-count-discrepancy'
    | 'unselected-settings-graph'
    | 'unresolved-cross-feature-reference'
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  /** Safe text only: never include applicant content or contact details. */
  readonly message: string
}

export type JobsReferenceRequirement = {
  readonly kind:
    | 'actor'
    | 'community-structure-unit'
    | 'enterprise'
    | 'territorial-unit'
  readonly targetId: string
}

export type JobsPlannedObject = {
  readonly source: {
    readonly legacyFileId: string
    readonly legacyPath: string
    readonly storageArea: string
    readonly objectKey: string
    readonly byteSize: number
    readonly sha256: string
  }
  readonly target: {
    readonly municipalityId: string
    readonly objectId: string
    readonly objectKey: string
    readonly mediaType: 'application/pdf'
  }
}

export type JobsVerifiedObject = {
  readonly objectId: string
  readonly byteSize: number
  readonly sha256: string
}

export type JobsObjectTransferReport = {
  readonly verified: number
  readonly copied: number
  readonly replacedOrphans: number
  readonly unchanged: number
  readonly objects: readonly JobsVerifiedObject[]
}

export type JobsResumeCountEvidence = {
  readonly vacancyLegacyId: string
  readonly sourceStoredCount: number | null
  readonly authoritativeCount: number
  readonly matches: boolean
}

export type JobsRolloutHistoryEntry = {
  readonly moduleId: number
  readonly version: string
  readonly status: 'fallback' | 'suspended'
}

export type JobsPlan = {
  readonly sourceVersion: JobsSourceVersion
  readonly sourceCommit: string
  readonly sourceAdapter: JobsSourceAdapter
  readonly rolloutHistory: readonly JobsRolloutHistoryEntry[]
  readonly featureEnabled: boolean
  readonly records: readonly JobsPlanRecord[]
  readonly objects: readonly JobsPlannedObject[]
  readonly references: readonly JobsReferenceRequirement[]
  readonly issues: readonly JobsIssue[]
  readonly counts: Readonly<Record<JobsMigrationValue['kind'], number>>
  readonly dimensionCounts: Readonly<Record<string, number>>
  readonly dispositionCounts: Readonly<Record<string, number>>
  readonly sourceCounts: Readonly<Record<string, number>>
  readonly resumeCountEvidence: readonly JobsResumeCountEvidence[]
  readonly sourceInventoryChecksum: string
  readonly publicRoutes: readonly string[]
}

export type JobsExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}

export type JobsTargetSnapshot = {
  readonly records: readonly MigrationRecord<JobsMigrationValue>[]
  readonly featureEnabled: boolean
  readonly publicRoutes: readonly string[]
  readonly identityMappingCount: number
  readonly publicSearchObjectIds: readonly string[]
  readonly historicalSideEffectCount: number
  readonly checkpoint: {
    readonly scopeId: string
    readonly manifestChecksum: string
    readonly status: 'completed'
  }
  readonly completionAudit: {
    readonly municipalityId: string
    readonly featureKey: 'jobs'
    readonly action: 'jobs.legacy-import.completed'
    readonly targetId: string
    readonly details: {
      readonly scopeId: string
      readonly manifestChecksum: string
      readonly extractedRecordCount: number
      readonly loadedRecordCount: number
      readonly sourceChecksum: string
      readonly targetChecksum: string
      readonly featureEnabled: boolean
    }
  }
}
