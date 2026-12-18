import type {
  ProzorroImportRun,
  ProzorroTenderOwner,
} from '@dosvit/contracts/prozorro-tenders'

import type { ProzorroTenderRecord, ProzorroTendersTestFixture } from './model'
import { classifyProzorroTenderStatus } from './status-policy'

type FixtureConfiguration = {
  readonly prefix: string
  readonly token: string
  readonly featureEnabled: boolean
  readonly scenario: ProzorroTendersTestFixture['scenario']
  readonly ownerId: string
  readonly ownerKind: ProzorroTenderOwner['kind']
  readonly ownerPublicPath: string
  readonly edrpou: string
}

const configurations = {
  '00000000-0000-4000-8000-000000000001': {
    prefix: '97000000',
    token: 'test-hromada',
    featureEnabled: true,
    scenario: 'rich',
    ownerId: '21000000-0000-4000-8000-000000000003',
    ownerKind: 'community-structure',
    ownerPublicPath: '/cc-structure/unit/viddil-testovykh-posluh',
    edrpou: '00000001',
  },
  '00000000-0000-4000-8000-000000000101': {
    prefix: '98000000',
    token: 'veselka',
    featureEnabled: true,
    scenario: 'sparse',
    ownerId: '30000000-0000-4000-8000-000000000111',
    ownerKind: 'enterprise',
    ownerPublicPath: '/enterprises-registry/testove-pidpryiemstvo-veselka',
    edrpou: '00000101',
  },
  '00000000-0000-4000-8000-000000000201': {
    prefix: '99000000',
    token: 'obrii',
    featureEnabled: false,
    scenario: 'disabled-retained',
    ownerId: '23000000-0000-4000-8000-000000000003',
    ownerKind: 'community-structure',
    ownerPublicPath: '/cc-structure/unit/viddil-testovykh-posluh',
    edrpou: '00000201',
  },
} as const satisfies Readonly<Record<string, FixtureConfiguration>>

const fixtureId = (prefix: string, suffix: number): string =>
  `${prefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

const payloadHash = (character: string): string => character.repeat(64)

const record = (input: {
  readonly id: string
  readonly sourceId: string
  readonly tenderId: string
  readonly title: string
  readonly status: string
  readonly owner: ProzorroTenderOwner
  readonly value: string | null
  readonly currency?: string
  readonly runId: string
  readonly timestamp: string
  readonly isCurrent: boolean
  readonly sparse?: boolean
  readonly hashCharacter: string
}): ProzorroTenderRecord => ({
  id: input.id,
  sourceId: input.sourceId,
  tenderId: input.tenderId,
  title: input.title,
  description: input.sparse
    ? null
    : 'Повністю вигадана закупівля для повторюваного тестового набору.',
  procuringEntityEdrpou: input.owner.edrpou,
  owners: [input.owner],
  status: input.status,
  statusGroup: classifyProzorroTenderStatus(input.status),
  procurementMethod: input.sparse ? 'limited' : 'open',
  procurementMethodType: input.sparse ? 'reporting' : 'aboveThresholdUA',
  numberOfBids: input.sparse ? null : 3,
  publishedAt: input.sparse ? null : '2025-12-01T09:00:00.000Z',
  sourceModifiedAt: input.timestamp,
  enquiryPeriod: input.sparse
    ? { startAt: null, endAt: null }
    : {
        startAt: '2025-12-01T09:00:00.000Z',
        endAt: '2025-12-10T09:00:00.000Z',
      },
  tenderPeriod: input.sparse
    ? { startAt: null, endAt: null }
    : {
        startAt: '2025-12-11T09:00:00.000Z',
        endAt: '2025-12-20T09:00:00.000Z',
      },
  value:
    input.value === null
      ? null
      : {
          amount: input.value,
          currency: input.currency ?? 'UAH',
          valueAddedTaxIncluded: true,
        },
  externalUrl: `https://prozorro.example.test/tenders/${input.tenderId}`,
  sourcePayloadSha256: payloadHash(input.hashCharacter),
  lastSeenImportRunId: input.runId,
  lastSeenAt: input.timestamp,
  isCurrent: input.isCurrent,
})

export const createProzorroTendersTestFixture = (
  municipalityId: string,
  municipalityName: string,
  seededAt: Date,
): ProzorroTendersTestFixture => {
  const configuration =
    configurations[municipalityId as keyof typeof configurations]
  if (!configuration) {
    throw new Error(
      `No Prozorro Tenders test fixture is defined for ${municipalityId}`,
    )
  }
  const id = (suffix: number): string => fixtureId(configuration.prefix, suffix)
  const timestamp = seededAt.toISOString()
  const owner: ProzorroTenderOwner = {
    kind: configuration.ownerKind,
    id: configuration.ownerId,
    edrpou: configuration.edrpou,
    title: `Вигаданий замовник · ${municipalityName}`,
    publicPath: configuration.ownerPublicPath,
  }
  const lastImport: ProzorroImportRun = {
    id: id(90),
    idempotencyKey: `fixture:${configuration.token}:2026-01-01`,
    state: 'succeeded',
    startedAt: timestamp,
    finishedAt: timestamp,
    discovered: configuration.scenario === 'rich' ? 3 : 1,
    fetched: configuration.scenario === 'rich' ? 3 : 1,
    created: configuration.scenario === 'rich' ? 3 : 1,
    updated: 0,
    unchanged: 0,
    rejected: 0,
    retired: 0,
    failureCode: null,
  }
  const previousImport: ProzorroImportRun = {
    ...lastImport,
    id: id(89),
    idempotencyKey: `fixture:${configuration.token}:2025-01-01`,
    startedAt: '2025-01-01T00:00:00.000Z',
    finishedAt: '2025-01-01T00:00:00.000Z',
    discovered: 1,
    fetched: 1,
    created: 1,
  }
  const active = record({
    id: id(1),
    sourceId: `fictional-${configuration.token}-active`,
    tenderId: `UA-TEST-${configuration.prefix}-A`,
    title: `Тестова закупівля освітлення · ${municipalityName}`,
    status: 'active.tendering',
    owner,
    value: configuration.scenario === 'sparse' ? null : '125000.50',
    runId: lastImport.id,
    timestamp,
    isCurrent: true,
    sparse: configuration.scenario === 'sparse',
    hashCharacter: 'a',
  })
  const completed = record({
    id: id(2),
    sourceId: `fictional-${configuration.token}-complete`,
    tenderId: `UA-TEST-${configuration.prefix}-C`,
    title: `Завершена тестова закупівля меблів · ${municipalityName}`,
    status: 'complete',
    owner,
    value: '250000.25',
    runId: lastImport.id,
    timestamp,
    isCurrent: true,
    hashCharacter: 'b',
  })
  const retained = record({
    id: id(3),
    sourceId: `fictional-${configuration.token}-retained`,
    tenderId: `UA-TEST-${configuration.prefix}-R`,
    title: `Збережена історична закупівля · ${municipalityName}`,
    status: 'cancelled',
    owner,
    value: '5000',
    runId: previousImport.id,
    timestamp: '2025-01-01T00:00:00.000Z',
    isCurrent: false,
    hashCharacter: 'c',
  })
  const tenders =
    configuration.scenario === 'rich'
      ? [active, completed, retained]
      : configuration.scenario === 'sparse'
        ? [active]
        : [active, retained]

  return {
    municipalityId,
    featureEnabled: configuration.featureEnabled,
    scenario: configuration.scenario,
    settings: {
      relatedDocumentsTagId:
        configuration.scenario === 'rich'
          ? '61000000-0000-4000-8000-000000000041'
          : null,
      revision: configuration.scenario === 'rich' ? 1 : 0,
    },
    tenders,
    importRuns: [previousImport, lastImport],
    ids: {
      activeTender: active.id,
      completedTender: completed.id,
      retainedTender: retained.id,
      owner: owner.id,
      lastImport: lastImport.id,
    },
  }
}
