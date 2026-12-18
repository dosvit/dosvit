import type { JsonValue, PreparedMigrationRecord } from '../migration-model'
import type { PlatformLegacyRedirectPlan } from '../platform-legacy-redirects'

export type DocumentsMigrationValue =
  | {
      readonly kind: 'type'
      readonly title: string
      readonly color: string | null
      readonly sortOrder: number
      readonly isActive: boolean
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'business-status'
      readonly title: string
      readonly color: string | null
      readonly isActive: boolean
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'category'
      readonly title: string
      readonly sortOrder: number
      readonly isActive: boolean
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'tag'
      readonly title: string
      readonly color: string | null
      readonly isActive: boolean
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'keyword'
      readonly title: string
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'convocation'
      readonly title: string
      readonly sortOrder: number | null
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'session'
      readonly convocationId: string | null
      readonly title: string
      readonly sortOrder: number | null
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'stored-object'
      readonly municipalityId: string
      readonly ownerFeature: 'documents'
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
      readonly kind: 'document'
      readonly number: string | null
      readonly title: string
      readonly state: 'draft' | 'published'
      readonly typeId: string
      readonly businessStatusId: string
      readonly categoryId: string | null
      readonly sessionId: string | null
      readonly convocationId: string | null
      readonly responsibleUnitId: string | null
      readonly publicationDate: string
      readonly acceptedOn: string | null
      readonly expiresOn: string | null
      readonly createdAt: string
      readonly updatedAt: string
      readonly archivedAt: string | null
    }
  | {
      readonly kind: 'document-tag'
      readonly documentId: string
      readonly tagId: string
    }
  | {
      readonly kind: 'document-keyword'
      readonly documentId: string
      readonly keywordId: string
    }
  | {
      readonly kind: 'document-relation'
      readonly sourceDocumentId: string
      readonly targetDocumentId: string
    }
  | {
      readonly kind: 'document-attachment'
      readonly documentId: string
      readonly storedObjectId: string | null
      readonly role: 'main' | 'attachment'
      readonly title: string | null
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'archive'
      readonly slug: string
      readonly title: string
      readonly year: number | null
      readonly state: 'draft' | 'published'
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
      readonly archivedAt: string | null
    }
  | {
      readonly kind: 'archive-directory'
      readonly archiveId: string
      readonly parentId: string | null
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'archive-file'
      readonly archiveId: string
      readonly directoryId: string | null
      readonly storedObjectId: string | null
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }

export type DocumentsPlanRecord =
  PreparedMigrationRecord<DocumentsMigrationValue>

export type DocumentsIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'abandoned-migration-residue'
    | 'ambiguous-governance-value'
    | 'duplicate-source-identity'
    | 'duplicate-target-slug'
    | 'file-metadata-mismatch'
    | 'file-policy-rejected'
    | 'invalid-color'
    | 'invalid-date-order'
    | 'invalid-order'
    | 'invalid-reference'
    | 'invalid-related-edge'
    | 'invalid-slug'
    | 'invalid-target-value'
    | 'invalid-ukrainian-translation'
    | 'missing-main-file'
    | 'missing-source-object'
    | 'normalized-value'
    | 'null-file-relation'
    | 'orphan-source-row'
    | 'responsible-unit-mismatch'
    | 'session-representation-mismatch'
    | 'unsupported-source-object'
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type DocumentsPlannedObject = {
  readonly source: {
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

export type DocumentsVerifiedObject = {
  readonly objectId: string
  readonly byteSize: number
  readonly sha256: string
}

export type DocumentsObjectTransferReport = {
  readonly verified: number
  readonly copied: number
  readonly replacedOrphans: number
  readonly unchanged: number
  readonly objects: readonly DocumentsVerifiedObject[]
}

export type DocumentsGovernanceDecision = {
  readonly documentLegacyId: string
  readonly scalarSession: number | null
  readonly scalarConvocation: string | null
  readonly relationalSessionLegacyId: string | null
  readonly targetSessionId: string | null
  readonly targetConvocationId: string | null
  readonly outcome:
    | 'none'
    | 'scalar-only'
    | 'relational'
    | 'matched-both'
    | 'blocked'
}

export type DocumentsCoreAssignmentEvidence = {
  readonly assignmentId: number
  readonly applicationVersionId: 1208
  readonly applicationRegistrationId: 'abff072e-7f7d-4131-a01f-51629db64ae3'
  readonly slug: 'documents'
  readonly status: 'active' | 'inactive'
  readonly favorite: boolean
  readonly migrateFromAssignmentId: number | null
  readonly createdAt: string
  readonly updatedAt: string
}

export type DocumentsPlan = {
  readonly sourceVersion: '0.1.1-beta.26'
  readonly featureEnabled: boolean
  readonly coreAssignment: DocumentsCoreAssignmentEvidence
  readonly records: readonly DocumentsPlanRecord[]
  readonly objects: readonly DocumentsPlannedObject[]
  readonly issues: readonly DocumentsIssue[]
  readonly counts: Readonly<Record<DocumentsMigrationValue['kind'], number>>
  readonly sourceCounts: Readonly<Record<string, number>>
  readonly routes: readonly string[]
  readonly legacyRedirects: readonly PlatformLegacyRedirectPlan[]
  readonly governanceDecisions: readonly DocumentsGovernanceDecision[]
  readonly sourceInventoryChecksum: string
}

export type DocumentsExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}

export type DocumentsTargetJson = JsonValue
