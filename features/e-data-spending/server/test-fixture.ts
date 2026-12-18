import type {
  EDataSpendingImportRun,
  EDataSpendingOwner,
} from '@dosvit/contracts/e-data-spending'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import { sanitizeRichText } from '@dosvit/rich-text'

import type {
  EDataSpendingContractStoredRecord,
  EDataSpendingImportRunRecord,
  EDataSpendingTestFixture,
  EDataSpendingTransactionRecord,
} from './model'

type FixtureConfiguration = {
  readonly prefix: string
  readonly token: string
  readonly scenario: EDataSpendingTestFixture['scenario']
  readonly featureEnabled: boolean
  readonly communityOwnerId: string
  readonly enterpriseOwnerId: string
}

const configurations = {
  '00000000-0000-4000-8000-000000000001': {
    prefix: '71000000',
    token: 'test-hromada',
    scenario: 'rich',
    featureEnabled: true,
    communityOwnerId: '21000000-0000-4000-8000-000000000003',
    enterpriseOwnerId: '30000000-0000-4000-8000-000000000011',
  },
  '00000000-0000-4000-8000-000000000101': {
    prefix: '72000000',
    token: 'veselka',
    scenario: 'sparse',
    featureEnabled: true,
    communityOwnerId: '22000000-0000-4000-8000-000000000003',
    enterpriseOwnerId: '30000000-0000-4000-8000-000000000111',
  },
  '00000000-0000-4000-8000-000000000201': {
    prefix: '73000000',
    token: 'obrii',
    scenario: 'disabled-retained',
    featureEnabled: false,
    communityOwnerId: '23000000-0000-4000-8000-000000000003',
    enterpriseOwnerId: '30000000-0000-4000-8000-000000000211',
  },
} as const satisfies Readonly<Record<string, FixtureConfiguration>>

const fixtureId = (prefix: string, suffix: number): string =>
  `${prefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

const document = (text: string): TiptapDocument => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
})

const run = (input: {
  readonly id: string
  readonly sourceKind: EDataSpendingImportRun['sourceKind']
  readonly token: string
  readonly timestamp: string
  readonly accepted: number
}): EDataSpendingImportRunRecord => ({
  id: input.id,
  idempotencyKey: `fixture:${input.token}:${input.sourceKind}:2026-01-01`,
  sourceKind: input.sourceKind,
  trigger: 'fixture',
  scopeFingerprint:
    input.sourceKind === 'transaction' ? 'a'.repeat(64) : 'b'.repeat(64),
  state: 'succeeded',
  startedAt: input.timestamp,
  finishedAt: input.timestamp,
  fetched: input.accepted,
  accepted: input.accepted,
  updated: 0,
  unchanged: 0,
  rejected: 0,
  adapterContractVersion: 'fictional-spending-v1',
  failureCode: null,
})

const transaction = (input: {
  readonly id: string
  readonly sourceId: string
  readonly owner: EDataSpendingOwner
  readonly secondOwner?: EDataSpendingOwner
  readonly runId: string
  readonly timestamp: string
  readonly amount: string
  readonly currency: string
  readonly current: boolean
  readonly old?: boolean
}): EDataSpendingTransactionRecord => ({
  id: input.id,
  sourceId: input.sourceId,
  documentNumber: input.old ? null : 'ВИГАДАНИЙ-ТР-1',
  documentDate: input.old ? null : '2025-12-20',
  transactionDate: input.old
    ? '2018-05-01T10:00:00.000Z'
    : '2025-12-22T10:00:00.000Z',
  paymentType: null,
  sourceName: 'Вигадане казначейство',
  amount: { amount: input.amount, currency: input.currency },
  payer: { edrpou: '00000000', name: input.owner.title },
  recipient: {
    edrpou: input.old ? '00000999' : '00000001',
    name: input.old ? 'Архівний вигаданий отримувач' : 'Вигаданий отримувач',
  },
  paymentDetails: 'Повністю вигадане призначення платежу для тестів.',
  additionalDetails: null,
  owners: input.secondOwner ? [input.owner, input.secondOwner] : [input.owner],
  externalUrl: null,
  sourceHash: (input.old ? 'd' : 'c').repeat(64),
  adapterContractVersion: 'fictional-spending-v1',
  firstFetchedAt: input.timestamp,
  lastSeenAt: input.timestamp,
  lastImportRunId: input.runId,
  isCurrent: input.current,
})

const contract = (input: {
  readonly id: string
  readonly sourceId: string
  readonly owner: EDataSpendingOwner
  readonly secondOwner?: EDataSpendingOwner
  readonly runId: string
  readonly timestamp: string
  readonly amount: string
  readonly currency: string
  readonly current: boolean
}): EDataSpendingContractStoredRecord => ({
  id: input.id,
  sourceId: input.sourceId,
  disposerEdrpou: input.owner.edrpou,
  documentNumber: 'ВИГАДАНИЙ-ДГ-1',
  documentDate: '2025-12-10',
  signedDate: '2025-12-11',
  subject: 'Повністю вигаданий договір для повторюваних тестів.',
  reason: null,
  amount: { amount: input.amount, currency: input.currency },
  contractors: [
    {
      displayName: 'Вигаданий постачальник',
      publishedIdentifier: null,
      sourceType: 'hidden-test-party',
    },
  ],
  owners: input.secondOwner ? [input.owner, input.secondOwner] : [input.owner],
  externalUrl: null,
  sourceHash: 'e'.repeat(64),
  adapterContractVersion: 'fictional-spending-v1',
  firstFetchedAt: input.timestamp,
  lastSeenAt: input.timestamp,
  lastImportRunId: input.runId,
  isCurrent: input.current,
})

export const createEDataSpendingTestFixture = (
  municipalityId: string,
  municipalityName: string,
  seededAt: Date,
): EDataSpendingTestFixture => {
  const configuration =
    configurations[municipalityId as keyof typeof configurations]
  if (!configuration) {
    throw new Error(
      `No E-data Spending test fixture exists for ${municipalityId}`,
    )
  }
  const id = (suffix: number): string => fixtureId(configuration.prefix, suffix)
  const timestamp = seededAt.toISOString()
  const communityOwner: EDataSpendingOwner = {
    kind: 'community-structure',
    id: configuration.communityOwnerId,
    edrpou: '00000000',
    title: `Вигаданий підрозділ · ${municipalityName}`,
    publicPath: '/cc-structure/unit/viddil-testovykh-posluh',
  }
  const enterpriseOwner: EDataSpendingOwner = {
    kind: 'enterprise',
    id: configuration.enterpriseOwnerId,
    edrpou: '00000000',
    title: `Вигадане підприємство · ${municipalityName}`,
    publicPath: `/enterprises-registry/testove-pidpryiemstvo-${configuration.token}`,
  }
  const transactionRun = run({
    id: id(90),
    sourceKind: 'transaction',
    token: configuration.token,
    timestamp,
    accepted: configuration.scenario === 'sparse' ? 0 : 2,
  })
  const contractRun = run({
    id: id(91),
    sourceKind: 'contract',
    token: configuration.token,
    timestamp,
    accepted: configuration.scenario === 'sparse' ? 0 : 1,
  })
  const mainTransaction = transaction({
    id: id(1),
    sourceId: `fictional-${configuration.token}-transaction`,
    owner: communityOwner,
    ...(configuration.scenario === 'rich'
      ? { secondOwner: enterpriseOwner }
      : {}),
    runId: transactionRun.id,
    timestamp,
    amount: '9007199254740993.01',
    currency: 'UAH',
    current: true,
  })
  const retainedTransaction = transaction({
    id: id(2),
    sourceId: `fictional-${configuration.token}-historical`,
    owner: communityOwner,
    runId: transactionRun.id,
    timestamp,
    amount: '10.25',
    currency: 'USD',
    current: false,
    old: true,
  })
  const mainContract = contract({
    id: id(3),
    sourceId: `fictional-${configuration.token}-contract`,
    owner: communityOwner,
    ...(configuration.scenario === 'rich'
      ? { secondOwner: enterpriseOwner }
      : {}),
    runId: contractRun.id,
    timestamp,
    amount: '12345678901234567890.12',
    currency: configuration.scenario === 'rich' ? 'USD' : 'UAH',
    current: true,
  })
  const about = sanitizeRichText(
    document(
      configuration.scenario === 'sparse'
        ? ''
        : `Вигадана довідка про публічні кошти · ${municipalityName}`,
    ),
  )
  const hasData = configuration.scenario !== 'sparse'

  return {
    municipalityId,
    featureEnabled: configuration.featureEnabled,
    scenario: configuration.scenario,
    about: {
      document: about.document,
      html: about.html,
      revision: configuration.scenario === 'rich' ? 1 : 0,
      updatedAt: timestamp,
    },
    transactions: hasData
      ? configuration.scenario === 'rich'
        ? [mainTransaction, retainedTransaction]
        : [mainTransaction]
      : [],
    contracts: hasData ? [mainContract] : [],
    importRuns: [transactionRun, contractRun],
    checkpoints: [
      {
        sourceKind: 'transaction',
        ownerEdrpou: '00000000',
        adapterContractVersion: 'fictional-spending-v1',
        scopeFingerprint: transactionRun.scopeFingerprint,
        continuationToken: null,
        updatedAt: timestamp,
      },
      {
        sourceKind: 'contract',
        ownerEdrpou: '00000000',
        adapterContractVersion: 'fictional-spending-v1',
        scopeFingerprint: contractRun.scopeFingerprint,
        continuationToken: null,
        updatedAt: timestamp,
      },
    ],
    ids: {
      transaction: mainTransaction.id,
      contract: mainContract.id,
      retainedTransaction: retainedTransaction.id,
      sharedOwner: communityOwner.id,
      transactionRun: transactionRun.id,
      contractRun: contractRun.id,
    },
  }
}
