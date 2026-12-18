import type {
  EDataSpendingAdminOverview,
  EDataSpendingContractFacets,
  EDataSpendingContractListInput,
  EDataSpendingFreshness,
  EDataSpendingImportRun,
  EDataSpendingOwner,
  EDataSpendingSourceKind,
  EDataSpendingTransactionFacets,
  EDataSpendingTransactionListInput,
} from '@dosvit/contracts/e-data-spending'

import {
  addEDataSpendingDecimals,
  compareEDataSpendingDecimals,
} from './decimal'
import type {
  EDataSpendingAboutAuditEvent,
  EDataSpendingContractStoredRecord,
  EDataSpendingImportRunRecord,
  EDataSpendingRepositorySeed,
  EDataSpendingTransactionRecord,
} from './model'
import type {
  EDataSpendingAboutAuditWriter,
  EDataSpendingImportBeginResult,
  EDataSpendingImportPageCommit,
  EDataSpendingReadPolicy,
  InMemoryEDataSpendingRepository,
} from './repository'

const ukrainianCollator = new Intl.Collator('uk-UA', {
  sensitivity: 'base',
  numeric: true,
})

const clone = <Value>(value: Value): Value => structuredClone(value)
const ownerKey = (owner: EDataSpendingOwner): string =>
  `${owner.kind}:${owner.id}`
const checkpointKey = (checkpoint: {
  readonly sourceKind: EDataSpendingSourceKind
  readonly ownerEdrpou: string
  readonly adapterContractVersion: string
}): string =>
  `${checkpoint.sourceKind}:${checkpoint.ownerEdrpou}:${checkpoint.adapterContractVersion}`
const pageReceiptKey = (page: EDataSpendingImportPageCommit): string =>
  `${page.runId}:${checkpointKey(page)}:${page.continuationToken ?? '<complete>'}`

const publicRun = (
  run: EDataSpendingImportRunRecord,
): EDataSpendingImportRun => {
  const {
    idempotencyKey: _idempotencyKey,
    scopeFingerprint: _scope,
    ...publicValue
  } = clone(run)
  return publicValue
}

const latestRun = (
  runs: ReadonlyMap<string, EDataSpendingImportRunRecord>,
  sourceKind: EDataSpendingSourceKind,
): EDataSpendingImportRunRecord | null =>
  [...runs.values()]
    .filter((run) => run.sourceKind === sourceKind)
    .sort(
      (left, right) =>
        Date.parse(right.startedAt) - Date.parse(left.startedAt) ||
        right.id.localeCompare(left.id),
    )[0] ?? null

const freshness = (
  runs: ReadonlyMap<string, EDataSpendingImportRunRecord>,
  sourceKind: EDataSpendingSourceKind,
  policy: EDataSpendingReadPolicy,
): EDataSpendingFreshness => {
  const latest = latestRun(runs, sourceKind)
  const successful = [...runs.values()]
    .filter(
      (
        run,
      ): run is EDataSpendingImportRunRecord & {
        readonly finishedAt: string
      } =>
        run.sourceKind === sourceKind &&
        run.state === 'succeeded' &&
        run.finishedAt !== null,
    )
    .sort(
      (left, right) =>
        Date.parse(right.finishedAt) - Date.parse(left.finishedAt),
    )[0]

  if (!successful) {
    return {
      state: latest?.state === 'failed' ? 'failed' : 'never-imported',
      lastSuccessfulImportAt: null,
      lastAttemptAt: latest?.startedAt ?? null,
    }
  }
  if (latest?.state === 'failed') {
    return {
      state: 'failed',
      lastSuccessfulImportAt: successful.finishedAt,
      lastAttemptAt: latest.startedAt,
    }
  }
  const stale =
    policy.staleAfterMilliseconds !== null &&
    policy.now.getTime() - Date.parse(successful.finishedAt) >
      policy.staleAfterMilliseconds
  return {
    state: stale ? 'stale' : 'fresh',
    lastSuccessfulImportAt: successful.finishedAt,
    lastAttemptAt: latest?.startedAt ?? successful.startedAt,
  }
}

const includesDate = (
  value: string | null,
  from: string | undefined,
  to: string | undefined,
): boolean => {
  if (from === undefined && to === undefined) return true
  if (value === null) return false
  const day = value.slice(0, 10)
  return (from === undefined || day >= from) && (to === undefined || day <= to)
}

const matchesOwners = (
  owners: readonly EDataSpendingOwner[],
  ownerIds: readonly string[],
): boolean =>
  ownerIds.length === 0 || owners.some((owner) => ownerIds.includes(owner.id))

const matchesTransaction = (
  record: EDataSpendingTransactionRecord,
  input: EDataSpendingTransactionListInput,
): boolean => {
  if (!includesDate(record.transactionDate, input.dateFrom, input.dateTo)) {
    return false
  }
  if (!matchesOwners(record.owners, input.ownerIds)) return false
  const query = input.search?.toLocaleLowerCase('uk-UA')
  return (
    !query ||
    [
      record.recipient.edrpou,
      record.recipient.name,
      record.paymentDetails,
      record.documentNumber ?? '',
    ]
      .join(' ')
      .toLocaleLowerCase('uk-UA')
      .includes(query)
  )
}

const matchesContract = (
  record: EDataSpendingContractStoredRecord,
  input: EDataSpendingContractListInput,
): boolean => {
  if (!includesDate(record.signedDate, input.dateFrom, input.dateTo)) {
    return false
  }
  if (!matchesOwners(record.owners, input.ownerIds)) return false
  if (input.currency && record.amount.currency !== input.currency) return false
  if (
    input.amountFrom &&
    compareEDataSpendingDecimals(record.amount.amount, input.amountFrom) < 0
  ) {
    return false
  }
  if (
    input.amountTo &&
    compareEDataSpendingDecimals(record.amount.amount, input.amountTo) > 0
  ) {
    return false
  }
  const query = input.search?.toLocaleLowerCase('uk-UA')
  return (
    !query ||
    [
      record.subject,
      record.reason ?? '',
      record.documentNumber,
      ...record.contractors.map((contractor) => contractor.displayName),
    ]
      .join(' ')
      .toLocaleLowerCase('uk-UA')
      .includes(query)
  )
}

const transactionOrder = (
  sort: EDataSpendingTransactionListInput['sort'],
  left: EDataSpendingTransactionRecord,
  right: EDataSpendingTransactionRecord,
): number => {
  const compared =
    sort === 'amount-desc'
      ? compareEDataSpendingDecimals(right.amount.amount, left.amount.amount)
      : sort === 'transaction-date-asc'
        ? Date.parse(left.transactionDate) - Date.parse(right.transactionDate)
        : Date.parse(right.transactionDate) - Date.parse(left.transactionDate)
  return compared || left.id.localeCompare(right.id)
}

const contractOrder = (
  sort: EDataSpendingContractListInput['sort'],
  left: EDataSpendingContractStoredRecord,
  right: EDataSpendingContractStoredRecord,
): number => {
  let compared = 0
  if (sort === 'amount-asc' || sort === 'amount-desc') {
    compared = compareEDataSpendingDecimals(
      left.amount.amount,
      right.amount.amount,
    )
    if (sort === 'amount-desc') compared *= -1
  } else {
    const leftDate = left.signedDate ?? ''
    const rightDate = right.signedDate ?? ''
    compared = leftDate.localeCompare(rightDate)
    if (sort === 'signed-date-desc') compared *= -1
  }
  return compared || left.id.localeCompare(right.id)
}

const ownerFacets = (
  records: readonly {
    readonly owners: readonly EDataSpendingOwner[]
  }[],
): readonly {
  readonly owner: EDataSpendingOwner
  readonly count: number
}[] => {
  const counts = new Map<
    string,
    { readonly owner: EDataSpendingOwner; count: number }
  >()
  for (const record of records) {
    for (const owner of record.owners) {
      const key = ownerKey(owner)
      const existing = counts.get(key)
      counts.set(key, {
        owner: clone(owner),
        count: (existing?.count ?? 0) + 1,
      })
    }
  }
  return [...counts.values()].sort((left, right) =>
    ukrainianCollator.compare(left.owner.title, right.owner.title),
  )
}

const amountsByCurrency = (
  records: readonly {
    readonly amount: { readonly amount: string; readonly currency: string }
  }[],
): readonly { readonly currency: string; readonly amount: string }[] => {
  const totals = new Map<string, string>()
  for (const record of records) {
    totals.set(
      record.amount.currency,
      addEDataSpendingDecimals(
        totals.get(record.amount.currency) ?? '0',
        record.amount.amount,
      ),
    )
  }
  return [...totals.entries()]
    .map(([currency, amount]) => ({ currency, amount }))
    .sort((left, right) => left.currency.localeCompare(right.currency))
}

const incrementRun = (
  runs: Map<string, EDataSpendingImportRunRecord>,
  runId: string,
  increments: {
    readonly fetched?: number
    readonly accepted?: number
    readonly updated?: number
    readonly unchanged?: number
    readonly rejected?: number
  },
): EDataSpendingImportRunRecord => {
  const run = runs.get(runId)
  if (run?.state !== 'running') {
    throw new Error(`E-data Spending import run ${runId} is not running.`)
  }
  const next = {
    ...run,
    fetched: run.fetched + (increments.fetched ?? 0),
    accepted: run.accepted + (increments.accepted ?? 0),
    updated: run.updated + (increments.updated ?? 0),
    unchanged: run.unchanged + (increments.unchanged ?? 0),
    rejected: run.rejected + (increments.rejected ?? 0),
  }
  runs.set(runId, next)
  return next
}

export type InMemoryEDataSpendingRepositoryOptions = {
  readonly appendAboutAuditEvent?: EDataSpendingAboutAuditWriter['append']
}

export const createInMemoryEDataSpendingRepository = (
  seed: EDataSpendingRepositorySeed,
  options: InMemoryEDataSpendingRepositoryOptions = {},
): InMemoryEDataSpendingRepository => {
  let about = clone(seed.about)
  const transactions = new Map(
    seed.transactions.map((record) => [record.sourceId, clone(record)]),
  )
  const contracts = new Map(
    seed.contracts.map((record) => [record.sourceId, clone(record)]),
  )
  const runs = new Map(seed.importRuns.map((run) => [run.id, clone(run)]))
  const checkpoints = new Map(
    seed.checkpoints.map((checkpoint) => [
      checkpointKey(checkpoint),
      clone(checkpoint),
    ]),
  )
  const rejections = (seed.rejections ?? []).map(clone)
  const aboutAuditEvents = (seed.aboutAuditEvents ?? []).map(clone)
  const committedPages = new Set<string>()

  const currentTransactions = (): EDataSpendingTransactionRecord[] =>
    [...transactions.values()].filter(
      (record) => record.isCurrent && record.owners.length > 0,
    )
  const currentContracts = (): EDataSpendingContractStoredRecord[] =>
    [...contracts.values()].filter(
      (record) => record.isCurrent && record.owners.length > 0,
    )

  const overview = (
    policy: EDataSpendingReadPolicy,
  ): EDataSpendingAdminOverview => {
    const currentTransactionRows = currentTransactions()
    const currentContractRows = currentContracts()
    const recipientCounts = new Map<
      string,
      { readonly edrpou: string; readonly name: string; count: number }
    >()
    for (const record of currentTransactionRows) {
      const key = `${record.recipient.edrpou}:${record.recipient.name}`
      const previous = recipientCounts.get(key)
      recipientCounts.set(key, {
        ...record.recipient,
        count: (previous?.count ?? 0) + 1,
      })
    }
    const contractOwnerCounts = new Map<
      string,
      { readonly edrpou: string; readonly title: string; count: number }
    >()
    for (const record of currentContractRows) {
      const owner = [...record.owners].sort((left, right) =>
        ownerKey(left).localeCompare(ownerKey(right)),
      )[0]
      const title = owner?.title ?? record.disposerEdrpou
      const previous = contractOwnerCounts.get(record.disposerEdrpou)
      contractOwnerCounts.set(record.disposerEdrpou, {
        edrpou: record.disposerEdrpou,
        title,
        count: (previous?.count ?? 0) + 1,
      })
    }
    const transactionRun = latestRun(runs, 'transaction')
    const contractRun = latestRun(runs, 'contract')
    return {
      current: {
        transactions: currentTransactionRows.length,
        contracts: currentContractRows.length,
      },
      retained: {
        transactions: transactions.size - currentTransactionRows.length,
        contracts: contracts.size - currentContractRows.length,
      },
      transactionAmounts: [...amountsByCurrency(currentTransactionRows)],
      contractAmounts: [...amountsByCurrency(currentContractRows)],
      transactionsByRecipient: [...recipientCounts.values()].sort(
        (left, right) => left.edrpou.localeCompare(right.edrpou),
      ),
      contractsByOwner: [...contractOwnerCounts.values()].sort((left, right) =>
        left.edrpou.localeCompare(right.edrpou),
      ),
      freshness: {
        transaction: freshness(runs, 'transaction', policy),
        contract: freshness(runs, 'contract', policy),
      },
      lastRuns: {
        transaction: transactionRun ? publicRun(transactionRun) : null,
        contract: contractRun ? publicRun(contractRun) : null,
      },
      checkpoints: [...checkpoints.values()]
        .map(clone)
        .sort((left, right) =>
          checkpointKey(left).localeCompare(checkpointKey(right)),
        ),
    }
  }

  return {
    municipalityId: seed.municipalityId,

    async listTransactions(input, policy) {
      const matching = currentTransactions()
        .filter((record) => matchesTransaction(record, input))
        .sort((left, right) => transactionOrder(input.sort, left, right))
      const start = (input.page - 1) * input.pageSize
      return {
        items: matching
          .slice(start, start + input.pageSize)
          .map(
            ({
              sourceId: _sourceId,
              sourceHash: _hash,
              adapterContractVersion: _adapter,
              firstFetchedAt: _first,
              lastSeenAt: _last,
              lastImportRunId: _run,
              isCurrent: _current,
              ...record
            }) => clone(record),
          ),
        page: input.page,
        pageSize: input.pageSize,
        total: matching.length,
        freshness: freshness(runs, 'transaction', policy),
      }
    },

    async transactionFacets(): Promise<EDataSpendingTransactionFacets> {
      const current = currentTransactions()
      const dates = current.map((record) => record.transactionDate.slice(0, 10))
      return {
        owners: [...ownerFacets(current)],
        currencies: [
          ...new Set(current.map((record) => record.amount.currency)),
        ].sort(),
        dateMinimum: dates.sort()[0] ?? null,
        dateMaximum: dates.sort().at(-1) ?? null,
      }
    },

    async listContracts(input, policy) {
      const matching = currentContracts()
        .filter((record) => matchesContract(record, input))
        .sort((left, right) => contractOrder(input.sort, left, right))
      const start = (input.page - 1) * input.pageSize
      return {
        items: matching
          .slice(start, start + input.pageSize)
          .map(
            ({
              sourceId: _sourceId,
              sourceHash: _hash,
              adapterContractVersion: _adapter,
              firstFetchedAt: _first,
              lastSeenAt: _last,
              lastImportRunId: _run,
              isCurrent: _current,
              ...record
            }) => clone(record),
          ),
        page: input.page,
        pageSize: input.pageSize,
        total: matching.length,
        freshness: freshness(runs, 'contract', policy),
      }
    },

    async contractFacets(): Promise<EDataSpendingContractFacets> {
      const current = currentContracts()
      const dates = current
        .map((record) => record.signedDate)
        .filter((value): value is string => value !== null)
        .sort()
      const amounts = new Map<
        string,
        { amountMinimum: string; amountMaximum: string }
      >()
      for (const record of current) {
        const existing = amounts.get(record.amount.currency)
        amounts.set(record.amount.currency, {
          amountMinimum:
            !existing ||
            compareEDataSpendingDecimals(
              record.amount.amount,
              existing.amountMinimum,
            ) < 0
              ? record.amount.amount
              : existing.amountMinimum,
          amountMaximum:
            !existing ||
            compareEDataSpendingDecimals(
              record.amount.amount,
              existing.amountMaximum,
            ) > 0
              ? record.amount.amount
              : existing.amountMaximum,
        })
      }
      return {
        owners: [...ownerFacets(current)],
        currencies: [...amounts.entries()]
          .map(([currency, value]) => ({ currency, ...value }))
          .sort((left, right) => left.currency.localeCompare(right.currency)),
        dateMinimum: dates[0] ?? null,
        dateMaximum: dates.at(-1) ?? null,
      }
    },

    async getAbout() {
      return clone(about)
    },

    async adminOverview(policy) {
      return overview(policy)
    },

    async updateAbout(expectedRevision, document, html, mutation) {
      if (expectedRevision !== about.revision) {
        return { kind: 'revision-conflict' }
      }
      const previousRevision = about.revision
      const nextAbout = {
        document: clone(document),
        html,
        revision: previousRevision + 1,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      const event: EDataSpendingAboutAuditEvent = {
        featureKey: 'e-data-spending',
        action: 'e-data-spending.about.updated',
        actor: { kind: 'authenticated', ...mutation.actor },
        requestId: mutation.requestId,
        target: { type: 'e-data-spending-settings', id: 'singleton' },
        details: { previousRevision, revision: nextAbout.revision },
        occurredAt: mutation.occurredAt,
      }
      await options.appendAboutAuditEvent?.(event)
      about = nextAbout
      aboutAuditEvents.push(clone(event))
      return { kind: 'saved', about: clone(about) }
    },

    async findImportByIdempotencyKey(idempotencyKey) {
      const existing = [...runs.values()].find(
        (run) => run.idempotencyKey === idempotencyKey,
      )
      return existing ? publicRun(existing) : null
    },

    async beginImport(request): Promise<EDataSpendingImportBeginResult> {
      const existing = [...runs.values()].find(
        (run) => run.idempotencyKey === request.idempotencyKey,
      )
      if (existing) return { kind: 'existing', run: publicRun(existing) }
      const running = [...runs.values()].find(
        (run) =>
          run.sourceKind === request.sourceKind && run.state === 'running',
      )
      if (running) return { kind: 'already-running', run: publicRun(running) }
      const run: EDataSpendingImportRunRecord = {
        id: request.id,
        idempotencyKey: request.idempotencyKey,
        sourceKind: request.sourceKind,
        trigger: request.trigger,
        scopeFingerprint: request.scopeFingerprint,
        state: 'running',
        startedAt: request.startedAt.toISOString(),
        finishedAt: null,
        fetched: 0,
        accepted: 0,
        updated: 0,
        unchanged: 0,
        rejected: 0,
        adapterContractVersion: request.adapterContractVersion,
        failureCode: null,
      }
      runs.set(run.id, run)
      return { kind: 'started', run: publicRun(run) }
    },

    async getCheckpoint(sourceKind, ownerEdrpou, adapterContractVersion) {
      const checkpoint = checkpoints.get(
        checkpointKey({ sourceKind, ownerEdrpou, adapterContractVersion }),
      )
      return checkpoint ? clone(checkpoint) : null
    },

    async commitImportPage(page: EDataSpendingImportPageCommit) {
      const receipt = pageReceiptKey(page)
      if (committedPages.has(receipt)) return
      const run = runs.get(page.runId)
      if (
        run?.state !== 'running' ||
        run.sourceKind !== page.sourceKind ||
        run.adapterContractVersion !== page.adapterContractVersion ||
        run.scopeFingerprint !== page.scopeFingerprint
      ) {
        throw new Error(
          'E-data Spending page does not match its running import.',
        )
      }
      let accepted = 0
      let updated = 0
      let unchanged = 0
      for (const incoming of page.records) {
        const target =
          page.sourceKind === 'transaction' ? transactions : contracts
        const existing = target.get(incoming.sourceId)
        if (!existing) {
          target.set(incoming.sourceId, clone(incoming) as never)
          accepted += 1
          continue
        }
        const next = {
          ...clone(incoming),
          id: existing.id,
          firstFetchedAt: existing.firstFetchedAt,
        }
        target.set(incoming.sourceId, next as never)
        if (existing.sourceHash === incoming.sourceHash) unchanged += 1
        else updated += 1
      }
      rejections.push(...page.rejections.map(clone))
      incrementRun(runs, page.runId, {
        fetched: page.fetched,
        accepted,
        updated,
        unchanged,
        rejected: page.rejections.length,
      })
      const checkpoint = {
        sourceKind: page.sourceKind,
        ownerEdrpou: page.ownerEdrpou,
        adapterContractVersion: page.adapterContractVersion,
        scopeFingerprint: page.scopeFingerprint,
        continuationToken: page.continuationToken,
        updatedAt: page.seenAt.toISOString(),
      }
      checkpoints.set(checkpointKey(checkpoint), checkpoint)
      committedPages.add(receipt)
    },

    async completeImport(runId, finishedAt) {
      const run = runs.get(runId)
      if (run?.state !== 'running') {
        throw new Error(`E-data Spending import run ${runId} is not running.`)
      }
      const complete: EDataSpendingImportRunRecord = {
        ...run,
        state: 'succeeded',
        finishedAt: finishedAt.toISOString(),
      }
      runs.set(runId, complete)
      return publicRun(complete)
    },

    async failImport(runId, failureCode, finishedAt) {
      const run = runs.get(runId)
      if (run?.state !== 'running') {
        throw new Error(`E-data Spending import run ${runId} is not running.`)
      }
      const failed: EDataSpendingImportRunRecord = {
        ...run,
        state: 'failed',
        finishedAt: finishedAt.toISOString(),
        failureCode,
      }
      runs.set(runId, failed)
      return publicRun(failed)
    },

    snapshot: () => ({
      municipalityId: seed.municipalityId,
      about: clone(about),
      transactions: [...transactions.values()].map(clone),
      contracts: [...contracts.values()].map(clone),
      importRuns: [...runs.values()].map(clone),
      checkpoints: [...checkpoints.values()].map(clone),
      rejections: rejections.map(clone),
      aboutAuditEvents: aboutAuditEvents.map(clone),
    }),

    listAboutAuditEvents: () => aboutAuditEvents.map(clone),
  }
}
