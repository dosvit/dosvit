import { createHash } from 'node:crypto'

import {
  type EDataSpendingImportRun,
  type EDataSpendingOwner,
  type EDataSpendingSourceKind,
  eDataSpendingContractRecordSchema,
  eDataSpendingOwnerSchema,
  eDataSpendingTransactionSchema,
} from '@dosvit/contracts/e-data-spending'

import {
  canonicalizeEDataSpendingDecimal,
  compareEDataSpendingDecimals,
  decimalFromMinorUnits,
} from './decimal'
import type {
  EDataSpendingContractStoredRecord,
  EDataSpendingImportRejection,
  EDataSpendingTransactionRecord,
  EDataSpendingUpstreamContract,
  EDataSpendingUpstreamTransaction,
} from './model'
import type { EDataSpendingRepository } from './repository'
import {
  type EDataSpendingOwnerDirectory,
  type EDataSpendingUpstream,
  EDataSpendingUpstreamError,
  type EDataSpendingUpstreamFailureCode,
  type EDataSpendingUpstreamPage,
} from './upstream'

const normalizedEdrpouPattern = /^\d{8,12}$/u

const canonicalJson = (value: unknown): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`
  }
  const record = value as Readonly<Record<string, unknown>>
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
    .join(',')}}`
}

const sha256 = (value: unknown): string =>
  createHash('sha256').update(canonicalJson(value)).digest('hex')

const selectedFieldHash = (
  record:
    | ReturnType<typeof eDataSpendingTransactionSchema.parse>
    | ReturnType<typeof eDataSpendingContractRecordSchema.parse>,
): string => {
  const { id: _id, owners: _owners, ...selectedFields } = record
  return sha256(selectedFields)
}

const normalizeSourceId = (value: string): string => {
  const normalized = value.trim()
  if (normalized.length === 0 || normalized.length > 300) {
    throw new Error('invalid-source-id')
  }
  return normalized
}

const normalizeEdrpou = (value: string): string => {
  const normalized = value.trim()
  if (!normalizedEdrpouPattern.test(normalized)) {
    throw new EDataSpendingImportExecutionError('invalid-owner-projection')
  }
  return normalized
}

const normalizeOwners = (
  rawOwners: readonly EDataSpendingOwner[],
): readonly EDataSpendingOwner[] => {
  const owners = new Map<string, EDataSpendingOwner>()
  for (const rawOwner of rawOwners) {
    const owner = eDataSpendingOwnerSchema.parse({
      ...rawOwner,
      edrpou: normalizeEdrpou(rawOwner.edrpou),
    })
    const key = `${owner.kind}:${owner.id}`
    const existing = owners.get(key)
    if (existing && canonicalJson(existing) !== canonicalJson(owner)) {
      throw new EDataSpendingImportExecutionError(
        'conflicting-owner-projection',
      )
    }
    owners.set(key, owner)
  }
  return [...owners.values()].sort((left, right) => {
    const byEdrpou = left.edrpou.localeCompare(right.edrpou)
    return (
      byEdrpou ||
      `${left.kind}:${left.id}`.localeCompare(`${right.kind}:${right.id}`)
    )
  })
}

const validateScale = (
  rawAmount: string,
  currency: string,
  currencyScales: Readonly<Record<string, number>>,
): string => {
  const scale = currencyScales[currency]
  if (!Number.isInteger(scale) || scale === undefined || scale < 0) {
    throw new EDataSpendingRecordRejection('unsupported-currency-scale')
  }
  const amount = canonicalizeEDataSpendingDecimal(rawAmount)
  const fractionLength = amount.split('.')[1]?.length ?? 0
  if (fractionLength > scale) {
    throw new EDataSpendingRecordRejection('unsupported-currency-scale')
  }
  return amount
}

const transactionAmount = (
  source: EDataSpendingUpstreamTransaction,
  currency: string,
  currencyScales: Readonly<Record<string, number>>,
): string => {
  const amount = validateScale(source.amount, currency, currencyScales)
  if (source.amountMinorUnits === null) return amount
  const scale = currencyScales[currency]
  if (scale === undefined) {
    throw new EDataSpendingRecordRejection('unsupported-currency-scale')
  }
  const fromMinorUnits = decimalFromMinorUnits(source.amountMinorUnits, scale)
  if (compareEDataSpendingDecimals(amount, fromMinorUnits) !== 0) {
    throw new EDataSpendingRecordRejection('amount-minor-units-mismatch')
  }
  return fromMinorUnits
}

const recordMetadata = (input: {
  readonly id: string
  readonly sourceId: string
  readonly sourceHash: string
  readonly adapterContractVersion: string
  readonly runId: string
  readonly seenAt: Date
}) => ({
  sourceId: input.sourceId,
  sourceHash: input.sourceHash,
  adapterContractVersion: input.adapterContractVersion,
  firstFetchedAt: input.seenAt.toISOString(),
  lastSeenAt: input.seenAt.toISOString(),
  lastImportRunId: input.runId,
  isCurrent: true,
  id: input.id,
})

const normalizeTransaction = (input: {
  readonly source: EDataSpendingUpstreamTransaction
  readonly owners: readonly EDataSpendingOwner[]
  readonly adapterContractVersion: string
  readonly currencyScales: Readonly<Record<string, number>>
  readonly runId: string
  readonly seenAt: Date
  readonly createId: (identity: string) => string
}): EDataSpendingTransactionRecord => {
  const sourceId = normalizeSourceId(input.source.sourceId)
  const id = input.createId(`transaction:record:${sourceId}`)
  const currency = input.source.currency.trim().toUpperCase()
  const publicRecord = eDataSpendingTransactionSchema.parse({
    id,
    documentNumber: input.source.documentNumber,
    documentDate: input.source.documentDate,
    transactionDate: input.source.transactionDate,
    paymentType: input.source.paymentType,
    sourceName: input.source.sourceName,
    amount: {
      amount: transactionAmount(input.source, currency, input.currencyScales),
      currency,
    },
    payer: {
      edrpou: normalizeEdrpou(input.source.payerEdrpou),
      name: input.source.payerName,
    },
    recipient: {
      edrpou: normalizeEdrpou(input.source.recipientEdrpou),
      name: input.source.recipientName,
    },
    paymentDetails: input.source.paymentDetails,
    additionalDetails: input.source.additionalDetails,
    owners: input.owners,
    externalUrl: input.source.externalUrl,
  })
  const sourceHash = selectedFieldHash(publicRecord)
  return {
    ...publicRecord,
    ...recordMetadata({
      id,
      sourceId,
      sourceHash,
      adapterContractVersion: input.adapterContractVersion,
      runId: input.runId,
      seenAt: input.seenAt,
    }),
  }
}

const normalizeContract = (input: {
  readonly source: EDataSpendingUpstreamContract
  readonly owners: readonly EDataSpendingOwner[]
  readonly adapterContractVersion: string
  readonly currencyScales: Readonly<Record<string, number>>
  readonly runId: string
  readonly seenAt: Date
  readonly createId: (identity: string) => string
}): EDataSpendingContractStoredRecord => {
  const sourceId = normalizeSourceId(input.source.sourceId)
  const id = input.createId(`contract:record:${sourceId}`)
  const currency = input.source.currency.trim().toUpperCase()
  const publicRecord = eDataSpendingContractRecordSchema.parse({
    id,
    disposerEdrpou: normalizeEdrpou(input.source.disposerEdrpou),
    documentNumber: input.source.documentNumber,
    documentDate: input.source.documentDate,
    signedDate: input.source.signedDate,
    subject: input.source.subject,
    reason: input.source.reason,
    amount: {
      amount: validateScale(
        input.source.amount,
        currency,
        input.currencyScales,
      ),
      currency,
    },
    contractors: input.source.contractors,
    owners: input.owners,
    externalUrl: input.source.externalUrl,
  })
  const sourceHash = selectedFieldHash(publicRecord)
  return {
    ...publicRecord,
    ...recordMetadata({
      id,
      sourceId,
      sourceHash,
      adapterContractVersion: input.adapterContractVersion,
      runId: input.runId,
      seenAt: input.seenAt,
    }),
  }
}

class EDataSpendingRecordRejection extends Error {
  readonly code:
    | 'amount-minor-units-mismatch'
    | 'unsupported-currency-scale'
    | 'owner-mismatch'

  constructor(code: EDataSpendingRecordRejection['code']) {
    super(code)
    this.code = code
  }
}

export type EDataSpendingImportFailureCode =
  | 'conflicting-owner-projection'
  | 'continuation-token-cycle'
  | 'invalid-import-scope'
  | 'invalid-owner-projection'
  | 'owner-directory-unavailable'
  | 'partial-source-page'
  | 'retry-loop-exhausted'
  | 'unexpected'
  | 'upstream-retry-exhausted'
  | `upstream-${EDataSpendingUpstreamFailureCode}`

export class EDataSpendingImportExecutionError extends Error {
  readonly code: EDataSpendingImportFailureCode

  constructor(code: EDataSpendingImportFailureCode, cause?: unknown) {
    super(`E-data Spending import failed: ${code}`, { cause })
    this.name = 'EDataSpendingImportExecutionError'
    this.code = code
  }
}

const withRetry = async <Result>(
  operation: () => Promise<Result>,
  dependencies: {
    readonly sleep: (milliseconds: number) => Promise<void>
    readonly random: () => number
  },
): Promise<Result> => {
  const maximumAttempts = 3
  for (let attempt = 1; attempt <= maximumAttempts; attempt += 1) {
    try {
      return await operation()
    } catch (error) {
      if (
        !(error instanceof EDataSpendingUpstreamError) ||
        !error.retryable ||
        attempt === maximumAttempts
      ) {
        throw error
      }
      const exponential = 100 * 2 ** (attempt - 1)
      const jitter = Math.floor(exponential * dependencies.random())
      await dependencies.sleep(
        error.retryAfterMilliseconds ?? exponential + jitter,
      )
    }
  }
  throw new EDataSpendingImportExecutionError('retry-loop-exhausted')
}

const fetchPage = async (
  sourceKind: EDataSpendingSourceKind,
  input: RunEDataSpendingImportInput,
  edrpou: string,
  continuationToken: string | null,
  dependencies: Pick<RunEDataSpendingImportDependencies, 'upstream'> & {
    readonly sleep: (milliseconds: number) => Promise<void>
    readonly random: () => number
  },
): Promise<
  EDataSpendingUpstreamPage<
    EDataSpendingUpstreamTransaction | EDataSpendingUpstreamContract
  >
> => {
  if (sourceKind === 'transaction') {
    if (input.sourceKind !== 'transaction') {
      throw new EDataSpendingImportExecutionError('invalid-import-scope')
    }
    return withRetry(
      () =>
        dependencies.upstream.fetchTransactions({
          payerEdrpou: edrpou,
          dateFrom: input.dateFrom,
          dateTo: input.dateTo,
          continuationToken,
        }),
      dependencies,
    )
  }
  return withRetry(
    () =>
      dependencies.upstream.fetchContracts({
        disposerEdrpou: edrpou,
        continuationToken,
      }),
    dependencies,
  )
}

export type RunEDataSpendingImportInput = {
  readonly id: string
  readonly idempotencyKey: string
  readonly trigger: EDataSpendingImportRun['trigger']
  readonly startedAt: Date
} & (
  | {
      readonly sourceKind: 'transaction'
      readonly dateFrom: string
      readonly dateTo: string
    }
  | { readonly sourceKind: 'contract' }
)

export type RunEDataSpendingImportDependencies = {
  readonly repository: EDataSpendingRepository
  readonly owners: EDataSpendingOwnerDirectory
  readonly upstream: EDataSpendingUpstream
  readonly now?: () => Date
  readonly createId?: (identity: string) => string
  readonly sleep?: (milliseconds: number) => Promise<void>
  readonly random?: () => number
}

/**
 * Imports bounded fictional or contract-verified pages. It never treats source
 * absence as deletion because current Spending tombstone semantics are unknown.
 */
export const runEDataSpendingImport = async (
  input: RunEDataSpendingImportInput,
  rawDependencies: RunEDataSpendingImportDependencies,
): Promise<EDataSpendingImportRun> => {
  const dependencies = {
    ...rawDependencies,
    now: rawDependencies.now ?? (() => new Date()),
    createId: rawDependencies.createId ?? (() => crypto.randomUUID()),
    sleep:
      rawDependencies.sleep ??
      ((milliseconds: number) =>
        new Promise<void>((resolve) => setTimeout(resolve, milliseconds))),
    random: rawDependencies.random ?? Math.random,
  }
  const replay = await dependencies.repository.findImportByIdempotencyKey(
    input.idempotencyKey,
  )
  if (replay) return replay
  const directory = await dependencies.owners.loadActiveOwners()
  if (directory.state === 'unavailable') {
    throw new EDataSpendingImportExecutionError('owner-directory-unavailable')
  }
  const owners = normalizeOwners(directory.owners)
  const ownersByEdrpou = new Map<string, EDataSpendingOwner[]>()
  for (const owner of owners) {
    const group = ownersByEdrpou.get(owner.edrpou) ?? []
    group.push(owner)
    ownersByEdrpou.set(owner.edrpou, group)
  }
  const scopeFingerprint = sha256(owners)
  const adapterContractVersion =
    dependencies.upstream.capabilities.adapterContractVersion
  const beginning = await dependencies.repository.beginImport({
    id: input.id,
    idempotencyKey: input.idempotencyKey,
    sourceKind: input.sourceKind,
    trigger: input.trigger,
    scopeFingerprint,
    adapterContractVersion,
    startedAt: input.startedAt,
  })
  if (beginning.kind !== 'started') return beginning.run

  try {
    for (const edrpou of [...ownersByEdrpou.keys()].sort()) {
      const matchingOwners = ownersByEdrpou.get(edrpou)
      if (!matchingOwners) continue
      const checkpoint = await dependencies.repository.getCheckpoint(
        input.sourceKind,
        edrpou,
        adapterContractVersion,
      )
      let continuationToken =
        checkpoint?.scopeFingerprint === scopeFingerprint
          ? checkpoint.continuationToken
          : null
      const usedTokens = new Set<string>()

      do {
        if (continuationToken !== null) {
          if (usedTokens.has(continuationToken)) {
            throw new EDataSpendingImportExecutionError(
              'continuation-token-cycle',
            )
          }
          usedTokens.add(continuationToken)
        }
        const page = await fetchPage(
          input.sourceKind,
          input,
          edrpou,
          continuationToken,
          dependencies,
        )
        if (!page.complete) {
          throw new EDataSpendingImportExecutionError('partial-source-page')
        }
        const records: (
          | EDataSpendingTransactionRecord
          | EDataSpendingContractStoredRecord
        )[] = []
        const rejections: EDataSpendingImportRejection[] = []
        for (const source of page.items) {
          const sourceId = source.sourceId.trim()
          try {
            if (input.sourceKind === 'transaction') {
              const transaction = source as EDataSpendingUpstreamTransaction
              if (normalizeEdrpou(transaction.payerEdrpou) !== edrpou) {
                throw new EDataSpendingRecordRejection('owner-mismatch')
              }
              records.push(
                normalizeTransaction({
                  source: transaction,
                  owners: matchingOwners,
                  adapterContractVersion,
                  currencyScales:
                    dependencies.upstream.capabilities.currencyScales,
                  runId: input.id,
                  seenAt: dependencies.now(),
                  createId: dependencies.createId,
                }),
              )
            } else {
              const contract = source as EDataSpendingUpstreamContract
              if (normalizeEdrpou(contract.disposerEdrpou) !== edrpou) {
                throw new EDataSpendingRecordRejection('owner-mismatch')
              }
              records.push(
                normalizeContract({
                  source: contract,
                  owners: matchingOwners,
                  adapterContractVersion,
                  currencyScales:
                    dependencies.upstream.capabilities.currencyScales,
                  runId: input.id,
                  seenAt: dependencies.now(),
                  createId: dependencies.createId,
                }),
              )
            }
          } catch (error) {
            const reasonCode =
              error instanceof EDataSpendingRecordRejection
                ? error.code
                : 'invalid-source-record'
            rejections.push({
              id: dependencies.createId(
                `rejection:${input.id}:${input.sourceKind}:${sha256(sourceId)}:${reasonCode}`,
              ),
              importRunId: input.id,
              sourceKind: input.sourceKind,
              sourceIdHash: sha256(sourceId),
              reasonCode,
              occurredAt: dependencies.now().toISOString(),
            })
          }
        }
        continuationToken = page.nextToken
        await dependencies.repository.commitImportPage({
          runId: input.id,
          sourceKind: input.sourceKind,
          ownerEdrpou: edrpou,
          adapterContractVersion,
          scopeFingerprint,
          continuationToken,
          records,
          rejections,
          fetched: page.items.length,
          seenAt: dependencies.now(),
        })
      } while (continuationToken !== null)
    }
    return await dependencies.repository.completeImport(
      input.id,
      dependencies.now(),
    )
  } catch (error) {
    const failure =
      error instanceof EDataSpendingImportExecutionError
        ? error
        : error instanceof EDataSpendingUpstreamError
          ? new EDataSpendingImportExecutionError(
              error.retryable
                ? 'upstream-retry-exhausted'
                : `upstream-${error.code}`,
              error,
            )
          : new EDataSpendingImportExecutionError('unexpected', error)
    await dependencies.repository.failImport(
      input.id,
      failure.code,
      dependencies.now(),
    )
    throw failure
  }
}
