import type {
  ProzorroImportRun,
  ProzorroTenderOwner,
} from '@dosvit/contracts/prozorro-tenders'
import { and, asc, eq, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { createInMemoryProzorroTendersRepository } from './in-memory-repository'
import type {
  ProzorroTenderRecord,
  ProzorroTendersRepositorySeed,
} from './model'
import type {
  InMemoryProzorroTendersRepository,
  ProzorroSettingsAuditWriter,
  ProzorroTendersRepository,
} from './repository'
import {
  prozorroTenderImportRuns,
  prozorroTenderOwners,
  prozorroTenderSettings,
  prozorroTenders,
} from './schema'

export type DrizzleProzorroTendersRepositoryOptions<Transaction> = {
  readonly municipalityId: string
  readonly createAuditWriter: (
    transaction: Transaction,
  ) => ProzorroSettingsAuditWriter
  readonly generateId?: () => string
}

type ImportRunRow = typeof prozorroTenderImportRuns.$inferSelect
type TenderRow = typeof prozorroTenders.$inferSelect
type OwnerRow = typeof prozorroTenderOwners.$inferSelect

const retryablePostgresCodes = new Set(['23505', '40001', '40P01'])

const postgresErrorCode = (error: unknown): string | null => {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null
  }
  return typeof error.code === 'string' ? error.code : null
}

const ownerKey = (owner: ProzorroTenderOwner): string =>
  `${owner.kind}:${owner.id}`

const ownerFromRow = (row: OwnerRow): ProzorroTenderOwner => ({
  kind: row.kind,
  id: row.ownerId,
  edrpou: row.edrpou,
  title: row.title,
  publicPath: row.publicPath,
})

const runFromRow = (row: ImportRunRow): ProzorroImportRun => ({
  id: row.id,
  idempotencyKey: row.idempotencyKey,
  state: row.state,
  startedAt: row.startedAt.toISOString(),
  finishedAt: row.finishedAt?.toISOString() ?? null,
  discovered: row.discovered,
  fetched: row.fetched,
  created: row.created,
  updated: row.updated,
  unchanged: row.unchanged,
  rejected: row.rejected,
  retired: row.retired,
  failureCode: row.failureCode,
})

const tenderFromRows = (
  row: TenderRow,
  ownerRows: readonly OwnerRow[],
): ProzorroTenderRecord => ({
  id: row.id,
  sourceId: row.sourceId,
  tenderId: row.tenderId,
  title: row.title,
  description: row.description,
  procuringEntityEdrpou: row.procuringEntityEdrpou,
  owners: ownerRows
    .map(ownerFromRow)
    .sort((left, right) => ownerKey(left).localeCompare(ownerKey(right))),
  status: row.status,
  statusGroup: row.statusGroup,
  procurementMethod: row.procurementMethod,
  procurementMethodType: row.procurementMethodType,
  numberOfBids: row.numberOfBids,
  publishedAt: row.publishedAt?.toISOString() ?? null,
  sourceModifiedAt: row.sourceModifiedAt.toISOString(),
  enquiryPeriod: {
    startAt: row.enquiryPeriodStartAt?.toISOString() ?? null,
    endAt: row.enquiryPeriodEndAt?.toISOString() ?? null,
  },
  tenderPeriod: {
    startAt: row.tenderPeriodStartAt?.toISOString() ?? null,
    endAt: row.tenderPeriodEndAt?.toISOString() ?? null,
  },
  value:
    row.valueAmount === null || row.valueCurrency === null
      ? null
      : {
          amount: row.valueAmount,
          currency: row.valueCurrency,
          valueAddedTaxIncluded: row.valueAddedTaxIncluded,
        },
  externalUrl: row.externalUrl,
  sourcePayloadSha256: row.sourcePayloadSha256,
  lastSeenImportRunId: row.lastSeenImportRunId,
  lastSeenAt: row.lastSeenAt.toISOString(),
  isCurrent: row.isCurrent,
})

const runValues = (run: ProzorroImportRun) => ({
  id: run.id,
  idempotencyKey: run.idempotencyKey,
  state: run.state,
  startedAt: new Date(run.startedAt),
  finishedAt: run.finishedAt ? new Date(run.finishedAt) : null,
  discovered: run.discovered,
  fetched: run.fetched,
  created: run.created,
  updated: run.updated,
  unchanged: run.unchanged,
  rejected: run.rejected,
  retired: run.retired,
  failureCode: run.failureCode,
})

const tenderValues = (tender: ProzorroTenderRecord) => ({
  id: tender.id,
  sourceId: tender.sourceId,
  tenderId: tender.tenderId,
  title: tender.title,
  description: tender.description,
  procuringEntityEdrpou: tender.procuringEntityEdrpou,
  status: tender.status,
  statusGroup: tender.statusGroup,
  procurementMethod: tender.procurementMethod,
  procurementMethodType: tender.procurementMethodType,
  numberOfBids: tender.numberOfBids,
  publishedAt: tender.publishedAt ? new Date(tender.publishedAt) : null,
  sourceModifiedAt: new Date(tender.sourceModifiedAt),
  enquiryPeriodStartAt: tender.enquiryPeriod.startAt
    ? new Date(tender.enquiryPeriod.startAt)
    : null,
  enquiryPeriodEndAt: tender.enquiryPeriod.endAt
    ? new Date(tender.enquiryPeriod.endAt)
    : null,
  tenderPeriodStartAt: tender.tenderPeriod.startAt
    ? new Date(tender.tenderPeriod.startAt)
    : null,
  tenderPeriodEndAt: tender.tenderPeriod.endAt
    ? new Date(tender.tenderPeriod.endAt)
    : null,
  valueAmount: tender.value?.amount ?? null,
  valueCurrency: tender.value?.currency ?? null,
  valueAddedTaxIncluded: tender.value?.valueAddedTaxIncluded ?? null,
  externalUrl: tender.externalUrl,
  sourcePayloadSha256: tender.sourcePayloadSha256,
  lastSeenImportRunId: tender.lastSeenImportRunId,
  lastSeenAt: new Date(tender.lastSeenAt),
  isCurrent: tender.isCurrent,
})

export const createDrizzleProzorroTendersRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  options: DrizzleProzorroTendersRepositoryOptions<
    Parameters<Parameters<typeof database.transaction>[0]>[0]
  >,
): ProzorroTendersRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = typeof database | Transaction

  const loadSeed = async (
    executor: Executor,
  ): Promise<ProzorroTendersRepositorySeed> => {
    // node-postgres transactions own one client, so reads stay sequential.
    const settingsRows = await executor
      .select()
      .from(prozorroTenderSettings)
      .orderBy(asc(prozorroTenderSettings.singleton))
    const runRows = await executor
      .select()
      .from(prozorroTenderImportRuns)
      .orderBy(
        asc(prozorroTenderImportRuns.startedAt),
        asc(prozorroTenderImportRuns.id),
      )
    const tenderRows = await executor
      .select()
      .from(prozorroTenders)
      .orderBy(asc(prozorroTenders.sourceId))
    const ownerRows = await executor
      .select()
      .from(prozorroTenderOwners)
      .orderBy(
        asc(prozorroTenderOwners.tenderId),
        asc(prozorroTenderOwners.kind),
        asc(prozorroTenderOwners.ownerId),
      )

    const settings = settingsRows[0]
    if (!settings || settingsRows.length !== 1) {
      throw new Error('Prozorro Tenders requires exactly one settings row.')
    }
    const ownersByTender = new Map<string, OwnerRow[]>()
    for (const row of ownerRows) {
      const rows = ownersByTender.get(row.tenderId) ?? []
      rows.push(row)
      ownersByTender.set(row.tenderId, rows)
    }

    return {
      municipalityId: options.municipalityId,
      settings: {
        relatedDocumentsTagId: settings.relatedDocumentsTagId,
        revision: settings.revision,
      },
      tenders: tenderRows.map((row) =>
        tenderFromRows(row, ownersByTender.get(row.id) ?? []),
      ),
      importRuns: runRows.map(runFromRow),
    }
  }

  const createAggregate = (seed: ProzorroTendersRepositorySeed) =>
    createInMemoryProzorroTendersRepository(seed, {
      ...(options.generateId ? { createId: options.generateId } : {}),
    })

  const readRepository = async (): Promise<InMemoryProzorroTendersRepository> =>
    createAggregate(
      await database.transaction((transaction) => loadSeed(transaction), {
        isolationLevel: 'repeatable read',
        accessMode: 'read only',
      }),
    )

  const lockedRepository = async (
    transaction: Transaction,
  ): Promise<{
    readonly before: ProzorroTendersRepositorySeed
    readonly repository: InMemoryProzorroTendersRepository
  }> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:prozorro-tenders-write'))`,
    )
    await transaction
      .update(prozorroTenderSettings)
      .set({ revision: sql`${prozorroTenderSettings.revision}` })
      .where(eq(prozorroTenderSettings.singleton, true))
    const before = await loadSeed(transaction)
    return { before, repository: createAggregate(before) }
  }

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
    throw new Error(
      'Prozorro Tenders transaction retry loop exited unexpectedly.',
    )
  }

  const persistRun = async (
    transaction: Transaction,
    run: ProzorroImportRun,
    exists: boolean,
  ): Promise<void> => {
    const values = runValues(run)
    if (!exists) {
      await transaction.insert(prozorroTenderImportRuns).values(values)
      return
    }
    await transaction
      .update(prozorroTenderImportRuns)
      .set({
        state: values.state,
        finishedAt: values.finishedAt,
        discovered: values.discovered,
        fetched: values.fetched,
        created: values.created,
        updated: values.updated,
        unchanged: values.unchanged,
        rejected: values.rejected,
        retired: values.retired,
        failureCode: values.failureCode,
      })
      .where(eq(prozorroTenderImportRuns.id, run.id))
  }

  const persistTender = async (
    transaction: Transaction,
    tender: ProzorroTenderRecord,
    exists: boolean,
  ): Promise<void> => {
    const values = tenderValues(tender)
    if (exists) {
      await transaction
        .update(prozorroTenders)
        .set({
          tenderId: values.tenderId,
          title: values.title,
          description: values.description,
          procuringEntityEdrpou: values.procuringEntityEdrpou,
          status: values.status,
          statusGroup: values.statusGroup,
          procurementMethod: values.procurementMethod,
          procurementMethodType: values.procurementMethodType,
          numberOfBids: values.numberOfBids,
          publishedAt: values.publishedAt,
          sourceModifiedAt: values.sourceModifiedAt,
          enquiryPeriodStartAt: values.enquiryPeriodStartAt,
          enquiryPeriodEndAt: values.enquiryPeriodEndAt,
          tenderPeriodStartAt: values.tenderPeriodStartAt,
          tenderPeriodEndAt: values.tenderPeriodEndAt,
          valueAmount: values.valueAmount,
          valueCurrency: values.valueCurrency,
          valueAddedTaxIncluded: values.valueAddedTaxIncluded,
          externalUrl: values.externalUrl,
          sourcePayloadSha256: values.sourcePayloadSha256,
          lastSeenImportRunId: values.lastSeenImportRunId,
          lastSeenAt: values.lastSeenAt,
          isCurrent: values.isCurrent,
        })
        .where(eq(prozorroTenders.id, tender.id))
    } else {
      await transaction.insert(prozorroTenders).values(values)
    }
    await transaction
      .delete(prozorroTenderOwners)
      .where(eq(prozorroTenderOwners.tenderId, tender.id))
    if (tender.owners.length > 0) {
      await transaction.insert(prozorroTenderOwners).values(
        tender.owners.map((owner) => ({
          tenderId: tender.id,
          kind: owner.kind,
          ownerId: owner.id,
          edrpou: owner.edrpou,
          title: owner.title,
          publicPath: owner.publicPath,
        })),
      )
    }
  }

  const persistChangedTenders = async (
    transaction: Transaction,
    before: readonly ProzorroTenderRecord[],
    after: readonly ProzorroTenderRecord[],
  ): Promise<void> => {
    const beforeBySourceId = new Map(
      before.map((tender) => [tender.sourceId, tender]),
    )
    for (const tender of after) {
      const previous = beforeBySourceId.get(tender.sourceId)
      if (previous && JSON.stringify(previous) === JSON.stringify(tender)) {
        continue
      }
      await persistTender(transaction, tender, previous !== undefined)
    }
  }

  const importMutation = async <Result>(
    operation: (
      repository: InMemoryProzorroTendersRepository,
    ) => Promise<Result>,
  ): Promise<Result> =>
    serializableWrite(async (transaction) => {
      const { before, repository } = await lockedRepository(transaction)
      const result = await operation(repository)
      const afterRuns = repository.listImportRuns()
      const beforeRuns = new Map(before.importRuns.map((run) => [run.id, run]))
      for (const run of afterRuns) {
        const previous = beforeRuns.get(run.id)
        if (!previous || JSON.stringify(previous) !== JSON.stringify(run)) {
          await persistRun(transaction, run, previous !== undefined)
        }
      }
      await persistChangedTenders(
        transaction,
        before.tenders,
        repository.listAllTenderRecords(),
      )
      return result
    })

  return {
    municipalityId: options.municipalityId,

    async listPublic(input) {
      return (await readRepository()).listPublic(input)
    },

    async publicFacets() {
      return (await readRepository()).publicFacets()
    },

    async publicStatistics(input) {
      return (await readRepository()).publicStatistics(input)
    },

    async adminOverview() {
      return (await readRepository()).adminOverview()
    },

    async updateSettings(expectedRevision, relatedDocumentsTagId, mutation) {
      return serializableWrite(async (transaction) => {
        const { repository } = await lockedRepository(transaction)
        const result = await repository.updateSettings(
          expectedRevision,
          relatedDocumentsTagId,
          mutation,
        )
        if (result.kind === 'revision-conflict') {
          return result
        }
        const events = repository.listSettingsAuditEvents()
        const event = events[0]
        if (!event || events.length !== 1) {
          throw new Error(
            'A successful Prozorro Tenders settings mutation must emit exactly one audit event.',
          )
        }
        await options.createAuditWriter(transaction).append(event)
        await transaction
          .update(prozorroTenderSettings)
          .set({
            relatedDocumentsTagId: result.settings.relatedDocumentsTagId,
            revision: result.settings.revision,
            updatedAt: mutation.occurredAt,
          })
          .where(
            and(
              eq(prozorroTenderSettings.singleton, true),
              eq(prozorroTenderSettings.revision, expectedRevision),
            ),
          )
        return result
      })
    },

    async beginImport(request) {
      return importMutation((repository) => repository.beginImport(request))
    },

    async listCurrentSourceIds() {
      return (await readRepository()).listCurrentSourceIds()
    },

    async noteDiscovered(runId, count) {
      await importMutation((repository) =>
        repository.noteDiscovered(runId, count),
      )
    },

    async noteRejected(runId, count, fetched) {
      await importMutation((repository) =>
        repository.noteRejected(runId, count, fetched),
      )
    },

    async retireImportedTender(sourceId, mutation) {
      return importMutation((repository) =>
        repository.retireImportedTender(sourceId, mutation),
      )
    },

    async upsertImportedTender(imported, mutation) {
      return importMutation((repository) =>
        repository.upsertImportedTender(imported, mutation),
      )
    },

    async completeImport(runId, activeOwners, finishedAt, mode) {
      return importMutation((repository) =>
        repository.completeImport(runId, activeOwners, finishedAt, mode),
      )
    },

    async failImport(runId, failureCode, finishedAt) {
      return importMutation((repository) =>
        repository.failImport(runId, failureCode, finishedAt),
      )
    },
  }
}
