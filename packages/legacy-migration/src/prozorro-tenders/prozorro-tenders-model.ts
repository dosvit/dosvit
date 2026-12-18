import type {
  ProzorroTenderOwner,
  ProzorroTenderStatusGroup,
} from '@dosvit/contracts/prozorro-tenders'

import type { PreparedMigrationRecord } from '../migration-model'
import type { SupportedProzorroTendersSourceVersion } from './prozorro-tenders-version'

export type ProzorroTendersMigrationValue =
  | {
      readonly kind: 'prozorro-tenders-settings'
      readonly legacySettingsId: string | null
      readonly relatedDocumentsTagId: string | null
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'prozorro-tenders-import-run'
      /** Stable snapshot-run UUID; it is also referenced by every tender. */
      readonly id: string
      readonly idempotencyKey: string
      readonly state: 'succeeded'
      readonly startedAt: string
      readonly finishedAt: string
      readonly discovered: number
      readonly fetched: number
      readonly created: number
      readonly updated: 0
      readonly unchanged: 0
      readonly rejected: 0
      readonly retired: 0
      readonly failureCode: null
    }
  | {
      readonly kind: 'prozorro-tender'
      readonly legacyTenderEntryId: string
      readonly sourceId: string
      readonly tenderId: string
      readonly title: string
      readonly description: string | null
      readonly procuringEntityEdrpou: string
      readonly owners: readonly ProzorroTenderOwner[]
      readonly status: string
      readonly statusGroup: ProzorroTenderStatusGroup
      readonly procurementMethod: string
      readonly procurementMethodType: string
      readonly numberOfBids: number | null
      readonly publishedAt: string | null
      readonly sourceModifiedAt: string
      readonly enquiryPeriod: {
        readonly startAt: string | null
        readonly endAt: string | null
      }
      readonly tenderPeriod: {
        readonly startAt: string | null
        readonly endAt: string | null
      }
      readonly value: {
        readonly amount: string
        readonly currency: string
        readonly valueAddedTaxIncluded: boolean | null
      } | null
      readonly externalUrl: string
      readonly sourcePayloadSha256: string
      readonly lastSeenImportRunId: string
      readonly lastSeenAt: string
      readonly isCurrent: true
    }

export type ProzorroTendersPlanRecord =
  PreparedMigrationRecord<ProzorroTendersMigrationValue>

export type ProzorroTendersIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'decision-conflict'
    | 'duplicate-source-identity'
    | 'invalid-money-group'
    | 'invalid-owner-kind'
    | 'invalid-target-value'
    | 'invalid-timestamp-order'
    | 'missing-decision'
    | 'multiple-settings-rows'
    | 'owner-retained-by-edrpou'
    | 'partial-owner-reference'
    | 'unused-decision'
  readonly entityType: 'Settings' | 'TenderEntry' | 'OwnerDecision'
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type ProzorroTendersReferenceRequirement =
  | {
      readonly kind: 'documents-tag'
      readonly targetId: string
    }
  | {
      readonly kind: 'community-structure' | 'enterprise'
      readonly targetId: string
      readonly expectedEdrpou: string
      readonly expectedTitle: string
      readonly expectedPublicPath: string | null
    }

export type ProzorroTendersCoreAssignmentEvidence = {
  readonly assignmentId: number
  readonly applicationVersionId: 1159 | 1209
  readonly applicationRegistrationId:
    | '533e180e-e552-45cd-8123-060d63aa6407'
    | '15c0db04-39ff-47ad-bc47-74b425a39fa6'
  readonly slug: 'prozorro-tenders'
  readonly status: 'active' | 'inactive'
  readonly favorite: boolean
  readonly migrateFromAssignmentId: number | null
  readonly createdAt: string
  readonly updatedAt: string
  readonly sourceVersion: SupportedProzorroTendersSourceVersion
  readonly sourceCommit: string
}

export type ProzorroTendersPlan = {
  readonly sourceVersion: SupportedProzorroTendersSourceVersion
  readonly sourceCommit: string
  readonly coreAssignment: ProzorroTendersCoreAssignmentEvidence
  readonly featureEnabled: boolean
  readonly records: readonly ProzorroTendersPlanRecord[]
  readonly references: readonly ProzorroTendersReferenceRequirement[]
  readonly issues: readonly ProzorroTendersIssue[]
  readonly counts: {
    readonly sourceSettings: number
    readonly selectedSettings: number
    readonly discardedSettings: number
    readonly sourceTenders: number
    readonly mappedTenders: number
    readonly sourceUpdaters: number
    readonly mappedOwners: number
    readonly edrpouOnlyOwners: number
    readonly ownerlessTenders: number
    readonly targetRecords: number
  }
  readonly statusCounts: Readonly<Record<string, number>>
  readonly edrpouCounts: Readonly<Record<string, number>>
  readonly exactValueSums: Readonly<Record<string, string>>
  readonly publicRoutes: readonly string[]
  readonly sourceInventoryChecksum: string
}

export type ProzorroTendersExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}
