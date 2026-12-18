import type {
  JsonValue,
  MigrationRecord,
  PreparedMigrationRecord,
} from '../migration-model'
import type { PlatformLegacyRedirectPlan } from '../platform-legacy-redirects'
import type {
  PetitionsSourceAdapter,
  PetitionsSourceVersion,
} from './petitions-version'

export type PetitionsImportedActor = {
  readonly actorId: string
  readonly displayName: string
  readonly email: string | null
  readonly phone: string | null
}

export type PetitionsImportedLifecycle =
  | 'pending-moderation'
  | 'collecting'
  | 'insufficient-support'
  | 'awaiting-response'
  | 'answered'
  | 'rejected'

export type PetitionsMigrationValue =
  | {
      readonly kind: 'settings'
      readonly requiredSignatureCount: number
      readonly signatureDurationDays: number
      readonly profileRequirements: JsonValue
      readonly consent: {
        readonly content: JsonValue
        readonly contentHtml: string
        readonly version: string
        readonly effectiveAt: string
      }
      readonly relatedNewsIds: readonly string[]
      readonly relatedDocumentIds: readonly string[]
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'state'
      readonly numberSequence: number
    }
  | {
      readonly kind: 'help'
      readonly content: JsonValue
      readonly contentHtml: string
      readonly version: string
      readonly effectiveAt: string
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'category'
      readonly code: string
      readonly label: string
      readonly color: string
      readonly isActive: boolean
      readonly position: number
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'reception-point'
      readonly name: string
      readonly address: JsonValue
      readonly isActive: boolean
      readonly position: number
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'reception-schedule'
      readonly receptionPointId: string
      readonly displayDays: string
      readonly displayTime: string
      readonly normalizedDay: string | null
      readonly startsAt: string | null
      readonly endsAt: string | null
      readonly position: number
    }
  | {
      readonly kind: 'reception-contact'
      readonly receptionPointId: string
      readonly contactKind: 'phone' | 'email'
      readonly value: string
      readonly position: number
    }
  | {
      readonly kind: 'stored-object'
      readonly municipalityId: string
      readonly ownerFeature: 'petitions'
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
      readonly kind: 'petition'
      readonly number: number
      readonly source: 'citizen' | 'admin'
      readonly lifecycle: PetitionsImportedLifecycle
      readonly categoryId: string
      readonly title: string
      readonly author: PetitionsImportedActor
      readonly submittedBy: PetitionsImportedActor
      readonly body: JsonValue
      readonly bodyHtml: string
      readonly bodyText: string
      readonly response: JsonValue | null
      readonly responseHtml: string | null
      readonly responseText: string | null
      readonly responsible: {
        readonly kind: 'community-structure-unit' | 'enterprise'
        readonly referenceId: string
        readonly title: string
        readonly publicPath: string | null
        readonly isHistorical: boolean
      } | null
      readonly requiredSignatureCount: number
      readonly signatureDurationDays: number
      readonly publishedAt: string | null
      readonly signatureDeadlineAt: string | null
      readonly answeredAt: string | null
      readonly legacyNumber: number | null
      readonly legacyNumberBackup: number | null
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'file'
      readonly petitionId: string
      readonly objectId: string
      readonly role: 'cover' | 'gallery' | 'document' | 'response'
      readonly title: string | null
      readonly position: number
      readonly originalName: string
      readonly mediaType: string
      readonly byteSize: number
    }
  | {
      readonly kind: 'vote'
      readonly petitionId: string
      readonly actor: PetitionsImportedActor
      readonly signedAt: string
      readonly consentVersion: null
      readonly imported: true
    }
  | {
      readonly kind: 'lifecycle-event'
      readonly petitionId: string
      readonly position: number
      readonly fromLifecycle: PetitionsImportedLifecycle | null
      readonly toLifecycle: PetitionsImportedLifecycle
      readonly actor: PetitionsImportedActor
      readonly reason: string | null
      readonly imported: true
      readonly createdAt: string
    }

export type PetitionsPlanRecord =
  PreparedMigrationRecord<PetitionsMigrationValue>

export type PetitionsIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'abandoned-migration-residue'
    | 'cached-vote-count-mismatch'
    | 'duplicate-help'
    | 'duplicate-number'
    | 'duplicate-settings'
    | 'duplicate-source-identity'
    | 'duplicate-vote'
    | 'expired-collecting'
    | 'history-actor-unavailable'
    | 'history-state-mismatch'
    | 'invalid-date-order'
    | 'invalid-file-relation'
    | 'invalid-rich-text'
    | 'invalid-target-value'
    | 'invalid-ukrainian-translation'
    | 'missing-object-evidence'
    | 'number-backup-disagreement'
    | 'orphan-source-row'
    | 'relation-user-temp-conflict'
    | 'schedule-display-composed'
    | 'unresolved-actor'
    | 'unresolved-cross-feature-reference'
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  /** Safe diagnostic text; it must never contain source PII or content. */
  readonly message: string
}

export type PetitionsPlannedObject = {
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

export type PetitionsVerifiedObject = {
  readonly objectId: string
  readonly byteSize: number
  readonly sha256: string
}

export type PetitionsObjectTransferReport = {
  readonly verified: number
  readonly copied: number
  readonly replacedOrphans: number
  readonly unchanged: number
  readonly objects: readonly PetitionsVerifiedObject[]
}

export type PetitionsPlan = {
  readonly sourceVersion: PetitionsSourceVersion
  readonly sourceAdapter: PetitionsSourceAdapter
  readonly featureEnabled: boolean
  readonly records: readonly PetitionsPlanRecord[]
  readonly objects: readonly PetitionsPlannedObject[]
  readonly issues: readonly PetitionsIssue[]
  readonly counts: Readonly<Record<PetitionsMigrationValue['kind'], number>>
  readonly sourceInventoryChecksum: string
  readonly routes: readonly string[]
  readonly legacyRedirects: readonly PlatformLegacyRedirectPlan[]
}

export type PetitionsExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}

export type PetitionsTargetSnapshot = {
  readonly records: readonly MigrationRecord<PetitionsMigrationValue>[]
}
