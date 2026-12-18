import type {
  EDataSpendingUpstreamContract,
  EDataSpendingUpstreamTransaction,
} from './model'
import type {
  EDataSpendingUpstream,
  EDataSpendingUpstreamCapabilities,
  EDataSpendingUpstreamPage,
} from './upstream'

type FakeFailure = {
  readonly error: Error
  readonly remaining: number
}

export type FakeEDataSpendingUpstreamSeed = {
  readonly fixtureName: string
  readonly currencyScales?: Readonly<Record<string, number>>
  readonly transactionPages?: Readonly<
    Record<string, EDataSpendingUpstreamPage<EDataSpendingUpstreamTransaction>>
  >
  readonly contractPages?: Readonly<
    Record<string, EDataSpendingUpstreamPage<EDataSpendingUpstreamContract>>
  >
  readonly failures?: Readonly<Record<string, FakeFailure>>
}

export type FakeEDataSpendingUpstream = EDataSpendingUpstream & {
  readonly calls: readonly string[]
}

const pageKey = (edrpou: string, token: string | null): string =>
  `${edrpou}:${token ?? 'start'}`

/** Deterministic network-free adapter; it cannot contact the live provider. */
export const createFakeEDataSpendingUpstream = (
  seed: FakeEDataSpendingUpstreamSeed,
): FakeEDataSpendingUpstream => {
  const calls: string[] = []
  const failures = new Map(
    Object.entries(seed.failures ?? {}).map(([key, value]) => [
      key,
      { ...value },
    ]),
  )
  const capabilities: EDataSpendingUpstreamCapabilities = {
    adapterContractVersion: 'fictional-spending-v1',
    evidence: { kind: 'fictional', fixture: seed.fixtureName },
    currencyScales: seed.currencyScales ?? { UAH: 2, USD: 2, JPY: 0 },
    transactions: {
      pagination: 'continuation-token',
      maximumWindowDays: 31,
      dateBoundary: 'closed',
    },
    contracts: { pagination: 'continuation-token' },
  }

  const maybeFail = (key: string): void => {
    const failure = failures.get(key)
    if (!failure || failure.remaining <= 0) return
    failures.set(key, { ...failure, remaining: failure.remaining - 1 })
    throw failure.error
  }

  return {
    capabilities,
    calls,
    async fetchTransactions(input) {
      const key = `transaction:${pageKey(
        input.payerEdrpou,
        input.continuationToken,
      )}`
      calls.push(key)
      maybeFail(key)
      return structuredClone(
        seed.transactionPages?.[
          pageKey(input.payerEdrpou, input.continuationToken)
        ] ?? { items: [], nextToken: null, complete: true },
      )
    },
    async fetchContracts(input) {
      const key = `contract:${pageKey(
        input.disposerEdrpou,
        input.continuationToken,
      )}`
      calls.push(key)
      maybeFail(key)
      return structuredClone(
        seed.contractPages?.[
          pageKey(input.disposerEdrpou, input.continuationToken)
        ] ?? { items: [], nextToken: null, complete: true },
      )
    },
  }
}
