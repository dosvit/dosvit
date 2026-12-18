import type {
  CommunityStructureActivity,
  CommunityStructureAddressData,
  CommunityStructureScheduleEntry,
} from '@dosvit/contracts/community-structure'

import type {
  JsonValue,
  MigrationCheckpoint,
  MigrationRecord,
  PreparedMigrationRecord,
} from '../migration-model'
import type { CommunityStructureSourceAdapter } from './community-structure-version'

type UnitCommon = {
  readonly kind: 'community-structure-unit'
  readonly legacyUnitId: string
  readonly unitKind: 'person' | 'department'
  readonly slug: string
  readonly status: 'active' | 'inactive'
  readonly displayInStructure: boolean
  readonly sortOrder: number
  readonly photoObjectId: string | null
  readonly phones: readonly string[]
  readonly emails: readonly string[]
  readonly websites: readonly string[]
  readonly address: string | null
  readonly addressData: CommunityStructureAddressData | null
  readonly schedule: readonly CommunityStructureScheduleEntry[]
  readonly createdAt: string
  readonly updatedAt: string
}

export type CommunityStructureMigrationValue =
  | {
      readonly kind: 'community-structure-stored-object'
      readonly sourceKind: 'file'
      readonly originalName: string
      readonly mediaType: string
      readonly sizeBytes: number
      readonly sha256: string
      readonly objectKey: string
      readonly createdAt: string
      readonly readyAt: string
    }
  | (UnitCommon & {
      readonly unitKind: 'person'
      readonly familyName: string
      readonly givenName: string
      readonly patronymic: string | null
      readonly position: string
      readonly officeStatus: 'current' | 'former'
      readonly departedOn: string | null
      readonly displayAfterDeparture: boolean
      readonly education: string | null
      readonly birthDate: string | null
      readonly showBirthDate: boolean
      readonly activities: readonly CommunityStructureActivity[]
      readonly authorities: readonly string[]
    })
  | (UnitCommon & {
      readonly unitKind: 'department'
      readonly title: string
      readonly description: string | null
      readonly staffLabel: string | null
      readonly edrpou: string | null
    })
  | {
      readonly kind: 'community-structure-hierarchy'
      readonly legacyUnitId: string
      readonly unitId: string
      readonly parentId: string | null
      readonly managerId: string | null
    }
  | {
      readonly kind: 'community-structure-elected-term'
      readonly legacyPersonId: string
      readonly personId: string
      readonly role: 'community-head' | 'deputy'
      readonly title: string
      readonly officeStatus: 'current' | 'former'
      readonly startsOn: string | null
      readonly endsOn: string | null
      readonly displayAfterEnd: boolean
      readonly convocation: string | null
      readonly districtNumber: number | null
      readonly districtAddresses: readonly string[]
      readonly partyName: string | null
      readonly commissionName: string | null
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind:
        | 'community-structure-unit-file'
        | 'community-structure-unit-report'
      readonly unitId: string
      readonly objectId: string
      readonly title: string | null
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'community-structure-unit-document'
      readonly unitId: string
      readonly documentId: string
      readonly sortOrder: number
    }

export type CommunityStructurePlanRecord =
  PreparedMigrationRecord<CommunityStructureMigrationValue>

export type CommunityStructureIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'conflicting-source-relation'
    | 'duplicate-source-identity'
    | 'duplicate-target-slug'
    | 'hierarchy-cycle'
    | 'inactive-hierarchy-conflict'
    | 'invalid-address'
    | 'invalid-contact'
    | 'invalid-elected-term'
    | 'invalid-relation'
    | 'invalid-schedule'
    | 'invalid-target-value'
    | 'invalid-timestamp-order'
    | 'invalid-object-evidence'
    | 'legacy-city-id-not-retained'
    | 'missing-decision'
    | 'missing-object-evidence'
    | 'missing-reference-mapping'
    | 'missing-ukrainian-translation'
    | 'orphan-source-row'
    | 'relation-order-fallback'
    | 'unselected-locale'
    | 'unused-decision'
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type CommunityStructureReferenceRequirement =
  | {
      readonly kind: 'documents-convocation'
      readonly sourceEntityId: string
      readonly owningLegacyId: string
      readonly targetConvocationId: string
      readonly targetTitle: string
    }
  | {
      readonly kind: 'document'
      readonly sourceEntityId: string
      readonly owningLegacyId: string
      readonly targetDocumentId: string
    }

export type CommunityStructurePlannedObject = {
  readonly source: {
    readonly storageArea: 'cc-structure'
    readonly objectKey: string
    readonly sourcePath: string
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
  readonly roles: readonly ('file' | 'photo' | 'report' | 'report-item')[]
}

export type CommunityStructureCoreAssignmentEvidence = {
  readonly assignmentId: number
  readonly applicationVersionId: 1153 | 1165 | 1202 | 1214 | 1215
  readonly applicationRegistrationId:
    | '9eeef9a6-6e8e-4d9a-9b8f-f5ceb1086f42'
    | 'd029b23e-63b4-4c86-9cda-79a715c0a3aa'
    | '63e36e17-a7a0-4a7a-8cb6-b29174abf8ac'
    | '69cfc13e-d66b-4d82-997a-6f7f326e9665'
    | '1eea7d7d-1e64-4a03-bee5-41f7663f6af2'
  readonly slug: 'cc-structure'
  readonly status: 'active' | 'inactive'
  readonly favorite: boolean
  readonly createdAt: string
  readonly updatedAt: string
  readonly sourceVersion: CommunityStructureSourceAdapter['version']
  readonly sourceCommit: string
}

export type CommunityStructurePlan = {
  readonly sourceAdapter: CommunityStructureSourceAdapter
  readonly coreAssignment: CommunityStructureCoreAssignmentEvidence
  readonly featureEnabled: boolean
  readonly records: readonly CommunityStructurePlanRecord[]
  readonly objects: readonly CommunityStructurePlannedObject[]
  readonly references: readonly CommunityStructureReferenceRequirement[]
  readonly issues: readonly CommunityStructureIssue[]
  readonly counts: Readonly<
    Record<CommunityStructureMigrationValue['kind'], number>
  >
  readonly sourceCounts: Readonly<Record<string, number>>
  readonly kindCounts: { readonly person: number; readonly department: number }
  readonly statusCounts: { readonly active: number; readonly inactive: number }
  readonly officeCounts: { readonly current: number; readonly former: number }
  readonly electedRoleCounts: {
    readonly communityHead: number
    readonly deputy: number
  }
  readonly hierarchy: {
    readonly roots: number
    readonly parentEdges: number
    readonly managerEdges: number
    readonly maximumDepth: number
  }
  readonly mediaCounts: {
    readonly photos: number
    readonly files: number
    readonly reports: number
    readonly documents: number
    readonly distinctObjects: number
  }
  readonly publicRoutes: readonly string[]
  readonly sourceInventoryChecksum: string
}

export type CommunityStructureCompletionAudit = {
  readonly municipalityId: string
  readonly featureKey: 'community-structure'
  readonly action: 'community-structure.legacy-import.completed'
  readonly targetId: string
  readonly details: {
    readonly scopeId: string
    readonly manifestChecksum: string
    readonly extractedRecordCount: number
    readonly loadedRecordCount: number
    readonly sourceChecksum: string
    readonly targetChecksum: string
    readonly featureEnabled: boolean
    readonly sourceVersion: CommunityStructureSourceAdapter['version']
    readonly coreAssignmentId: number
    readonly sourceInventoryChecksum: string
    readonly objectInventoryChecksum: string
  }
}

export type CommunityStructureTargetSnapshot = {
  readonly checkpoint: MigrationCheckpoint
  readonly records: readonly MigrationRecord<CommunityStructureMigrationValue>[]
  readonly identityMappingCount: number
  readonly featureEnabled: boolean
  readonly publicRoutes: readonly string[]
  readonly completionAudit: CommunityStructureCompletionAudit
}

export type CommunityStructureExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}

export type CommunityStructureObjectTransferReport = {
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

export const communityStructureValueAsJson = (
  value: CommunityStructureMigrationValue,
): JsonValue => value as JsonValue
