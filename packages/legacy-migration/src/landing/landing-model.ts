import type { LandingContributionKey } from '@dosvit/contracts/landing'

import type { JsonValue, PreparedMigrationRecord } from '../migration-model'
import type { LandingImageMediaType } from './landing-source-schema'
import type { LandingSourceAdapter } from './landing-version'

export type LandingSettingsValue = {
  readonly kind: 'settings'
  readonly singleton: true
  readonly emblemSize: 'hidden' | 'small' | 'medium' | 'large'
  readonly titleSize: 'small' | 'medium' | 'large'
  readonly emblemAlignment: 'left' | 'center'
  readonly identitySurface: 'cover' | 'separate'
  readonly informersSurface: 'cover' | 'separate'
  readonly coverMode: 'single' | 'slider' | 'video'
  readonly coverObjectId: string | null
  readonly showCommunityHead: boolean
  readonly informerSize: 'small' | 'medium' | 'large'
  readonly informerCardsHaveBackground: boolean
  readonly welcomeEnabled: boolean
  readonly welcomeText: string | null
  readonly shortcutCorner: 'sharp' | 'medium' | 'rounded'
  readonly shortcutShape: 'square' | 'rectangular'
  readonly shortcutSize: 'small' | 'large'
  readonly youtubeVideoId: string | null
  readonly createdAt: string
  readonly updatedAt: string
}

export type LandingMigrationValue =
  | LandingSettingsValue
  | {
      readonly kind: 'stored-object'
      readonly municipalityId: string
      readonly ownerFeature: 'landing'
      readonly objectKey: string
      readonly originalName: string
      readonly mediaType: LandingImageMediaType
      readonly sizeBytes: number
      readonly sha256: string
      readonly state: 'ready'
      readonly createdAt: string
      readonly readyAt: string
    }
  | {
      readonly kind: 'gallery-item'
      readonly objectId: string
      readonly altText: string | null
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'informer'
      readonly value: string
      readonly title: string
      readonly description: string | null
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'shortcut'
      readonly featureKey: string
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'section'
      readonly contributionKey: LandingContributionKey
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'partner'
      readonly logoObjectId: string
      readonly label: string
      readonly url: string
      readonly isActive: boolean
      readonly sortOrder: number
      readonly origin: 'bundled' | 'custom'
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'useful-link'
      readonly title: string
      readonly url: string
      readonly isActive: boolean
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }

export type LandingPlanRecord = PreparedMigrationRecord<LandingMigrationValue>

export type LandingIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'decision-conflict'
    | 'duplicate-order'
    | 'duplicate-source-identity'
    | 'duplicate-target-key'
    | 'invalid-attachment-inventory'
    | 'invalid-default-feature'
    | 'invalid-object-evidence'
    | 'invalid-order'
    | 'invalid-relation'
    | 'invalid-settings'
    | 'invalid-target-value'
    | 'invalid-timestamp-order'
    | 'missing-object-evidence'
    | 'reviewed-omission'
    | 'reviewed-replacement'
    | 'sparse-order'
    | 'unused-decision'
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type LandingPlannedObject = {
  readonly source: {
    readonly kind: 'legacy-file' | 'bundled-partner'
    readonly legacyId: string
    readonly storageArea: string
    readonly objectKey: string
    readonly byteSize: number
    readonly sha256: string
    readonly mediaType: LandingImageMediaType
  }
  readonly target: {
    readonly municipalityId: string
    readonly objectId: string
    readonly objectKey: string
    readonly mediaType: LandingImageMediaType
  }
}

export type LandingObjectTransferReport = {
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

export type LandingPlan = {
  readonly sourceAdapter: LandingSourceAdapter
  readonly coreAssignment: {
    readonly assignmentId: number
    readonly applicationVersionId: number
    readonly applicationRegistrationId: string
    readonly status: 'active' | 'inactive'
  }
  readonly coreRouting: {
    readonly defaultFeatureKey: string
    readonly menuDisabled: boolean
  }
  readonly featureEnabled: boolean
  readonly enabledFeatureKeys: readonly string[]
  readonly records: readonly LandingPlanRecord[]
  readonly objects: readonly LandingPlannedObject[]
  readonly issues: readonly LandingIssue[]
  readonly counts: Readonly<Record<LandingMigrationValue['kind'], number>>
  readonly sourceCounts: Readonly<Record<string, number>>
  readonly statusCounts: {
    readonly partnerActive: number
    readonly partnerInactive: number
    readonly partnerNull: number
    readonly linkActive: number
    readonly linkInactive: number
    readonly linkNull: number
  }
  readonly placementCounts: {
    readonly shortcuts: number
    readonly sections: number
    readonly dormantShortcuts: number
    readonly dormantSections: number
  }
  readonly publicRoutes: readonly string[]
  readonly sourceInventoryChecksum: string
}

export type LandingExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}

export type LandingTargetSnapshot = {
  readonly records: readonly {
    readonly identity: LandingPlanRecord['identity']
    readonly mappingKey: string
    readonly targetId: string
    readonly value: JsonValue
  }[]
  readonly mappingCount: number
  readonly mappingChecksum: string
  readonly namespaceCounts: Readonly<
    Record<LandingMigrationValue['kind'], number>
  >
  readonly checkpoint: {
    readonly scopeId: string
    readonly manifestChecksum: string
    readonly status: 'completed'
  }
  readonly auditCount: number
}
