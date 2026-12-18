import type { ProzorroTenderOwner } from '@dosvit/contracts/prozorro-tenders'

import type { ProzorroTenderReference, ProzorroUpstreamTender } from './model'

export type ProzorroTenderReferencePage = {
  readonly items: readonly ProzorroTenderReference[]
  readonly nextCursor: string | null
}

export type ProzorroTendersUpstream = {
  discoverTenderReferences(input: {
    readonly edrpous: readonly string[]
    /** Existing rows are observed even if their upstream owner changed. */
    readonly trackedSourceIds: readonly string[]
    readonly cursor: string | null
  }): Promise<ProzorroTenderReferencePage>
  fetchTender(sourceId: string): Promise<ProzorroUpstreamTender | null>
}

export type ProzorroUpstreamFailureCode =
  | 'forbidden'
  | 'invalid-request'
  | 'invalid-response'
  | 'page-limit-exceeded'
  | 'rate-limited'
  | 'temporarily-unavailable'
  | 'timeout'
  | 'transport-failure'
  | 'unauthorized'

/** Redacted, retry-aware failure returned by the production HTTP adapter. */
export class ProzorroUpstreamError extends Error {
  readonly code: ProzorroUpstreamFailureCode
  readonly retryable: boolean
  readonly retryAfterMilliseconds: number | null

  constructor(input: {
    readonly code: ProzorroUpstreamFailureCode
    readonly retryable: boolean
    readonly retryAfterMilliseconds?: number | null
    readonly cause?: unknown
  }) {
    super(`Prozorro upstream failed: ${input.code}`, { cause: input.cause })
    this.name = 'ProzorroUpstreamError'
    this.code = input.code
    this.retryable = input.retryable
    this.retryAfterMilliseconds = input.retryAfterMilliseconds ?? null
  }
}

/** Cross-feature projection port; this feature never queries another schema. */
export type ProzorroTenderOwnerDirectory = {
  listActiveOwners(): Promise<readonly ProzorroTenderOwner[]>
}
