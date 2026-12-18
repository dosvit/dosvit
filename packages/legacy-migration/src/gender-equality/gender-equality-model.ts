import type { GenderEqualitySectionKey } from '@dosvit/contracts/gender-equality'

import type { JsonValue, PreparedMigrationRecord } from '../migration-model'
import type { SupportedGenderEqualitySourceVersion } from './gender-equality-version'

export type GenderEqualityMigrationValue =
  | {
      readonly kind: 'gender-equality-section'
      readonly key: GenderEqualitySectionKey
      readonly legacyArticleId: string | null
      readonly body: JsonValue
      readonly bodyHtml: string
      readonly isPublished: boolean
      readonly revision: 1
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'gender-equality-settings'
      readonly legacySettingsId: string | null
      readonly newsTagId: string | null
      readonly documentsTagId: string | null
      readonly revision: 1
      readonly createdAt: string
      readonly updatedAt: string
    }

export type GenderEqualityPlanRecord =
  PreparedMigrationRecord<GenderEqualityMigrationValue>

export type GenderEqualityIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'abandoned-migration-residue'
    | 'decision-conflict'
    | 'duplicate-source-identity'
    | 'duplicate-section-type'
    | 'invalid-rich-text'
    | 'invalid-target-value'
    | 'invalid-timestamp-order'
    | 'missing-decision'
    | 'multiple-settings-rows'
    | 'unexpected-business-table'
    | 'unknown-section-type'
    | 'unused-decision'
  readonly entityType: 'Article' | 'Settings' | 'SourceSchema'
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type GenderEqualityReferenceRequirement = {
  readonly kind: 'news-tag' | 'documents-tag'
  readonly targetId: string
}

export type GenderEqualityCoreAssignmentEvidence = {
  readonly assignmentId: number
  readonly applicationVersionId: 1142
  readonly applicationRegistrationId: '5e85476c-61cc-4eec-b41d-f1ab48aab8d6'
  readonly slug: 'gender-equality'
  readonly status: 'active' | 'inactive'
  readonly favorite: boolean
  readonly createdAt: string
  readonly updatedAt: string
  readonly sourceVersion: SupportedGenderEqualitySourceVersion
  readonly sourceCommit: string
}

export type GenderEqualityPlan = {
  readonly sourceVersion: SupportedGenderEqualitySourceVersion
  readonly sourceCommit: string
  readonly coreAssignment: GenderEqualityCoreAssignmentEvidence
  readonly featureEnabled: boolean
  readonly records: readonly GenderEqualityPlanRecord[]
  readonly references: readonly GenderEqualityReferenceRequirement[]
  readonly issues: readonly GenderEqualityIssue[]
  readonly counts: {
    readonly sourceArticles: number
    readonly mappedArticles: number
    readonly defaultedSections: number
    readonly unknownArticles: number
    readonly sourceSettings: number
    readonly selectedSettings: number
    readonly discardedSettings: number
    readonly publishedSections: number
    readonly targetRecords: 11
  }
  readonly publishedSectionKeys: readonly GenderEqualitySectionKey[]
  readonly publicRoutes: readonly string[]
  readonly sourceInventoryChecksum: string
}

export type GenderEqualityExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}
