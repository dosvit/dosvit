import type {
  EconomicProfileAssetRole,
  EconomicProfileSectionKey,
} from '@dosvit/contracts/economic-profile'

import type {
  JsonValue,
  LegacyRecordIdentity,
  PreparedMigrationRecord,
} from '../migration-model'

export type EconomicProfileMigrationValue =
  | {
      readonly kind: 'section'
      readonly key: EconomicProfileSectionKey
      readonly payloadVersion: 1
      readonly payload: JsonValue
      readonly isVisible: boolean
      readonly revision: 1
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'stored-object'
      readonly municipalityId: string
      readonly ownerFeature: 'economic-profile'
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
      readonly kind: 'asset'
      readonly sectionKey: EconomicProfileSectionKey
      readonly itemKey: string
      readonly role: EconomicProfileAssetRole
      readonly position: number
      readonly storedObjectId: string
      readonly alt: string | null
      readonly caption: string | null
      readonly createdAt: string
      readonly updatedAt: string
    }

export type EconomicProfilePlanRecord =
  PreparedMigrationRecord<EconomicProfileMigrationValue>

export type EconomicProfileIssue = {
  readonly severity: 'warning' | 'blocker'
  readonly code:
    | 'source-exception'
    | 'invalid-rich-text'
    | 'invalid-target-value'
    | 'territorial-unit-unmapped'
    | 'asset-binding-missing'
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type EconomicProfilePlannedObject = {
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

export type EconomicProfileVerifiedObject = {
  readonly objectId: string
  readonly byteSize: number
  readonly sha256: string
}

export type EconomicProfileObjectTransferReport = {
  readonly verified: number
  readonly copied: number
  readonly replacedOrphans: number
  readonly unchanged: number
  readonly objects: readonly EconomicProfileVerifiedObject[]
}

export type EconomicProfilePlan = {
  readonly sourceAdapter: 'prisma1-beta5'
  readonly featureEnabled: boolean
  readonly records: readonly EconomicProfilePlanRecord[]
  readonly objects: readonly EconomicProfilePlannedObject[]
  readonly issues: readonly EconomicProfileIssue[]
  readonly counts: {
    readonly sections: 12
    readonly storedObjects: number
    readonly assets: number
    readonly exceptions: number
  }
  readonly sourceManifests: {
    readonly content: string
    readonly assets: string
    readonly references: string
    readonly exceptions: string
  }
}

export type EconomicProfileExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}

export type EconomicProfileTargetIdFor = (
  identity: LegacyRecordIdentity,
) => string
