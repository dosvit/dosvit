import type { BroadcastVideoKind } from '@dosvit/contracts/broadcasts'

import type {
  JsonValue,
  MigrationCheckpoint,
  MigrationRecord,
  PreparedMigrationRecord,
} from '../migration-model'
import type { PlatformLegacyRedirectPlan } from '../platform-legacy-redirects'
import type { BroadcastsSourceAdapter } from './broadcasts-version'

export type BroadcastsMigrationValue =
  | {
      readonly kind: 'broadcast-video'
      readonly legacyVideoId: string
      readonly videoKind: BroadcastVideoKind
      readonly state: 'draft' | 'published'
      readonly title: string
      readonly description: string | null
      readonly durationLabel: string | null
      readonly youtubeVideoId: string
      readonly eventAt: string
      readonly sessionId: string | null
      readonly convocationId: string | null
      readonly coverObjectId: string | null
      readonly createdAt: string
      readonly updatedAt: string
      readonly archivedAt: null
    }
  | {
      readonly kind: 'broadcast-about'
      readonly legacyAboutId: string | null
      readonly legacyTranslationId: string | null
      readonly aboutKind: BroadcastVideoKind
      readonly body: JsonValue
      readonly bodyHtml: string
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'stored-object'
      readonly legacyFileId: string
      readonly municipalityId: string
      readonly ownerFeature: 'broadcasts'
      readonly objectKey: string
      readonly originalName: string
      readonly mediaType: 'image/jpeg' | 'image/png' | 'image/webp'
      readonly sizeBytes: number
      readonly sha256: string
      readonly state: 'ready'
      readonly createdAt: string
      readonly readyAt: string
    }

export type BroadcastsPlanRecord =
  PreparedMigrationRecord<BroadcastsMigrationValue>

export type BroadcastsIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'decision-conflict'
    | 'duplicate-source-identity'
    | 'invalid-about-graph'
    | 'invalid-cover-graph'
    | 'invalid-rich-text'
    | 'invalid-target-value'
    | 'invalid-timestamp-order'
    | 'invalid-youtube-source'
    | 'missing-decision'
    | 'missing-object-evidence'
    | 'orphan-source-row'
    | 'reviewed-governance-normalization'
    | 'unsupported-pin-evidence'
    | 'unused-decision'
    | 'youtube-id-derived'
  readonly entityType:
    | 'About'
    | 'AboutTranslation'
    | 'File'
    | 'Source'
    | 'Video'
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type BroadcastsReferenceRequirement = {
  readonly videoLegacyId: string
  readonly sessionId: string | null
  readonly convocationId: string | null
}

export type BroadcastsPlannedObject = {
  readonly source: {
    readonly legacyFileId: string
    readonly storageArea: string
    readonly objectKey: string
    readonly byteSize: number
    readonly sha256: string
    readonly mediaType: 'image/jpeg' | 'image/png' | 'image/webp'
  }
  readonly target: {
    readonly municipalityId: string
    readonly objectId: string
    readonly objectKey: string
    readonly mediaType: 'image/jpeg' | 'image/png' | 'image/webp'
  }
}

export type BroadcastsVerifiedObject = {
  readonly objectId: string
  readonly byteSize: number
  readonly sha256: string
}

export type BroadcastsObjectTransferReport = {
  readonly verified: number
  readonly copied: number
  readonly replacedOrphans: number
  readonly unchanged: number
  readonly objects: readonly BroadcastsVerifiedObject[]
}

export type BroadcastsCoreAssignmentEvidence = {
  readonly assignmentId: number
  readonly applicationVersionId: 1125 | 1163
  readonly applicationRegistrationId:
    | 'd31e0006-b236-4d39-8a3d-a6b90cfa0db6'
    | '2e0927dd-8264-4e3e-8c70-8fb710a54eef'
  readonly slug: 'broadcasts'
  readonly status: 'active' | 'inactive'
  readonly favorite: boolean
  readonly createdAt: string
  readonly updatedAt: string
  readonly sourceVersion: BroadcastsSourceAdapter['version']
  readonly sourceCommit: string
}

export type BroadcastsPlan = {
  readonly sourceAdapter: BroadcastsSourceAdapter
  readonly coreAssignment: BroadcastsCoreAssignmentEvidence
  readonly featureEnabled: boolean
  readonly records: readonly BroadcastsPlanRecord[]
  readonly objects: readonly BroadcastsPlannedObject[]
  readonly references: readonly BroadcastsReferenceRequirement[]
  readonly issues: readonly BroadcastsIssue[]
  readonly counts: Readonly<Record<BroadcastsMigrationValue['kind'], number>>
  readonly sourceCounts: Readonly<Record<string, number>>
  readonly statusCounts: {
    readonly active: number
    readonly inactive: number
  }
  readonly kindCounts: {
    readonly boardMeetings: number
    readonly surveillance: number
  }
  readonly pinCounts: {
    readonly null: number
    readonly false: number
    readonly true: number
  }
  readonly publicRoutes: readonly string[]
  readonly legacyRedirects: readonly PlatformLegacyRedirectPlan[]
  readonly sourceInventoryChecksum: string
}

export type BroadcastsCompletionAudit = {
  readonly municipalityId: string
  readonly featureKey: 'broadcasts'
  readonly action: 'broadcasts.legacy-import.completed'
  readonly targetId: string
  readonly details: {
    readonly scopeId: string
    readonly manifestChecksum: string
    readonly extractedRecordCount: number
    readonly loadedRecordCount: number
    readonly sourceChecksum: string
    readonly targetChecksum: string
    readonly featureEnabled: boolean
    readonly sourceVersion: BroadcastsSourceAdapter['version']
    readonly coreAssignmentId: number
    readonly sourceInventoryChecksum: string
    readonly objectCount: number
  }
}

export type BroadcastsTargetSnapshot = {
  readonly checkpoint: MigrationCheckpoint
  readonly records: readonly MigrationRecord<BroadcastsMigrationValue>[]
  readonly identityMappingCount: number
  readonly featureEnabled: boolean
  readonly publicRoutes: readonly string[]
  readonly completionAudit: BroadcastsCompletionAudit
}

export type BroadcastsExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}
