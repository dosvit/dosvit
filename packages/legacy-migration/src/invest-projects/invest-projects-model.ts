import type { JsonValue, PreparedMigrationRecord } from '../migration-model'
import type {
  InvestmentProjectsSourceAdapter,
  InvestmentProjectsSourceVersion,
} from './invest-projects-version'

export type InvestmentProjectsMigrationValue =
  | {
      readonly kind: 'category'
      readonly slug: string
      readonly name: string
      readonly color: string | null
      readonly isActive: boolean
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'funding-source'
      readonly name: string
      readonly isActive: boolean
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'tag'
      readonly name: string
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'stored-object'
      readonly municipalityId: string
      readonly ownerFeature: 'invest-projects'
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
      readonly kind: 'project'
      readonly slug: string
      readonly projectNumber: string | null
      readonly title: string
      readonly introduction: string | null
      readonly descriptionJson: JsonValue
      readonly descriptionHtml: string
      readonly keyStepsJson: JsonValue | null
      readonly keyStepsHtml: string | null
      readonly categoryId: string
      readonly fundingSourceId: string | null
      readonly budgetAmount: string
      readonly profitabilityPercent: number
      readonly paybackMonths: number
      readonly author: string | null
      readonly creationOn: string | null
      readonly implementationOn: string | null
      readonly completionOn: string | null
      readonly lifecycle: 'draft' | 'published'
      readonly coverObjectId: string | null
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'address'
      readonly projectId: string
      readonly position: number
      readonly postcode: string | null
      readonly country: string | null
      readonly countryCode: string | null
      readonly city: string | null
      readonly territorialUnitId: string | null
      readonly region: string | null
      readonly district: string | null
      readonly street: string | null
      readonly building: string | null
      readonly apartment: string | null
      readonly latitude: number | null
      readonly longitude: number | null
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'project-tag'
      readonly projectId: string
      readonly tagId: string
    }
  | {
      readonly kind: 'gallery-item'
      readonly projectId: string
      readonly objectId: string
      readonly caption: string | null
      readonly position: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'document'
      readonly projectId: string
      readonly objectId: string
      readonly title: string
      readonly position: number
      readonly createdAt: string
      readonly updatedAt: string
    }

export type InvestmentProjectsPlanRecord =
  PreparedMigrationRecord<InvestmentProjectsMigrationValue>

export type InvestmentProjectsIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'abandoned-migration-residue'
    | 'conflicting-address'
    | 'duplicate-source-identity'
    | 'duplicate-target-name'
    | 'duplicate-target-slug'
    | 'invalid-date-order'
    | 'invalid-reference'
    | 'invalid-relation'
    | 'invalid-rich-text'
    | 'invalid-target-value'
    | 'invalid-ukrainian-translation'
    | 'legacy-state-differs'
    | 'orphan-source-row'
    | 'relation-order-fallback'
    | 'unresolved-territorial-unit'
    | 'unsupported-rich-text'
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type InvestmentProjectsPlannedObject = {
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

export type InvestmentProjectsVerifiedObject = {
  readonly objectId: string
  readonly byteSize: number
  readonly sha256: string
}

export type InvestmentProjectsObjectTransferReport = {
  readonly verified: number
  readonly copied: number
  readonly replacedOrphans: number
  readonly unchanged: number
  readonly objects: readonly InvestmentProjectsVerifiedObject[]
}

export type InvestmentProjectsAddressDecision = {
  readonly projectLegacyId: string
  readonly decision:
    | 'plural'
    | 'singular-fallback'
    | 'singular-equals-plural'
    | 'none'
    | 'conflict'
  readonly sourceAddressLegacyIds: readonly string[]
  readonly importedAddressLegacyIds: readonly string[]
}

export type InvestmentProjectsPlan = {
  readonly sourceVersion: InvestmentProjectsSourceVersion
  readonly sourceAdapter: InvestmentProjectsSourceAdapter
  readonly featureEnabled: boolean
  readonly records: readonly InvestmentProjectsPlanRecord[]
  readonly objects: readonly InvestmentProjectsPlannedObject[]
  readonly issues: readonly InvestmentProjectsIssue[]
  readonly counts: Readonly<
    Record<InvestmentProjectsMigrationValue['kind'], number>
  >
  readonly routes: readonly string[]
  readonly addressDecisions: readonly InvestmentProjectsAddressDecision[]
  readonly budget: {
    readonly count: number
    readonly minimum: string
    readonly maximum: string
    readonly sum: string
  }
  readonly sourceInventoryChecksum: string
}

export type InvestmentProjectsExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}
