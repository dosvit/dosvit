import type { JsonValue, PreparedMigrationRecord } from '../migration-model'
import type { NewsImageMediaType } from './news-source-schema'
import type { NewsSourceAdapter } from './news-version'

export type NewsMigrationValue =
  | {
      readonly kind: 'category'
      readonly slug: string
      readonly label: string
      readonly description: string | null
      readonly color: string | null
      readonly isActive: boolean
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'tag'
      readonly slug: string
      readonly label: string
      readonly color: string | null
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'stored-object'
      readonly municipalityId: string
      readonly ownerFeature: 'news'
      readonly objectKey: string
      readonly originalName: string
      readonly mediaType: NewsImageMediaType
      readonly sizeBytes: number
      readonly sha256: string
      readonly state: 'ready'
      readonly createdAt: string
      readonly readyAt: string
    }
  | {
      readonly kind: 'article'
      readonly slug: string
      readonly title: string
      readonly teaser: string
      readonly categoryId: string
      readonly body: JsonValue
      readonly bodyHtml: string
      readonly coverObjectId: string | null
      readonly state: 'draft' | 'published'
      readonly publishedAt: string | null
      readonly isPinned: boolean
      readonly isHighlighted: boolean
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'article-tag'
      readonly articleId: string
      readonly tagId: string
    }
  | {
      readonly kind: 'gallery-item'
      readonly articleId: string
      readonly objectId: string
      readonly caption: string | null
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'inline-image'
      readonly articleId: string
      readonly objectId: string
    }
  | {
      readonly kind: 'article-document'
      readonly articleId: string
      readonly documentId: string
    }

export type NewsPlanRecord = PreparedMigrationRecord<NewsMigrationValue>

export type NewsIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'decision-conflict'
    | 'duplicate-source-identity'
    | 'duplicate-target-slug'
    | 'duplicate-target-title'
    | 'inline-image-normalized'
    | 'invalid-document-graph'
    | 'invalid-editorial-state'
    | 'invalid-object-evidence'
    | 'invalid-relation'
    | 'invalid-rich-text'
    | 'invalid-target-value'
    | 'invalid-timestamp-order'
    | 'invalid-ukrainian-translation'
    | 'missing-object-evidence'
    | 'orphan-source-row'
    | 'reviewed-document-exception'
    | 'reviewed-editorial-resolution'
    | 'unresolved-document-reference'
    | 'unused-decision'
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type NewsPlannedObject = {
  readonly source: {
    readonly kind: 'file' | 'inline-asset'
    readonly legacyId: string
    readonly storageArea: string
    readonly objectKey: string
    readonly byteSize: number
    readonly sha256: string
    readonly mediaType: NewsImageMediaType
  }
  readonly target: {
    readonly municipalityId: string
    readonly objectId: string
    readonly objectKey: string
    readonly mediaType: NewsImageMediaType
  }
}

export type NewsObjectTransferReport = {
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

export type NewsPlan = {
  readonly sourceAdapter: NewsSourceAdapter
  readonly coreAssignment: {
    readonly assignmentId: number
    readonly applicationVersionId: 1192
    readonly status: 'active' | 'inactive'
  }
  readonly featureEnabled: boolean
  readonly records: readonly NewsPlanRecord[]
  readonly objects: readonly NewsPlannedObject[]
  readonly documentTargetIds: readonly string[]
  readonly issues: readonly NewsIssue[]
  readonly counts: Readonly<Record<NewsMigrationValue['kind'], number>>
  readonly sourceCounts: Readonly<Record<string, number>>
  readonly statusCounts: {
    readonly active: number
    readonly inactive: number
    readonly null: number
  }
  readonly publicRoutes: readonly string[]
  readonly sourceInventoryChecksum: string
}

export type NewsExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}

export type NewsTargetSnapshot = {
  readonly records: readonly {
    readonly identity: NewsPlanRecord['identity']
    readonly mappingKey: string
    readonly targetId: string
    readonly value: JsonValue
  }[]
  readonly mappingCount: number
  readonly mappingChecksum: string
  readonly namespaceCounts: Readonly<Record<NewsMigrationValue['kind'], number>>
  readonly checkpoint: {
    readonly scopeId: string
    readonly manifestChecksum: string
    readonly status: 'completed'
  }
  readonly auditCount: number
}
