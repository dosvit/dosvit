import type { EDataSpendingTestFixture } from '@dosvit/e-data-spending/server'

import { assertCanonicalRows } from './seed-verification'
import type {
  eDataSpendingContractOwners,
  eDataSpendingContracts,
  eDataSpendingImportCheckpoints,
  eDataSpendingImportRejections,
  eDataSpendingImportRuns,
  eDataSpendingSettings,
  eDataSpendingTransactionOwners,
  eDataSpendingTransactions,
} from './tenant/schema'

type SelectRow<Table extends { readonly $inferSelect: unknown }> =
  Table['$inferSelect']

export type EDataSpendingSeedRows = {
  readonly settings: readonly SelectRow<typeof eDataSpendingSettings>[]
  readonly importRuns: readonly SelectRow<typeof eDataSpendingImportRuns>[]
  readonly checkpoints: readonly SelectRow<
    typeof eDataSpendingImportCheckpoints
  >[]
  readonly transactions: readonly SelectRow<typeof eDataSpendingTransactions>[]
  readonly transactionOwners: readonly SelectRow<
    typeof eDataSpendingTransactionOwners
  >[]
  readonly contracts: readonly SelectRow<typeof eDataSpendingContracts>[]
  readonly contractOwners: readonly SelectRow<
    typeof eDataSpendingContractOwners
  >[]
  readonly rejections: readonly SelectRow<
    typeof eDataSpendingImportRejections
  >[]
}

const assertRowsMatch = (
  table: string,
  actual: readonly Readonly<Record<string, unknown>>[],
  expected: readonly Readonly<Record<string, unknown>>[],
): void => assertCanonicalRows('E-data Spending', table, actual, expected)

export const assertEDataSpendingSeed = (input: {
  readonly fixture: EDataSpendingTestFixture
  readonly rows: EDataSpendingSeedRows
  readonly seededAt: Date
}): void => {
  const { fixture, rows, seededAt } = input
  const timestamp = seededAt.toISOString()
  assertRowsMatch('settings', rows.settings, [
    {
      singleton: true,
      about: fixture.about.document,
      aboutHtml: fixture.about.html,
      revision: fixture.about.revision,
      createdAt: timestamp,
      updatedAt: fixture.about.updatedAt,
    },
  ])
  assertRowsMatch(
    'import runs',
    rows.importRuns,
    fixture.importRuns.map((run) => ({ ...run })),
  )
  assertRowsMatch(
    'checkpoints',
    rows.checkpoints,
    fixture.checkpoints.map((checkpoint) => ({
      ...checkpoint,
      lastImportRunId:
        checkpoint.sourceKind === 'transaction'
          ? fixture.ids.transactionRun
          : fixture.ids.contractRun,
    })),
  )
  assertRowsMatch(
    'transactions',
    rows.transactions,
    fixture.transactions.map((record) => ({
      id: record.id,
      sourceId: record.sourceId,
      documentNumber: record.documentNumber,
      documentDate: record.documentDate,
      transactionDate: record.transactionDate,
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
      firstFetchedAt: record.firstFetchedAt,
      lastSeenAt: record.lastSeenAt,
      lastImportRunId: record.lastImportRunId,
      isCurrent: record.isCurrent,
    })),
  )
  assertRowsMatch(
    'transaction owners',
    rows.transactionOwners,
    fixture.transactions.flatMap((record) =>
      record.owners.map((owner) => ({
        transactionId: record.id,
        kind: owner.kind,
        ownerId: owner.id,
        edrpou: owner.edrpou,
        title: owner.title,
        publicPath: owner.publicPath,
        firstObservedAt: timestamp,
        lastObservedAt: timestamp,
      })),
    ),
  )
  assertRowsMatch(
    'contracts',
    rows.contracts,
    fixture.contracts.map((record) => ({
      id: record.id,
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
      firstFetchedAt: record.firstFetchedAt,
      lastSeenAt: record.lastSeenAt,
      lastImportRunId: record.lastImportRunId,
      isCurrent: record.isCurrent,
    })),
  )
  assertRowsMatch(
    'contract owners',
    rows.contractOwners,
    fixture.contracts.flatMap((record) =>
      record.owners.map((owner) => ({
        contractId: record.id,
        kind: owner.kind,
        ownerId: owner.id,
        edrpou: owner.edrpou,
        title: owner.title,
        publicPath: owner.publicPath,
        firstObservedAt: timestamp,
        lastObservedAt: timestamp,
      })),
    ),
  )
  assertRowsMatch('rejections', rows.rejections, fixture.rejections ?? [])
}
