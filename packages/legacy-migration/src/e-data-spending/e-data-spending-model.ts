import type { JsonValue, PreparedMigrationRecord } from '../migration-model'
import type { SupportedEDataSpendingSourceVersion } from './e-data-spending-version'

export type EDataSpendingLegacyOwner = {
  readonly kind: 'community-structure' | 'enterprise'
  readonly id: string
  readonly edrpou: string
  readonly title: string
  readonly publicPath: string | null
}

export type EDataSpendingLegacyContractor = {
  readonly displayName: string
  readonly publishedIdentifier: string | null
  readonly sourceType:
    | 'legacy-published'
    | 'legacy-hidden-md5'
    | 'legacy-unidentified'
}

export type EDataSpendingLegacyMigrationValue =
  | {
      readonly kind: 'settings'
      readonly aboutDocument: JsonValue
      readonly aboutHtml: string
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'import-run'
      readonly sourceKind: 'transaction' | 'contract'
      readonly idempotencyKey: string
      readonly scopeFingerprint: string
      readonly startedAt: string
      readonly finishedAt: string
      readonly fetched: number
      readonly accepted: number
      readonly adapterContractVersion: string
    }
  | {
      readonly kind: 'transaction'
      readonly sourceId: string
      readonly documentNumber: string | null
      readonly documentDate: string | null
      readonly transactionDate: string
      readonly paymentType: string | null
      readonly sourceName: string | null
      readonly amount: string
      readonly currency: string
      readonly payerEdrpou: string
      readonly payerName: string
      readonly recipientEdrpou: string
      readonly recipientName: string
      readonly paymentDetails: string
      readonly additionalDetails: string | null
      readonly owners: readonly EDataSpendingLegacyOwner[]
      readonly externalUrl: string | null
      readonly sourceHash: string
      readonly adapterContractVersion: string
      readonly firstFetchedAt: string
      readonly lastSeenAt: string
      readonly lastImportRunId: string
      readonly isCurrent: boolean
    }
  | {
      readonly kind: 'contract'
      readonly sourceId: string
      readonly disposerEdrpou: string
      readonly documentNumber: string
      readonly documentDate: string | null
      readonly signedDate: string | null
      readonly subject: string
      readonly reason: string | null
      readonly amount: string
      readonly currency: string
      readonly contractors: readonly EDataSpendingLegacyContractor[]
      readonly owners: readonly EDataSpendingLegacyOwner[]
      readonly externalUrl: string | null
      readonly sourceHash: string
      readonly adapterContractVersion: string
      readonly firstFetchedAt: string
      readonly lastSeenAt: string
      readonly lastImportRunId: string
      readonly isCurrent: boolean
    }

export type EDataSpendingLegacyPlanRecord =
  PreparedMigrationRecord<EDataSpendingLegacyMigrationValue>

export type EDataSpendingLegacyIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'abandoned-migration-residue'
    | 'duplicate-source-identity'
    | 'duplicate-relation'
    | 'invalid-relation'
    | 'orphan-source-row'
    | 'invalid-about-cardinality'
    | 'invalid-ukrainian-translation'
    | 'unselected-locale'
    | 'invalid-rich-text'
    | 'normalized-rich-text'
    | 'invalid-owner-reference'
    | 'unused-owner-mapping'
    | 'invalid-contractor-disposition'
    | 'invalid-target-value'
    | 'invalid-money'
    | 'minor-units-mismatch'
    | 'normalized-value'
    | 'lossy-date'
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type EDataSpendingExactSum = {
  readonly sourceKind: 'transaction' | 'contract'
  readonly currency: string
  readonly amount: string
}

export type EDataSpendingLegacyPlan = {
  readonly sourceVersion: SupportedEDataSpendingSourceVersion
  readonly featureEnabled: boolean
  readonly records: readonly EDataSpendingLegacyPlanRecord[]
  readonly issues: readonly EDataSpendingLegacyIssue[]
  readonly counts: {
    readonly abouts: number
    readonly aboutTranslations: number
    readonly transactions: number
    readonly contracts: number
    readonly contractors: number
    readonly transactionOwners: number
    readonly contractOwners: number
    readonly targetRecords: number
  }
  readonly exactSums: readonly EDataSpendingExactSum[]
  readonly sourceInventoryChecksum: string
}

export type EDataSpendingLegacyExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}
