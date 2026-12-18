import type { JsonValue, PreparedMigrationRecord } from '../migration-model'
import type { PlatformLegacyRedirectPlan } from '../platform-legacy-redirects'
import type { CalendarSourceAdapter } from './calendar-version'

export type CalendarCoreAssignment = {
  readonly assignmentId: number
  readonly applicationVersionId: 1157
  readonly slug: 'calendar'
  readonly status: 'active' | 'inactive'
  readonly favorite: boolean
  readonly migrateFromAssignmentId: number | null
  readonly createdAt: string
  readonly updatedAt: string
}

export type CalendarIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'ambiguous-timestamp'
    | 'decision-conflict'
    | 'duplicate-source-identity'
    | 'duplicate-target-value'
    | 'invalid-address'
    | 'invalid-graph'
    | 'invalid-object-evidence'
    | 'invalid-reference'
    | 'invalid-rich-text'
    | 'invalid-target-value'
    | 'inline-image-normalized'
    | 'missing-object-evidence'
    | 'missing-reference-mapping'
    | 'target-model-gap'
    | 'unused-decision'
    | 'ui-cardinality-warning'
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type CalendarAddressValue = {
  readonly displayLabel: string
  readonly country: string | null
  readonly countryCode: string | null
  readonly region: string | null
  readonly district: string | null
  readonly locality: string | null
  readonly street: string | null
  readonly building: string | null
  readonly apartment: string | null
  readonly postcode: string | null
  readonly latitude: number | null
  readonly longitude: number | null
}

export type CalendarMigrationValue =
  | {
      readonly kind: 'calendar-type' | 'calendar-tag'
      readonly slug: string
      readonly label: string
      readonly color: string
      readonly isActive: boolean
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'calendar-stored-object'
      readonly sourceKind: 'file' | 'inline-asset'
      readonly originalName: string
      readonly mediaType: string
      readonly sizeBytes: number
      readonly sha256: string
      readonly objectKey: string
      readonly createdAt: string
      readonly readyAt: string
    }
  | {
      readonly kind: 'calendar-event'
      readonly state: 'draft' | 'published'
      readonly slug: string
      readonly typeId: string
      readonly sortOrder: number | null
      readonly title: string
      readonly startAt: string
      readonly endAt: string
      readonly communityStructureUnitId: string | null
      readonly enterpriseId: string | null
      readonly territorialUnitId: string | null
      readonly address: CalendarAddressValue | null
      readonly sourceAddressCityId: string | null
      readonly registrationUrl: string | null
      readonly body: JsonValue
      readonly bodyHtml: string
      readonly sourceDescriptionSha256: string
      readonly coverObjectId: string | null
      readonly newsTagId: string | null
      readonly documentTagId: string | null
      readonly createdAt: string
      readonly updatedAt: string
      readonly archivedAt: null
    }
  | {
      readonly kind: 'calendar-event-tag'
      readonly eventId: string
      readonly tagId: string
    }
  | {
      readonly kind: 'calendar-gallery-item'
      readonly eventId: string
      readonly objectId: string
      readonly caption: string | null
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'calendar-attachment'
      readonly eventId: string
      readonly objectId: string
      readonly title: string | null
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'calendar-inline-image'
      readonly eventId: string
      readonly objectId: string
    }
  | {
      readonly kind: 'calendar-mapping-evidence'
      readonly sourceEntityType: string
      readonly sourceLegacyId: string
      readonly disposition: string
    }

export type CalendarPlanRecord = PreparedMigrationRecord<CalendarMigrationValue>

export type CalendarPlannedObject = {
  readonly source: {
    readonly storageArea: 'calendar' | 'galleries' | 'attachments' | 'inline'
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

export type CalendarReferenceRequirement =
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
      readonly kind: 'territorial-unit'
      readonly legacyId: string
      readonly targetId: string
      readonly targetLabel: string
    }
  | {
      readonly kind: 'news-tag' | 'document-tag'
      readonly legacyId: string
      readonly targetId: string
    }

export type CalendarPlan = {
  readonly featureEnabled: boolean
  readonly sourceAdapter: CalendarSourceAdapter
  readonly coreAssignment: CalendarCoreAssignment
  readonly records: readonly CalendarPlanRecord[]
  readonly objects: readonly CalendarPlannedObject[]
  readonly references: readonly CalendarReferenceRequirement[]
  readonly issues: readonly CalendarIssue[]
  readonly counts: Readonly<Record<CalendarMigrationValue['kind'], number>>
  readonly sourceCounts: Readonly<Record<string, number>>
  readonly statusCounts: {
    readonly sourceActive: number
    readonly sourceInactive: number
    readonly targetPublished: number
    readonly targetDraft: number
    readonly targetArchived: 0
  }
  readonly mediaCounts: {
    readonly cover: number
    readonly gallery: number
    readonly attachment: number
    readonly inline: number
    readonly distinctObjects: number
  }
  readonly organizerCounts: {
    readonly communityStructure: number
    readonly enterprise: number
    readonly none: number
  }
  readonly publicRoutes: readonly string[]
  readonly legacyRedirects: readonly PlatformLegacyRedirectPlan[]
  readonly sourceInventoryChecksum: string
}

export type CalendarExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}

export type CalendarObjectTransferReport = {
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
