import type { JsonValue, PreparedMigrationRecord } from '../migration-model'
import type {
  EnterprisesRegistrySourceAdapter,
  EnterprisesRegistrySourceVersion,
} from './enterprises-registry-version'

export type EnterprisesRegistryMigrationValue =
  | {
      readonly kind: 'sector'
      readonly title: string
      readonly color: string | null
      readonly isActive: boolean
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'ownership-type'
      readonly title: string
      readonly isActive: boolean
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'stored-object'
      readonly municipalityId: string
      readonly ownerFeature: 'enterprises-registry'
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
      readonly kind: 'enterprise'
      readonly slug: string
      readonly status: 'active' | 'inactive'
      readonly sectorId: string
      readonly ownershipTypeId: string
      readonly propertyType:
        | 'communal'
        | 'municipal'
        | 'private'
        | 'cooperative'
      readonly edrpou: string | null
      readonly employeeCount: number | null
      readonly title: string
      readonly managerName: string | null
      readonly description: string | null
      readonly phones: readonly string[]
      readonly emails: readonly string[]
      readonly website: string | null
      readonly territorialUnitId: string
      readonly addressLocality: string
      readonly addressStreet: string
      readonly addressBuilding: string
      readonly addressPostcode: string | null
      readonly latitude: number
      readonly longitude: number
      readonly createdAt: string
      readonly updatedAt: string
      readonly publishedAt: string | null
      readonly archivedAt: null
    }
  | {
      readonly kind: 'schedule-entry'
      readonly enterpriseId: string
      readonly label: string
      readonly workingHours: string
      readonly breakHours: string | null
      readonly sortOrder: number
    }
  | {
      readonly kind: 'offering'
      readonly enterpriseId: string
      readonly offeringKind: 'product' | 'service'
      readonly status: 'active' | 'inactive'
      readonly title: string
      readonly description: string | null
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'asset-link'
      readonly enterpriseId: string
      readonly objectId: string
      readonly role: 'main-image' | 'gallery' | 'attachment'
      readonly caption: string | null
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'document-link'
      readonly enterpriseId: string
      readonly documentId: string
      readonly sortOrder: number
      readonly createdAt: string
    }

export type EnterprisesRegistryPlanRecord =
  PreparedMigrationRecord<EnterprisesRegistryMigrationValue>

export type EnterprisesRegistryIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'duplicate-source-identity'
    | 'duplicate-target-title'
    | 'duplicate-target-slug'
    | 'invalid-object-evidence'
    | 'invalid-relation'
    | 'invalid-schedule'
    | 'invalid-target-value'
    | 'invalid-timestamp-order'
    | 'invalid-ukrainian-translation'
    | 'missing-object-evidence'
    | 'orphan-source-row'
    | 'unresolved-document-reference'
    | 'unresolved-territorial-unit'
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type EnterprisesRegistryReferenceRequirement =
  | {
      readonly kind: 'territorial-unit'
      readonly legacyId: string
      readonly targetId: string
    }
  | {
      readonly kind: 'document'
      readonly legacyId: string
      readonly targetId: string
    }

export type EnterprisesRegistryPlannedObject = {
  readonly source: {
    readonly legacyFileId: string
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

export type EnterprisesRegistryObjectTransferReport = {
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

export type EnterprisesRegistryPlan = {
  readonly sourceVersion: EnterprisesRegistrySourceVersion
  readonly sourceCommit: string
  readonly sourceAdapter: EnterprisesRegistrySourceAdapter
  readonly coreAssignment: {
    readonly assignmentId: number
    readonly applicationVersionId: 1197
    readonly status: 'active' | 'inactive'
  }
  readonly featureEnabled: boolean
  readonly records: readonly EnterprisesRegistryPlanRecord[]
  readonly objects: readonly EnterprisesRegistryPlannedObject[]
  readonly references: readonly EnterprisesRegistryReferenceRequirement[]
  readonly issues: readonly EnterprisesRegistryIssue[]
  readonly counts: Readonly<
    Record<EnterprisesRegistryMigrationValue['kind'], number>
  >
  readonly sourceCounts: Readonly<Record<string, number>>
  readonly publicRoutes: readonly string[]
  readonly sourceInventoryChecksum: string
}

export type EnterprisesRegistryExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}

export type EnterprisesRegistryTargetSnapshot = {
  readonly records: readonly {
    readonly identity: {
      readonly entityType: string
      readonly legacyId: string
    }
    readonly mappingKey: string
    readonly targetId: string
    readonly value: JsonValue
  }[]
  readonly mappingCount: number
  readonly mappingChecksum: string
  readonly checkpoint: {
    readonly scopeId: string
    readonly manifestChecksum: string
    readonly status: 'completed'
  }
  readonly auditCount: number
}
