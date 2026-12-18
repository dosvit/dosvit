import type { EDataSpendingOwner } from '@dosvit/contracts/e-data-spending'

import type {
  EDataSpendingUpstreamContract,
  EDataSpendingUpstreamTransaction,
} from './model'

export type EDataSpendingAdapterEvidence =
  | { readonly kind: 'fictional'; readonly fixture: string }
  | {
      readonly kind: 'verified'
      readonly verifiedAt: string
      readonly contractReference: string
    }

export type EDataSpendingUpstreamCapabilities = {
  readonly adapterContractVersion: string
  readonly evidence: EDataSpendingAdapterEvidence
  readonly currencyScales: Readonly<Record<string, number>>
  readonly transactions: {
    readonly pagination: 'continuation-token' | 'none'
    readonly maximumWindowDays: number | null
    readonly dateBoundary: 'closed' | 'half-open'
  }
  readonly contracts: {
    readonly pagination: 'continuation-token' | 'none'
  }
}

export type EDataSpendingUpstreamPage<Item> = {
  readonly items: readonly Item[]
  readonly nextToken: string | null
  /** False means the provider response was truncated or otherwise incomplete. */
  readonly complete: boolean
}

export type EDataSpendingUpstream = {
  readonly capabilities: EDataSpendingUpstreamCapabilities
  fetchTransactions(input: {
    readonly payerEdrpou: string
    readonly dateFrom: string
    readonly dateTo: string
    readonly continuationToken: string | null
  }): Promise<EDataSpendingUpstreamPage<EDataSpendingUpstreamTransaction>>
  fetchContracts(input: {
    readonly disposerEdrpou: string
    readonly continuationToken: string | null
  }): Promise<EDataSpendingUpstreamPage<EDataSpendingUpstreamContract>>
}

export type EDataSpendingOwnerDirectoryResult =
  | {
      readonly state: 'available'
      readonly owners: readonly EDataSpendingOwner[]
    }
  | { readonly state: 'unavailable' }

/** Cross-feature projection port; it never reads another feature's tables. */
export type EDataSpendingOwnerDirectory = {
  loadActiveOwners(): Promise<EDataSpendingOwnerDirectoryResult>
}

export type EDataSpendingUpstreamFailureCode =
  | 'forbidden'
  | 'invalid-request'
  | 'invalid-response'
  | 'rate-limited'
  | 'temporarily-unavailable'
  | 'timeout'
  | 'transport-failure'
  | 'unauthorized'

export class EDataSpendingUpstreamError extends Error {
  readonly code: EDataSpendingUpstreamFailureCode
  readonly retryable: boolean
  readonly retryAfterMilliseconds: number | null

  constructor(input: {
    readonly code: EDataSpendingUpstreamFailureCode
    readonly retryable: boolean
    readonly retryAfterMilliseconds?: number | null
    readonly cause?: unknown
  }) {
    super(`E-data Spending upstream failed: ${input.code}`, {
      cause: input.cause,
    })
    this.name = 'EDataSpendingUpstreamError'
    this.code = input.code
    this.retryable = input.retryable
    this.retryAfterMilliseconds = input.retryAfterMilliseconds ?? null
  }
}
