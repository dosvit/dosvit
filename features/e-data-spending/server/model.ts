import type {
  EDataSpendingAbout,
  EDataSpendingCheckpoint,
  EDataSpendingContractor,
  EDataSpendingContractRecord,
  EDataSpendingImportRun,
  EDataSpendingOwner,
  EDataSpendingSourceKind,
  EDataSpendingTransaction,
} from '@dosvit/contracts/e-data-spending'

export type EDataSpendingTransactionRecord = EDataSpendingTransaction & {
  readonly sourceId: string
  readonly sourceHash: string
  readonly adapterContractVersion: string
  readonly firstFetchedAt: string
  readonly lastSeenAt: string
  readonly lastImportRunId: string
  readonly isCurrent: boolean
}

export type EDataSpendingContractStoredRecord = EDataSpendingContractRecord & {
  readonly sourceId: string
  readonly sourceHash: string
  readonly adapterContractVersion: string
  readonly firstFetchedAt: string
  readonly lastSeenAt: string
  readonly lastImportRunId: string
  readonly isCurrent: boolean
}

export type EDataSpendingImportRunRecord = EDataSpendingImportRun & {
  readonly idempotencyKey: string
  readonly scopeFingerprint: string
}

export type EDataSpendingUpstreamTransaction = {
  readonly sourceId: string
  readonly documentNumber: string | null
  readonly documentDate: string | null
  readonly transactionDate: string
  readonly paymentType: string | null
  readonly sourceName: string | null
  /** Raw lossless JSON token or provider string, never a number. */
  readonly amount: string
  readonly amountMinorUnits: string | null
  readonly currency: string
  readonly payerEdrpou: string
  readonly payerName: string
  readonly recipientEdrpou: string
  readonly recipientName: string
  readonly paymentDetails: string
  readonly additionalDetails: string | null
  readonly externalUrl: string | null
}

export type EDataSpendingUpstreamContract = {
  readonly sourceId: string
  readonly disposerEdrpou: string
  readonly documentNumber: string
  readonly documentDate: string | null
  readonly signedDate: string | null
  readonly subject: string
  readonly reason: string | null
  /** Raw lossless JSON token or provider string, never a number. */
  readonly amount: string
  readonly currency: string
  readonly contractors: readonly EDataSpendingContractor[]
  readonly externalUrl: string | null
}

export type EDataSpendingUpstreamRecord =
  | {
      readonly sourceKind: 'transaction'
      readonly transaction: EDataSpendingUpstreamTransaction
    }
  | {
      readonly sourceKind: 'contract'
      readonly contract: EDataSpendingUpstreamContract
    }

export type EDataSpendingImportRejectionCode =
  | 'invalid-source-record'
  | 'amount-minor-units-mismatch'
  | 'unsupported-currency-scale'
  | 'owner-mismatch'

export type EDataSpendingImportRejection = {
  readonly id: string
  readonly importRunId: string
  readonly sourceKind: EDataSpendingSourceKind
  readonly sourceIdHash: string
  readonly reasonCode: EDataSpendingImportRejectionCode
  readonly occurredAt: string
}

export type EDataSpendingAboutMutation = {
  readonly actor: {
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly occurredAt: Date
}

export type EDataSpendingAboutAuditEvent = {
  readonly featureKey: 'e-data-spending'
  readonly action: 'e-data-spending.about.updated'
  readonly actor: EDataSpendingAboutMutation['actor'] & {
    readonly kind: 'authenticated'
  }
  readonly requestId: string
  readonly target: {
    readonly type: 'e-data-spending-settings'
    readonly id: 'singleton'
  }
  readonly details: {
    readonly previousRevision: number
    readonly revision: number
  }
  readonly occurredAt: Date
}

export type EDataSpendingRepositorySeed = {
  readonly municipalityId: string
  readonly about: EDataSpendingAbout
  readonly transactions: readonly EDataSpendingTransactionRecord[]
  readonly contracts: readonly EDataSpendingContractStoredRecord[]
  readonly importRuns: readonly EDataSpendingImportRunRecord[]
  readonly checkpoints: readonly EDataSpendingCheckpoint[]
  readonly rejections?: readonly EDataSpendingImportRejection[]
  readonly aboutAuditEvents?: readonly EDataSpendingAboutAuditEvent[]
}

export type EDataSpendingTestFixture = EDataSpendingRepositorySeed & {
  readonly featureEnabled: boolean
  readonly scenario: 'rich' | 'sparse' | 'disabled-retained'
  readonly ids: {
    readonly transaction: string
    readonly contract: string
    readonly retainedTransaction: string
    readonly sharedOwner: string
    readonly transactionRun: string
    readonly contractRun: string
  }
}

export type EDataSpendingImportPageRecord = {
  readonly record:
    | EDataSpendingTransactionRecord
    | EDataSpendingContractStoredRecord
  readonly owners: readonly EDataSpendingOwner[]
}
