import type { JsonValue, PreparedMigrationRecord } from '../migration-model'

export const staticPagesSourceVersions = [
  '2.1.0-beta.9',
  '2.1.0-beta.10',
] as const

export type StaticPagesSourceVersion =
  (typeof staticPagesSourceVersions)[number]

export type StaticPagesMigrationValue =
  | {
      readonly kind: 'group'
      readonly slug: string
      readonly title: string
      readonly menuIcon: string | null
      readonly isActive: boolean
      readonly sort: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'stored-object'
      readonly municipalityId: string
      readonly ownerFeature: string
      readonly objectKey: string
      readonly originalName: string
      readonly mediaType: string
      readonly sizeBytes: number
      readonly sha256: string
      readonly state: 'pending' | 'ready' | 'retired' | 'deleted'
      readonly createdAt: string
      readonly readyAt: string | null
      readonly retiredAt: string | null
      readonly deletedAt: string | null
    }
  | {
      readonly kind: 'gallery-item'
      readonly pageId: string
      readonly storedObjectId: string
      readonly altText: string | null
      readonly sort: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'document'
      readonly pageId: string
      readonly storedObjectId: string
      readonly title: string | null
      readonly sort: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'page'
      readonly groupId: string | null
      readonly slug: string
      readonly title: string
      readonly body: JsonValue
      readonly bodyHtml: string
      readonly state: 'draft' | 'published'
      readonly publishedAt: string | null
      readonly inMenu: boolean
      readonly menuIcon: string | null
      readonly sort: number
      readonly createdAt: string
      readonly updatedAt: string
    }

export type StaticPagesPlanRecord =
  PreparedMigrationRecord<StaticPagesMigrationValue>

export type StaticPagesIssueSeverity = 'blocker' | 'warning'

export type StaticPagesIssueCode =
  | 'body-html-parse-error'
  | 'duplicate-source-identity'
  | 'duplicate-slug'
  | 'inline-asset-evidence-missing'
  | 'invalid-group-reference'
  | 'invalid-menu-count'
  | 'invalid-source-relation'
  | 'invalid-target-value'
  | 'invalid-ukrainian-translation'
  | 'nullable-legacy-value-normalized'
  | 'rich-text-heading-normalized'
  | 'rich-text-container-normalized'
  | 'unsupported-rich-text'

export type StaticPagesIssue = {
  readonly severity: StaticPagesIssueSeverity
  readonly code: StaticPagesIssueCode
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type StaticPagesAssetEvidence = {
  readonly galleries: {
    readonly count: number
    readonly checksum: string
  }
  readonly galleryItems: {
    readonly count: number
    readonly checksum: string
  }
  readonly documents: {
    readonly count: number
    readonly checksum: string
  }
  readonly files: {
    readonly count: number
    readonly checksum: string
    readonly totalBytes: number
    readonly contentSetChecksum: string
  }
}

export type StaticPagesPlannedObject = {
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

export type StaticPagesVerifiedObject = {
  readonly objectId: string
  readonly byteSize: number
  readonly sha256: string
}

export type StaticPagesObjectTransferReport = {
  readonly verified: number
  readonly copied: number
  readonly replacedOrphans: number
  readonly unchanged: number
  readonly objects: readonly StaticPagesVerifiedObject[]
}

export type StaticPagesPlan = {
  readonly sourceVersion: StaticPagesSourceVersion
  readonly records: readonly StaticPagesPlanRecord[]
  readonly objects: readonly StaticPagesPlannedObject[]
  readonly issues: readonly StaticPagesIssue[]
  readonly counts: {
    readonly groups: number
    readonly activeGroups: number
    readonly pages: number
    readonly publishedPages: number
    readonly draftPages: number
    readonly groupTranslations: number
    readonly pageTranslations: number
  }
  readonly assets: StaticPagesAssetEvidence
}

export type StaticPagesExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}
