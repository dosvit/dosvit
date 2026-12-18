import type {
  EDataSpendingCheckpoint,
  EDataSpendingImportRun,
  EDataSpendingOwner,
} from '@dosvit/contracts/e-data-spending'
import { and, asc, eq, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { createInMemoryEDataSpendingRepository } from './in-memory-repository'
import type {
  EDataSpendingContractStoredRecord,
  EDataSpendingImportRunRecord,
  EDataSpendingRepositorySeed,
  EDataSpendingTransactionRecord,
} from './model'
import type {
  EDataSpendingAboutAuditWriter,
  EDataSpendingImportBeginResult,
  EDataSpendingImportPageCommit,
  EDataSpendingImportRunRequest,
  EDataSpendingRepository,
} from './repository'
import {
  eDataSpendingContractOwners,
  eDataSpendingContracts,
  eDataSpendingImportCheckpoints,
  eDataSpendingImportRejections,
  eDataSpendingImportRuns,
  eDataSpendingSettings,
  eDataSpendingTransactionOwners,
  eDataSpendingTransactions,
} from './schema'

export type DrizzleEDataSpendingRepositoryOptions<Transaction> = {
  readonly municipalityId: string
  readonly createAuditWriter: (
    transaction: Transaction,
  ) => EDataSpendingAboutAuditWriter
}

type ImportRunRow = typeof eDataSpendingImportRuns.$inferSelect
type TransactionRow = typeof eDataSpendingTransactions.$inferSelect
type ContractRow = typeof eDataSpendingContracts.$inferSelect
type TransactionOwnerRow = typeof eDataSpendingTransactionOwners.$inferSelect
type ContractOwnerRow = typeof eDataSpendingContractOwners.$inferSelect

const retryablePostgresCodes = new Set(['23505', '40001', '40P01'])

const postgresErrorCode = (error: unknown): string | null => {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null
  }
  return typeof error.code === 'string' ? error.code : null
}

const publicRun = (
  run: EDataSpendingImportRunRecord,
): EDataSpendingImportRun => {
  const {
    idempotencyKey: _idempotencyKey,
    scopeFingerprint: _scopeFingerprint,
    ...output
  } = run
  return output
}

const runFromRow = (row: ImportRunRow): EDataSpendingImportRunRecord => ({
  id: row.id,
  idempotencyKey: row.idempotencyKey,
  sourceKind: row.sourceKind,
  trigger: row.trigger,
  scopeFingerprint: row.scopeFingerprint,
  state: row.state,
  startedAt: row.startedAt.toISOString(),
  finishedAt: row.finishedAt?.toISOString() ?? null,
  fetched: row.fetched,
  accepted: row.accepted,
  updated: row.updated,
  unchanged: row.unchanged,
  rejected: row.rejected,
  adapterContractVersion: row.adapterContractVersion,
  failureCode: row.failureCode,
})

const ownerFromRow = (
  row: TransactionOwnerRow | ContractOwnerRow,
): EDataSpendingOwner => ({
  kind: row.kind,
  id: row.ownerId,
  edrpou: row.edrpou,
  title: row.title,
  publicPath: row.publicPath,
})

const ownerKey = (owner: EDataSpendingOwner): string =>
  `${owner.kind}:${owner.id}`

const transactionFromRow = (
  row: TransactionRow,
  owners: readonly TransactionOwnerRow[],
): EDataSpendingTransactionRecord => ({
  id: row.id,
  sourceId: row.sourceId,
  documentNumber: row.documentNumber,
  documentDate: row.documentDate,
  transactionDate: row.transactionDate.toISOString(),
  paymentType: row.paymentType,
  sourceName: row.sourceName,
  amount: { amount: row.amount, currency: row.currency },
  payer: { edrpou: row.payerEdrpou, name: row.payerName },
  recipient: { edrpou: row.recipientEdrpou, name: row.recipientName },
  paymentDetails: row.paymentDetails,
  additionalDetails: row.additionalDetails,
  owners: owners
    .map(ownerFromRow)
    .sort((left, right) => ownerKey(left).localeCompare(ownerKey(right))),
  externalUrl: row.externalUrl,
  sourceHash: row.sourceHash,
  adapterContractVersion: row.adapterContractVersion,
  firstFetchedAt: row.firstFetchedAt.toISOString(),
  lastSeenAt: row.lastSeenAt.toISOString(),
  lastImportRunId: row.lastImportRunId,
  isCurrent: row.isCurrent,
})

const contractFromRow = (
  row: ContractRow,
  owners: readonly ContractOwnerRow[],
): EDataSpendingContractStoredRecord => ({
  id: row.id,
  sourceId: row.sourceId,
  disposerEdrpou: row.disposerEdrpou,
  documentNumber: row.documentNumber,
  documentDate: row.documentDate,
  signedDate: row.signedDate,
  subject: row.subject,
  reason: row.reason,
  amount: { amount: row.amount, currency: row.currency },
  contractors: row.contractors.map((contractor) => ({ ...contractor })),
  owners: owners
    .map(ownerFromRow)
    .sort((left, right) => ownerKey(left).localeCompare(ownerKey(right))),
  externalUrl: row.externalUrl,
  sourceHash: row.sourceHash,
  adapterContractVersion: row.adapterContractVersion,
  firstFetchedAt: row.firstFetchedAt.toISOString(),
  lastSeenAt: row.lastSeenAt.toISOString(),
  lastImportRunId: row.lastImportRunId,
  isCurrent: row.isCurrent,
})

export const createDrizzleEDataSpendingRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  options: DrizzleEDataSpendingRepositoryOptions<
    Parameters<Parameters<typeof database.transaction>[0]>[0]
  >,
): EDataSpendingRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = typeof database | Transaction

  const serializableWrite = async <Result>(
    operation: (transaction: Transaction) => Promise<Result>,
  ): Promise<Result> => {
    const maximumAttempts = 3
    for (let attempt = 1; attempt <= maximumAttempts; attempt += 1) {
      try {
        return await database.transaction(operation, {
          isolationLevel: 'serializable',
        })
      } catch (error) {
        const code = postgresErrorCode(error)
        if (
          attempt === maximumAttempts ||
          code === null ||
          !retryablePostgresCodes.has(code)
        ) {
          throw error
        }
      }
    }
    throw new Error('E-data Spending transaction retry loop exited.')
  }

  const loadSeed = async (
    executor: Executor,
  ): Promise<EDataSpendingRepositorySeed> => {
    // A read-only repeatable-read snapshot keeps all list/facet projections
    // mutually consistent. Production scale can later move these aggregates
    // into SQL without changing the repository contract.
    const settingsRows = await executor.select().from(eDataSpendingSettings)
    const runRows = await executor
      .select()
      .from(eDataSpendingImportRuns)
      .orderBy(
        asc(eDataSpendingImportRuns.startedAt),
        asc(eDataSpendingImportRuns.id),
      )
    const checkpointRows = await executor
      .select()
      .from(eDataSpendingImportCheckpoints)
      .orderBy(
        asc(eDataSpendingImportCheckpoints.sourceKind),
        asc(eDataSpendingImportCheckpoints.ownerEdrpou),
      )
    const transactionRows = await executor
      .select()
      .from(eDataSpendingTransactions)
      .orderBy(asc(eDataSpendingTransactions.sourceId))
    const transactionOwnerRows = await executor
      .select()
      .from(eDataSpendingTransactionOwners)
      .orderBy(
        asc(eDataSpendingTransactionOwners.transactionId),
        asc(eDataSpendingTransactionOwners.kind),
        asc(eDataSpendingTransactionOwners.ownerId),
      )
    const contractRows = await executor
      .select()
      .from(eDataSpendingContracts)
      .orderBy(asc(eDataSpendingContracts.sourceId))
    const contractOwnerRows = await executor
      .select()
      .from(eDataSpendingContractOwners)
      .orderBy(
        asc(eDataSpendingContractOwners.contractId),
        asc(eDataSpendingContractOwners.kind),
        asc(eDataSpendingContractOwners.ownerId),
      )
    const rejectionRows = await executor
      .select()
      .from(eDataSpendingImportRejections)
      .orderBy(asc(eDataSpendingImportRejections.occurredAt))

    const settings = settingsRows[0]
    if (!settings || settingsRows.length !== 1) {
      throw new Error('E-data Spending requires exactly one settings row.')
    }
    const transactionOwners = new Map<string, TransactionOwnerRow[]>()
    for (const row of transactionOwnerRows) {
      const rows = transactionOwners.get(row.transactionId) ?? []
      rows.push(row)
      transactionOwners.set(row.transactionId, rows)
    }
    const contractOwners = new Map<string, ContractOwnerRow[]>()
    for (const row of contractOwnerRows) {
      const rows = contractOwners.get(row.contractId) ?? []
      rows.push(row)
      contractOwners.set(row.contractId, rows)
    }

    return {
      municipalityId: options.municipalityId,
      about: {
        document: settings.about,
        html: settings.aboutHtml,
        revision: settings.revision,
        updatedAt: settings.updatedAt.toISOString(),
      },
      transactions: transactionRows.map((row) =>
        transactionFromRow(row, transactionOwners.get(row.id) ?? []),
      ),
      contracts: contractRows.map((row) =>
        contractFromRow(row, contractOwners.get(row.id) ?? []),
      ),
      importRuns: runRows.map(runFromRow),
      checkpoints: checkpointRows.map((row) => ({
        sourceKind: row.sourceKind,
        ownerEdrpou: row.ownerEdrpou,
        adapterContractVersion: row.adapterContractVersion,
        scopeFingerprint: row.scopeFingerprint,
        continuationToken: row.continuationToken,
        updatedAt: row.updatedAt.toISOString(),
      })),
      rejections: rejectionRows.map((row) => ({
        id: row.id,
        importRunId: row.importRunId,
        sourceKind: row.sourceKind,
        sourceIdHash: row.sourceIdHash,
        reasonCode: row.reasonCode,
        occurredAt: row.occurredAt.toISOString(),
      })),
    }
  }

  const readRepository = async () =>
    createInMemoryEDataSpendingRepository(
      await database.transaction((transaction) => loadSeed(transaction), {
        isolationLevel: 'repeatable read',
        accessMode: 'read only',
      }),
    )

  const lockImport = async (
    transaction: Transaction,
    sourceKind: string,
  ): Promise<void> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`dosvit:e-data-spending:${sourceKind}`}))`,
    )
  }

  const findRun = async (
    executor: Executor,
    runId: string,
  ): Promise<ImportRunRow> => {
    const [row] = await executor
      .select()
      .from(eDataSpendingImportRuns)
      .where(eq(eDataSpendingImportRuns.id, runId))
      .limit(1)
    if (!row) throw new Error(`E-data Spending import run ${runId} is absent.`)
    return row
  }

  const beginImport = async (
    request: EDataSpendingImportRunRequest,
  ): Promise<EDataSpendingImportBeginResult> =>
    serializableWrite(async (transaction) => {
      await lockImport(transaction, request.sourceKind)
      const [existing] = await transaction
        .select()
        .from(eDataSpendingImportRuns)
        .where(
          eq(eDataSpendingImportRuns.idempotencyKey, request.idempotencyKey),
        )
        .limit(1)
      if (existing) {
        return { kind: 'existing', run: publicRun(runFromRow(existing)) }
      }
      const [running] = await transaction
        .select()
        .from(eDataSpendingImportRuns)
        .where(
          and(
            eq(eDataSpendingImportRuns.sourceKind, request.sourceKind),
            eq(eDataSpendingImportRuns.state, 'running'),
          ),
        )
        .limit(1)
      if (running) {
        return { kind: 'already-running', run: publicRun(runFromRow(running)) }
      }
      const [created] = await transaction
        .insert(eDataSpendingImportRuns)
        .values({
          id: request.id,
          idempotencyKey: request.idempotencyKey,
          sourceKind: request.sourceKind,
          trigger: request.trigger,
          scopeFingerprint: request.scopeFingerprint,
          state: 'running',
          startedAt: request.startedAt,
          finishedAt: null,
          fetched: 0,
          accepted: 0,
          updated: 0,
          unchanged: 0,
          rejected: 0,
          adapterContractVersion: request.adapterContractVersion,
          failureCode: null,
        })
        .returning()
      if (!created)
        throw new Error('E-data Spending import run was not created.')
      return { kind: 'started', run: publicRun(runFromRow(created)) }
    })

  const persistTransaction = async (
    transaction: Transaction,
    record: EDataSpendingTransactionRecord,
    seenAt: Date,
  ): Promise<'accepted' | 'updated' | 'unchanged'> => {
    const [existing] = await transaction
      .select()
      .from(eDataSpendingTransactions)
      .where(eq(eDataSpendingTransactions.sourceId, record.sourceId))
      .limit(1)
    const id = existing?.id ?? record.id
    const values = {
      id,
      sourceId: record.sourceId,
      documentNumber: record.documentNumber,
      documentDate: record.documentDate,
      transactionDate: new Date(record.transactionDate),
      paymentType: record.paymentType,
      sourceName: record.sourceName,
      amount: record.amount.amount,
      currency: record.amount.currency,
      payerEdrpou: record.payer.edrpou,
      payerName: record.payer.name,
      recipientEdrpou: record.recipient.edrpou,
      recipientName: record.recipient.name,
      paymentDetails: record.paymentDetails,
      additionalDetails: record.additionalDetails,
      externalUrl: record.externalUrl,
      sourceHash: record.sourceHash,
      adapterContractVersion: record.adapterContractVersion,
      firstFetchedAt:
        existing?.firstFetchedAt ?? new Date(record.firstFetchedAt),
      lastSeenAt: new Date(record.lastSeenAt),
      lastImportRunId: record.lastImportRunId,
      isCurrent: record.isCurrent,
    }
    if (existing) {
      await transaction
        .update(eDataSpendingTransactions)
        .set(values)
        .where(eq(eDataSpendingTransactions.id, id))
    } else {
      await transaction.insert(eDataSpendingTransactions).values(values)
    }
    const previousOwnerRows = existing
      ? await transaction
          .select()
          .from(eDataSpendingTransactionOwners)
          .where(eq(eDataSpendingTransactionOwners.transactionId, id))
      : []
    const firstObserved = new Map(
      previousOwnerRows.map((row) => [
        `${row.kind}:${row.ownerId}`,
        row.firstObservedAt,
      ]),
    )
    await transaction
      .delete(eDataSpendingTransactionOwners)
      .where(eq(eDataSpendingTransactionOwners.transactionId, id))
    await transaction.insert(eDataSpendingTransactionOwners).values(
      record.owners.map((owner) => ({
        transactionId: id,
        kind: owner.kind,
        ownerId: owner.id,
        edrpou: owner.edrpou,
        title: owner.title,
        publicPath: owner.publicPath,
        firstObservedAt: firstObserved.get(ownerKey(owner)) ?? seenAt,
        lastObservedAt: seenAt,
      })),
    )
    if (!existing) return 'accepted'
    return existing.sourceHash === record.sourceHash ? 'unchanged' : 'updated'
  }

  const persistContract = async (
    transaction: Transaction,
    record: EDataSpendingContractStoredRecord,
    seenAt: Date,
  ): Promise<'accepted' | 'updated' | 'unchanged'> => {
    const [existing] = await transaction
      .select()
      .from(eDataSpendingContracts)
      .where(eq(eDataSpendingContracts.sourceId, record.sourceId))
      .limit(1)
    const id = existing?.id ?? record.id
    const values = {
      id,
      sourceId: record.sourceId,
      disposerEdrpou: record.disposerEdrpou,
      documentNumber: record.documentNumber,
      documentDate: record.documentDate,
      signedDate: record.signedDate,
      subject: record.subject,
      reason: record.reason,
      amount: record.amount.amount,
      currency: record.amount.currency,
      contractors: record.contractors,
      externalUrl: record.externalUrl,
      sourceHash: record.sourceHash,
      adapterContractVersion: record.adapterContractVersion,
      firstFetchedAt:
        existing?.firstFetchedAt ?? new Date(record.firstFetchedAt),
      lastSeenAt: new Date(record.lastSeenAt),
      lastImportRunId: record.lastImportRunId,
      isCurrent: record.isCurrent,
    }
    if (existing) {
      await transaction
        .update(eDataSpendingContracts)
        .set(values)
        .where(eq(eDataSpendingContracts.id, id))
    } else {
      await transaction.insert(eDataSpendingContracts).values(values)
    }
    const previousOwnerRows = existing
      ? await transaction
          .select()
          .from(eDataSpendingContractOwners)
          .where(eq(eDataSpendingContractOwners.contractId, id))
      : []
    const firstObserved = new Map(
      previousOwnerRows.map((row) => [
        `${row.kind}:${row.ownerId}`,
        row.firstObservedAt,
      ]),
    )
    await transaction
      .delete(eDataSpendingContractOwners)
      .where(eq(eDataSpendingContractOwners.contractId, id))
    await transaction.insert(eDataSpendingContractOwners).values(
      record.owners.map((owner) => ({
        contractId: id,
        kind: owner.kind,
        ownerId: owner.id,
        edrpou: owner.edrpou,
        title: owner.title,
        publicPath: owner.publicPath,
        firstObservedAt: firstObserved.get(ownerKey(owner)) ?? seenAt,
        lastObservedAt: seenAt,
      })),
    )
    if (!existing) return 'accepted'
    return existing.sourceHash === record.sourceHash ? 'unchanged' : 'updated'
  }

  const commitImportPage = async (
    page: EDataSpendingImportPageCommit,
  ): Promise<void> =>
    serializableWrite(async (transaction) => {
      await lockImport(transaction, page.sourceKind)
      const run = await findRun(transaction, page.runId)
      if (
        run.state !== 'running' ||
        run.sourceKind !== page.sourceKind ||
        run.adapterContractVersion !== page.adapterContractVersion ||
        run.scopeFingerprint !== page.scopeFingerprint
      ) {
        throw new Error('E-data Spending page does not match its import run.')
      }
      const [committedCheckpoint] = await transaction
        .select()
        .from(eDataSpendingImportCheckpoints)
        .where(
          and(
            eq(eDataSpendingImportCheckpoints.sourceKind, page.sourceKind),
            eq(eDataSpendingImportCheckpoints.ownerEdrpou, page.ownerEdrpou),
            eq(
              eDataSpendingImportCheckpoints.adapterContractVersion,
              page.adapterContractVersion,
            ),
          ),
        )
        .limit(1)
      if (
        committedCheckpoint?.lastImportRunId === page.runId &&
        committedCheckpoint.scopeFingerprint === page.scopeFingerprint &&
        committedCheckpoint.continuationToken === page.continuationToken
      ) {
        return
      }
      const counters = { accepted: 0, updated: 0, unchanged: 0 }
      for (const record of page.records) {
        const result =
          page.sourceKind === 'transaction' && 'transactionDate' in record
            ? await persistTransaction(transaction, record, page.seenAt)
            : page.sourceKind === 'contract' && 'disposerEdrpou' in record
              ? await persistContract(transaction, record, page.seenAt)
              : null
        if (!result)
          throw new Error('E-data Spending page record kind mismatch.')
        counters[result] += 1
      }
      if (page.rejections.length > 0) {
        await transaction
          .insert(eDataSpendingImportRejections)
          .values(
            page.rejections.map((rejection) => ({
              id: rejection.id,
              importRunId: rejection.importRunId,
              sourceKind: rejection.sourceKind,
              sourceIdHash: rejection.sourceIdHash,
              reasonCode: rejection.reasonCode,
              occurredAt: new Date(rejection.occurredAt),
            })),
          )
          .onConflictDoNothing()
      }
      await transaction
        .update(eDataSpendingImportRuns)
        .set({
          fetched: sql`${eDataSpendingImportRuns.fetched} + ${page.fetched}`,
          accepted: sql`${eDataSpendingImportRuns.accepted} + ${counters.accepted}`,
          updated: sql`${eDataSpendingImportRuns.updated} + ${counters.updated}`,
          unchanged: sql`${eDataSpendingImportRuns.unchanged} + ${counters.unchanged}`,
          rejected: sql`${eDataSpendingImportRuns.rejected} + ${page.rejections.length}`,
        })
        .where(eq(eDataSpendingImportRuns.id, page.runId))
      await transaction
        .insert(eDataSpendingImportCheckpoints)
        .values({
          sourceKind: page.sourceKind,
          ownerEdrpou: page.ownerEdrpou,
          adapterContractVersion: page.adapterContractVersion,
          scopeFingerprint: page.scopeFingerprint,
          continuationToken: page.continuationToken,
          lastImportRunId: page.runId,
          updatedAt: page.seenAt,
        })
        .onConflictDoUpdate({
          target: [
            eDataSpendingImportCheckpoints.sourceKind,
            eDataSpendingImportCheckpoints.ownerEdrpou,
            eDataSpendingImportCheckpoints.adapterContractVersion,
          ],
          set: {
            scopeFingerprint: page.scopeFingerprint,
            continuationToken: page.continuationToken,
            lastImportRunId: page.runId,
            updatedAt: page.seenAt,
          },
        })
    })

  const finishImport = async (
    runId: string,
    state: 'succeeded' | 'failed',
    failureCode: string | null,
    finishedAt: Date,
  ): Promise<EDataSpendingImportRun> =>
    serializableWrite(async (transaction) => {
      const existing = await findRun(transaction, runId)
      await lockImport(transaction, existing.sourceKind)
      if (existing.state !== 'running') {
        throw new Error(`E-data Spending import run ${runId} is not running.`)
      }
      const [row] = await transaction
        .update(eDataSpendingImportRuns)
        .set({ state, failureCode, finishedAt })
        .where(eq(eDataSpendingImportRuns.id, runId))
        .returning()
      if (!row) throw new Error('E-data Spending import run disappeared.')
      return publicRun(runFromRow(row))
    })

  return {
    municipalityId: options.municipalityId,

    async listTransactions(input, policy) {
      return (await readRepository()).listTransactions(input, policy)
    },
    async transactionFacets() {
      return (await readRepository()).transactionFacets()
    },
    async listContracts(input, policy) {
      return (await readRepository()).listContracts(input, policy)
    },
    async contractFacets() {
      return (await readRepository()).contractFacets()
    },
    async getAbout() {
      return (await readRepository()).getAbout()
    },
    async adminOverview(policy) {
      return (await readRepository()).adminOverview(policy)
    },

    async updateAbout(expectedRevision, document, html, mutation) {
      return serializableWrite(async (transaction) => {
        await transaction.execute(
          sql`select pg_advisory_xact_lock(hashtext('dosvit:e-data-spending-about'))`,
        )
        const [row] = await transaction.select().from(eDataSpendingSettings)
        if (!row) throw new Error('E-data Spending settings are absent.')
        if (row.revision !== expectedRevision) {
          return { kind: 'revision-conflict' }
        }
        const revision = row.revision + 1
        await transaction
          .update(eDataSpendingSettings)
          .set({
            about: document,
            aboutHtml: html,
            revision,
            updatedAt: mutation.occurredAt,
          })
          .where(eq(eDataSpendingSettings.singleton, true))
        await options.createAuditWriter(transaction).append({
          featureKey: 'e-data-spending',
          action: 'e-data-spending.about.updated',
          actor: { kind: 'authenticated', ...mutation.actor },
          requestId: mutation.requestId,
          target: { type: 'e-data-spending-settings', id: 'singleton' },
          details: { previousRevision: row.revision, revision },
          occurredAt: mutation.occurredAt,
        })
        return {
          kind: 'saved',
          about: {
            document,
            html,
            revision,
            updatedAt: mutation.occurredAt.toISOString(),
          },
        }
      })
    },

    async findImportByIdempotencyKey(idempotencyKey) {
      const [row] = await database
        .select()
        .from(eDataSpendingImportRuns)
        .where(eq(eDataSpendingImportRuns.idempotencyKey, idempotencyKey))
        .limit(1)
      return row ? publicRun(runFromRow(row)) : null
    },

    beginImport,

    async getCheckpoint(sourceKind, ownerEdrpou, adapterContractVersion) {
      const [row] = await database
        .select()
        .from(eDataSpendingImportCheckpoints)
        .where(
          and(
            eq(eDataSpendingImportCheckpoints.sourceKind, sourceKind),
            eq(eDataSpendingImportCheckpoints.ownerEdrpou, ownerEdrpou),
            eq(
              eDataSpendingImportCheckpoints.adapterContractVersion,
              adapterContractVersion,
            ),
          ),
        )
        .limit(1)
      if (!row) return null
      return {
        sourceKind: row.sourceKind,
        ownerEdrpou: row.ownerEdrpou,
        adapterContractVersion: row.adapterContractVersion,
        scopeFingerprint: row.scopeFingerprint,
        continuationToken: row.continuationToken,
        updatedAt: row.updatedAt.toISOString(),
      } satisfies EDataSpendingCheckpoint
    },

    commitImportPage,
    completeImport: (runId, finishedAt) =>
      finishImport(runId, 'succeeded', null, finishedAt),
    failImport: (runId, failureCode, finishedAt) =>
      finishImport(runId, 'failed', failureCode, finishedAt),
  }
}
