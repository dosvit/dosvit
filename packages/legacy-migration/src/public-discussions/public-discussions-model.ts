import type {
  JsonValue,
  MigrationRecord,
  PreparedMigrationRecord,
} from '../migration-model'
import type { PublicDiscussionsSourceAdapter } from './public-discussions-version'

export type PublicDiscussionsCoreAssignment = {
  readonly assignmentId: number
  readonly applicationVersionId: 1191
  readonly slug: 'public-discussions'
  readonly status: 'active' | 'inactive'
  readonly favorite: boolean
  readonly migrateFromAssignmentId: number | null
  readonly createdAt: string
  readonly updatedAt: string
}

export type PublicDiscussionsAddressValue = {
  readonly displayLabel: string
  readonly country: string | null
  readonly countryCode: string | null
  readonly region: string | null
  readonly district: string | null
  readonly locality: string
  readonly street: string
  readonly building: string
  readonly apartment: string | null
  readonly postcode: string | null
  readonly provider: 'manual'
  readonly providerPlaceId: null
  readonly latitude: number | null
  readonly longitude: number | null
}

export type PublicDiscussionsReferenceValue = {
  readonly kind: 'community-structure-unit' | 'enterprise'
  readonly id: string
}

export type PublicDiscussionsActorValue = {
  readonly id: string
  readonly displayName: string
  readonly logtoSubject: string
  readonly logtoOrganizationId: string
}

export type PublicDiscussionsMigrationValue =
  | {
      readonly kind: 'public-discussions-settings'
      readonly about: JsonValue
      readonly aboutHtml: string
      readonly sourceHtmlSha256: string
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind:
        | 'public-discussion-category'
        | 'public-discussion-type'
        | 'public-discussion-tag'
      readonly name: string
      readonly color: string | null
      readonly isActive: boolean
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'public-discussion-stored-object'
      readonly originalName: string
      readonly mediaType: string
      readonly sizeBytes: number
      readonly sha256: string
      readonly objectKey: string
      readonly createdAt: string
      readonly readyAt: string
    }
  | {
      readonly kind: 'public-discussion-content-object'
      readonly ownerKind: 'about' | 'act-intro' | 'section' | 'consultation'
      readonly ownerId: string
      readonly objectId: string
      readonly position: number
    }
  | {
      readonly kind: 'public-discussion-act'
      readonly legacyId: string
      readonly title: string
      readonly lifecycle: 'draft' | 'scheduled' | 'open' | 'closed' | 'archived'
      readonly visibility: 'public' | 'hidden'
      readonly intro: JsonValue
      readonly introHtml: string
      readonly sourceHtmlSha256: string
      readonly categoryId: string
      readonly typeId: string
      readonly author: PublicDiscussionsReferenceValue
      readonly initiator: PublicDiscussionsReferenceValue
      readonly opensAt: string
      readonly closesAt: string
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
      readonly archivedAt: string | null
      readonly closedAt: string | null
      readonly closeReason: string | null
    }
  | {
      readonly kind: 'public-discussion-act-tag'
      readonly actId: string
      readonly tagId: string
    }
  | {
      readonly kind: 'public-discussion-act-document'
      readonly actId: string
      readonly documentId: string
      readonly position: number
    }
  | {
      readonly kind: 'public-discussion-section'
      readonly actId: string
      readonly anchorKey: string
      readonly title: string | null
      readonly content: JsonValue
      readonly contentHtml: string
      readonly sourceHtmlSha256: string
      readonly position: number
    }
  | {
      readonly kind: 'public-discussion-comment'
      readonly target:
        | { readonly kind: 'act'; readonly id: string }
        | { readonly kind: 'section'; readonly id: string }
      readonly parentId: string | null
      readonly actor: PublicDiscussionsActorValue
      readonly message: string
      readonly moderation: 'visible' | 'hidden'
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind:
        | 'public-discussion-act-reaction'
        | 'public-discussion-section-reaction'
        | 'public-discussion-comment-reaction'
      readonly targetId: string
      readonly actor: PublicDiscussionsActorValue
      readonly reaction: 'like' | 'dislike'
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'public-discussion-consultation'
      readonly legacyId: string
      readonly title: string
      readonly description: JsonValue
      readonly descriptionHtml: string
      readonly sourceHtmlSha256: string
      readonly startsAt: string
      readonly visibility: 'public' | 'hidden'
      readonly initiator: PublicDiscussionsReferenceValue | null
      readonly address: PublicDiscussionsAddressValue
      readonly addressNote: string | null
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
      readonly archivedAt: string | null
    }
  | {
      readonly kind: 'public-discussion-consultation-act'
      readonly consultationId: string
      readonly actId: string
      readonly position: number
    }
  | {
      readonly kind: 'public-discussion-mapping-evidence'
      readonly sourceEntityType: string
      readonly sourceLegacyId: string
      readonly disposition: string
      readonly evidence: JsonValue
    }

export type PublicDiscussionsPlanRecord =
  PreparedMigrationRecord<PublicDiscussionsMigrationValue>

export type PublicDiscussionsIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'ambiguous-timestamp'
    | 'counter-mismatch'
    | 'decision-conflict'
    | 'duplicate-source-identity'
    | 'duplicate-target-value'
    | 'invalid-address'
    | 'invalid-graph'
    | 'invalid-lifecycle'
    | 'invalid-object-evidence'
    | 'invalid-reference'
    | 'invalid-rich-text'
    | 'invalid-target-value'
    | 'missing-object-evidence'
    | 'missing-reference-mapping'
    | 'participant-cutover-unapproved'
    | 'rich-text-normalized'
    | 'target-model-gap'
    | 'unused-decision'
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  /** Safe diagnostic text; source content and participant PII must not leak. */
  readonly message: string
}

export type PublicDiscussionsPlannedObject = {
  readonly source: {
    readonly storageArea: 'public-discussions-embedded'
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

export type PublicDiscussionsReferenceRequirement =
  | {
      readonly kind: 'community-structure'
      readonly legacyId: string
      readonly targetId: string
    }
  | {
      readonly kind: 'enterprise'
      readonly legacyId: string
      readonly targetId: string
    }
  | {
      readonly kind: 'document'
      readonly legacyId: string
      readonly targetId: string
    }
  | {
      readonly kind: 'actor'
      readonly legacyId: string
      readonly targetId: string
      readonly logtoSubject: string
      readonly logtoOrganizationId: string
      readonly displayName: string
    }

export type PublicDiscussionsPlan = {
  readonly featureEnabled: boolean
  readonly sourceAdapter: PublicDiscussionsSourceAdapter
  readonly coreAssignment: PublicDiscussionsCoreAssignment
  readonly records: readonly PublicDiscussionsPlanRecord[]
  readonly objects: readonly PublicDiscussionsPlannedObject[]
  readonly references: readonly PublicDiscussionsReferenceRequirement[]
  readonly issues: readonly PublicDiscussionsIssue[]
  readonly counts: Readonly<
    Record<PublicDiscussionsMigrationValue['kind'], number>
  >
  readonly sourceCounts: Readonly<Record<string, number>>
  readonly publicRoutes: readonly string[]
  readonly sourceInventoryChecksum: string
  readonly counterEvidence: {
    readonly comments: number
    readonly likes: number
    readonly dislikes: number
  }
}

export type PublicDiscussionsExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}

export type PublicDiscussionsObjectTransferReport = {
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

export type PublicDiscussionsTargetSnapshot = {
  readonly records: readonly MigrationRecord<PublicDiscussionsMigrationValue>[]
}
