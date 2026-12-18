import type {
  JsonValue,
  MigrationRecord,
  PreparedMigrationRecord,
} from '../migration-model'
import type { PlatformLegacyRedirectPlan } from '../platform-legacy-redirects'
import type {
  AppealsSourceAdapter,
  AppealsSourceVersion,
} from './appeals-version'

export type AppealsImportedActor = {
  readonly actorId: string
  readonly displayName: string
  readonly email: string | null
  readonly phone: string | null
}

export type AppealsImportedStatus = {
  readonly id: string
  readonly code: string
  readonly label: string
  readonly color: string
  readonly behavior:
    | 'submitted'
    | 'in-review'
    | 'action-required'
    | 'resolved'
    | 'rejected'
    | 'legacy-other'
  readonly isPublic: boolean
  readonly isInitial: boolean
  readonly isTerminal: boolean
  readonly isActive: boolean
  readonly position: number
  readonly revision: number
  readonly createdAt: string
  readonly updatedAt: string
}

export type AppealsMigrationValue =
  | {
      readonly kind: 'settings'
      readonly profileRequirements: JsonValue
      readonly rules: {
        readonly content: JsonValue
        readonly contentHtml: string
        readonly version: string
        readonly effectiveAt: string
      }
      readonly terms: {
        readonly content: JsonValue
        readonly contentHtml: string
        readonly version: string
        readonly effectiveAt: string
      }
      readonly reminderAfterHours: number | null
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'settings-document'
      readonly documentId: string
      readonly position: number
    }
  | {
      readonly kind: 'state'
      readonly numberSequence: number
      readonly workflowRevision: number
    }
  | {
      readonly kind: 'topic'
      readonly code: string
      readonly label: string
      readonly color: string | null
      readonly isActive: boolean
      readonly position: number
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | ({ readonly kind: 'status' } & Omit<AppealsImportedStatus, 'id'>)
  | {
      readonly kind: 'transition'
      readonly fromStatusId: string
      readonly toStatusId: string
      readonly requiresResponse: boolean
      readonly requiresResponsible: boolean
      readonly isActive: boolean
      readonly revision: number
    }
  | {
      readonly kind: 'stored-object'
      readonly municipalityId: string
      readonly ownerFeature: 'appeals'
      readonly objectKey: string
      readonly originalName: string
      readonly mediaType: string
      readonly sizeBytes: number
      readonly sha256: string
      readonly state: 'ready'
      readonly createdAt: string
      readonly readyAt: string
    }
  | {
      readonly kind: 'appeal'
      readonly number: string
      readonly source: 'citizen' | 'admin'
      readonly type: 'proposal' | 'complaint' | 'application'
      readonly isPublic: boolean
      readonly topicId: string
      readonly statusId: string
      readonly author: AppealsImportedActor
      readonly submittedBy: AppealsImportedActor
      readonly body: JsonValue
      readonly bodyHtml: string
      readonly bodyText: string
      readonly response: JsonValue | null
      readonly responseHtml: string | null
      readonly responseText: string | null
      readonly address: JsonValue | null
      readonly responsible: {
        readonly kind: 'community-structure-unit' | 'enterprise'
        readonly referenceId: string
        readonly title: string
        readonly publicPath: string | null
        readonly isHistorical: boolean
      } | null
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'file'
      readonly appealId: string
      readonly objectId: string
      readonly role: 'cover' | 'gallery' | 'video' | 'document'
      readonly title: string | null
      readonly position: number
      readonly originalName: string
      readonly mediaType:
        | 'image/jpeg'
        | 'image/png'
        | 'video/mp4'
        | 'application/pdf'
      readonly byteSize: number
    }
  | {
      readonly kind: 'status-event'
      readonly appealId: string
      readonly position: number
      readonly fromStatus: AppealsImportedStatus | null
      readonly toStatus: AppealsImportedStatus
      readonly actor: AppealsImportedActor
      readonly reason: null
      readonly imported: true
      readonly createdAt: string
    }

export type AppealsPlanRecord = PreparedMigrationRecord<AppealsMigrationValue>

export type AppealsIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'abandoned-migration-residue'
    | 'duplicate-number'
    | 'duplicate-settings'
    | 'duplicate-source-identity'
    | 'history-actor-unavailable'
    | 'history-anomaly'
    | 'history-current-mismatch'
    | 'history-status-snapshot-unavailable'
    | 'invalid-address'
    | 'invalid-file-policy'
    | 'invalid-file-relation'
    | 'invalid-rich-text'
    | 'invalid-target-value'
    | 'invalid-ukrainian-translation'
    | 'missing-object-evidence'
    | 'orphan-source-row'
    | 'relation-conflict'
    | 'relation-user-temp-conflict'
    | 'synthetic-coordinate-cluster'
    | 'unresolved-actor'
    | 'unresolved-cross-feature-reference'
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  /** Safe text only: never include source content, names, email, or phone. */
  readonly message: string
}

export type AppealsPlannedObject = {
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
    readonly mediaType: string
  }
}

export type AppealsVerifiedObject = {
  readonly objectId: string
  readonly byteSize: number
  readonly sha256: string
}

export type AppealsObjectTransferReport = {
  readonly verified: number
  readonly copied: number
  readonly replacedOrphans: number
  readonly unchanged: number
  readonly objects: readonly AppealsVerifiedObject[]
}

export type AppealsContentEvidence = {
  readonly appealLegacyId: string
  readonly rawType: 'PROPOSAL' | 'COMPLIANT' | 'APPLICATION' | null
  readonly bodySourceSha256: string
  readonly bodyTargetSha256: string
  readonly responseSourceSha256: string | null
  readonly responseTargetSha256: string | null
}

export type AppealsPlan = {
  readonly sourceVersion: AppealsSourceVersion
  readonly sourceAdapter: AppealsSourceAdapter
  readonly featureEnabled: boolean
  readonly records: readonly AppealsPlanRecord[]
  readonly objects: readonly AppealsPlannedObject[]
  readonly issues: readonly AppealsIssue[]
  readonly counts: Readonly<Record<AppealsMigrationValue['kind'], number>>
  readonly dimensionCounts: Readonly<Record<string, number>>
  readonly contentEvidence: readonly AppealsContentEvidence[]
  readonly sourceInventoryChecksum: string
  readonly publicRoutes: readonly string[]
  readonly legacyRedirects: readonly PlatformLegacyRedirectPlan[]
}

export type AppealsExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}

export type AppealsTargetSnapshot = {
  readonly records: readonly MigrationRecord<AppealsMigrationValue>[]
  readonly featureEnabled: boolean
  readonly publicRoutes: readonly string[]
}
