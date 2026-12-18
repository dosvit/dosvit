import type {
  EDataSpendingAbout,
  EDataSpendingAdminOverview,
  EDataSpendingCheckpoint,
  EDataSpendingContractFacets,
  EDataSpendingContractList,
  EDataSpendingContractListInput,
  EDataSpendingImportRun,
  EDataSpendingSourceKind,
  EDataSpendingTransactionFacets,
  EDataSpendingTransactionList,
  EDataSpendingTransactionListInput,
} from '@dosvit/contracts/e-data-spending'

import type {
  EDataSpendingAboutAuditEvent,
  EDataSpendingAboutMutation,
  EDataSpendingContractStoredRecord,
  EDataSpendingImportRejection,
  EDataSpendingImportRunRecord,
  EDataSpendingRepositorySeed,
  EDataSpendingTransactionRecord,
} from './model'

export type EDataSpendingReadPolicy = {
  readonly now: Date
  /** Null until the product freshness threshold is reviewed. */
  readonly staleAfterMilliseconds: number | null
}

export type EDataSpendingAboutUpdateResult =
  | { readonly kind: 'saved'; readonly about: EDataSpendingAbout }
  | { readonly kind: 'revision-conflict' }

export type EDataSpendingImportBeginResult =
  | { readonly kind: 'started'; readonly run: EDataSpendingImportRun }
  | { readonly kind: 'existing'; readonly run: EDataSpendingImportRun }
  | { readonly kind: 'already-running'; readonly run: EDataSpendingImportRun }

export type EDataSpendingImportRunRequest = {
  readonly id: string
  readonly idempotencyKey: string
  readonly sourceKind: EDataSpendingSourceKind
  readonly trigger: EDataSpendingImportRun['trigger']
  readonly scopeFingerprint: string
  readonly adapterContractVersion: string
  readonly startedAt: Date
}

export type EDataSpendingImportPageCommit = {
  readonly runId: string
  readonly sourceKind: EDataSpendingSourceKind
  readonly ownerEdrpou: string
  readonly adapterContractVersion: string
  readonly scopeFingerprint: string
  readonly continuationToken: string | null
  readonly records: readonly (
    | EDataSpendingTransactionRecord
    | EDataSpendingContractStoredRecord
  )[]
  readonly rejections: readonly EDataSpendingImportRejection[]
  readonly fetched: number
  readonly seenAt: Date
}

/** Protocol-neutral persistence boundary for one selected municipality DB. */
export type EDataSpendingRepository = {
  readonly municipalityId: string
  listTransactions(
    input: EDataSpendingTransactionListInput,
    policy: EDataSpendingReadPolicy,
  ): Promise<EDataSpendingTransactionList>
  transactionFacets(): Promise<EDataSpendingTransactionFacets>
  listContracts(
    input: EDataSpendingContractListInput,
    policy: EDataSpendingReadPolicy,
  ): Promise<EDataSpendingContractList>
  contractFacets(): Promise<EDataSpendingContractFacets>
  getAbout(): Promise<EDataSpendingAbout>
  adminOverview(
    policy: EDataSpendingReadPolicy,
  ): Promise<EDataSpendingAdminOverview>
  updateAbout(
    expectedRevision: number,
    document: EDataSpendingAbout['document'],
    html: string,
    mutation: EDataSpendingAboutMutation,
  ): Promise<EDataSpendingAboutUpdateResult>
  findImportByIdempotencyKey(
    idempotencyKey: string,
  ): Promise<EDataSpendingImportRun | null>
  beginImport(
    request: EDataSpendingImportRunRequest,
  ): Promise<EDataSpendingImportBeginResult>
  getCheckpoint(
    sourceKind: EDataSpendingSourceKind,
    ownerEdrpou: string,
    adapterContractVersion: string,
  ): Promise<EDataSpendingCheckpoint | null>
  commitImportPage(page: EDataSpendingImportPageCommit): Promise<void>
  completeImport(
    runId: string,
    finishedAt: Date,
  ): Promise<EDataSpendingImportRun>
  failImport(
    runId: string,
    failureCode: string,
    finishedAt: Date,
  ): Promise<EDataSpendingImportRun>
}

export type InMemoryEDataSpendingRepository = EDataSpendingRepository & {
  readonly snapshot: () => EDataSpendingRepositorySeed
  readonly listAboutAuditEvents: () => readonly EDataSpendingAboutAuditEvent[]
}

export type EDataSpendingAboutAuditWriter = {
  readonly append: (event: EDataSpendingAboutAuditEvent) => Promise<unknown>
}

export type {
  EDataSpendingCheckpoint,
  EDataSpendingImportRunRecord,
  EDataSpendingRepositorySeed,
}
