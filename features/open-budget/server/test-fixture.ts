import type {
  OpenBudgetClassifier,
  OpenBudgetPeriod,
} from '@dosvit/contracts/open-budget'
import { deterministicTestObjectSha256 } from '@dosvit/stored-objects/test-fixture-content'

import type { OpenBudgetTestFixture } from './model'

type FixtureConfiguration = {
  readonly prefix: string
  readonly token: string
  readonly featureEnabled: boolean
  readonly scenario: OpenBudgetTestFixture['scenario']
}

const configurations = {
  '00000000-0000-4000-8000-000000000001': {
    prefix: '77000000',
    token: 'test-hromada',
    featureEnabled: true,
    scenario: 'rich',
  },
  '00000000-0000-4000-8000-000000000101': {
    prefix: '78000000',
    token: 'veselka',
    featureEnabled: true,
    scenario: 'sparse',
  },
  '00000000-0000-4000-8000-000000000201': {
    prefix: '79000000',
    token: 'obrii',
    featureEnabled: false,
    scenario: 'disabled-retained',
  },
} as const satisfies Readonly<Record<string, FixtureConfiguration>>

const fixtureId = (prefix: string, suffix: number): string =>
  `${prefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

export const createOpenBudgetTestFixture = (
  municipalityId: string,
  municipalityName: string,
  seededAt: Date,
): OpenBudgetTestFixture => {
  const configuration =
    configurations[municipalityId as keyof typeof configurations]
  if (!configuration) {
    throw new Error(
      `No Open Budget test fixture is defined for ${municipalityId}`,
    )
  }
  const id = (suffix: number): string => fixtureId(configuration.prefix, suffix)
  const timestamp = seededAt.toISOString()
  const firstPeriod: OpenBudgetPeriod = {
    id: id(1),
    year: 2025,
    quarter: configuration.scenario === 'disabled-retained' ? 2 : 3,
    revision: configuration.scenario === 'rich' ? 1 : 0,
    updatedAt: timestamp,
  }
  const secondPeriod: OpenBudgetPeriod = {
    id: id(2),
    year: 2025,
    quarter: 4,
    revision: 0,
    updatedAt: timestamp,
  }
  const periodValues = (
    firstPlan: string,
    firstFact: string,
    secondPlan: string,
    secondFact: string,
  ) =>
    configuration.scenario === 'rich'
      ? [
          {
            period: { year: firstPeriod.year, quarter: firstPeriod.quarter },
            plan: firstPlan,
            fact: firstFact,
          },
          {
            period: { year: secondPeriod.year, quarter: secondPeriod.quarter },
            plan: secondPlan,
            fact: secondFact,
          },
        ]
      : [
          {
            period: { year: firstPeriod.year, quarter: firstPeriod.quarter },
            plan: firstPlan,
            fact: firstFact,
          },
        ]

  const income: OpenBudgetClassifier = {
    id: id(10),
    type: 'income',
    code: 'INCOME-TOTAL',
    name: `Доходи · ${municipalityName}`,
    alias: 'За доходами',
    isDefault: true,
    isTotal: true,
    isProfitable: true,
    sortOrder: 10,
    entries: [
      {
        id: id(11),
        code: '11010000',
        name: 'Вигадані податкові надходження',
        groupCode: '11000000',
        groupName: 'Вигадана група податкових надходжень',
        isTransfer: false,
        sortOrder: 10,
        values: periodValues(
          '1250000.50',
          '1200000.25',
          '1350000.75',
          '1310000.125',
        ),
      },
      ...(configuration.scenario === 'rich'
        ? [
            {
              id: id(12),
              code: '41010000',
              name: 'Вигадана міжбюджетна трансферта',
              groupCode: '41000000',
              groupName: 'Вигадані офіційні трансферти',
              isTransfer: true,
              sortOrder: 20,
              values: periodValues('250000', '240000', '260000', '255000.50'),
            },
          ]
        : []),
    ],
  }
  const expenditure: OpenBudgetClassifier = {
    id: id(20),
    type: 'expenditure',
    code: 'EXPENDITURE-TOTAL',
    name: `Видатки · ${municipalityName}`,
    alias: 'За видатками',
    isDefault: true,
    isTotal: true,
    isProfitable: false,
    sortOrder: 20,
    entries: [
      {
        id: id(21),
        code: '0110150',
        name: 'Вигадане утримання органів громади',
        groupCode: null,
        groupName: null,
        isTransfer: false,
        sortOrder: 10,
        values: periodValues(
          '950000.375',
          '925000.125',
          '980000.625',
          '960000.50',
        ),
      },
      ...(configuration.scenario === 'rich'
        ? [
            {
              id: id(22),
              code: '0611021',
              name: 'Вигадана освітня програма',
              groupCode: null,
              groupName: null,
              isTransfer: false,
              sortOrder: 20,
              values: periodValues('300000', '298000', '320000', '310000.25'),
            },
          ]
        : []),
    ],
  }

  const isOfficial = configuration.scenario === 'sparse'
  const classifiers = isOfficial
    ? []
    : configuration.scenario === 'rich'
      ? [income, expenditure]
      : [income, expenditure]
  const periods = isOfficial
    ? []
    : configuration.scenario === 'rich'
      ? [firstPeriod, secondPeriod]
      : [firstPeriod]
  // Syntactically valid fictional code; the live adapter still fails closed
  // unless the official source returns a complete matching projection.
  const officialBudgetId = isOfficial ? '9999999999' : null
  const officialProjectionBudgetId =
    officialBudgetId ?? `unused-${configuration.token}-budget`

  return {
    municipalityId,
    featureEnabled: configuration.featureEnabled,
    scenario: configuration.scenario,
    settings: {
      mode: isOfficial ? 'official' : 'local',
      officialBudgetId,
      titleText: isOfficial ? 'Офіційний бюджет вигаданої громади' : null,
      relatedDocumentsTagId:
        configuration.scenario === 'rich'
          ? '61000000-0000-4000-8000-000000000041'
          : null,
      responsibleUnitId:
        configuration.scenario === 'rich'
          ? '21000000-0000-4000-8000-000000000003'
          : null,
      showParticipationBudget: configuration.scenario === 'rich',
      revision: configuration.scenario === 'rich' ? 1 : 0,
    },
    attachments:
      configuration.scenario === 'rich'
        ? [
            {
              objectId: id(90),
              objectKey: `originals/${municipalityId}/open-budget/${id(90)}.pdf`,
              originalName: 'Пояснення до вигаданого бюджету.pdf',
              mediaType: 'application/pdf',
              sizeBytes: 2_048,
              sha256: deterministicTestObjectSha256({
                objectId: id(90),
                ownerFeature: 'open-budget',
                originalName: 'Пояснення до вигаданого бюджету.pdf',
                mediaType: 'application/pdf',
                sizeBytes: 2_048,
              }),
              sort: 0,
              createdAt: timestamp,
              readyAt: timestamp,
            },
          ]
        : [],
    periods,
    classifiers,
    officialProjections: isOfficial
      ? [
          {
            budgetId: officialProjectionBudgetId,
            title: `Офіційна проєкція · ${municipalityName}`,
            periodLabel: '2025 рік · вигадані тестові дані',
            currency: 'UAH',
            incomePlan: '5000000.50',
            incomeFact: '4750000.25',
            expenditurePlan: '4900000.125',
            expenditureFact: '4600000.75',
            externalUrl: `https://openbudget.example.test/local-budget/${configuration.token}`,
            sourceUpdatedAt: timestamp,
            fetchedAt: timestamp,
            sourcePayloadSha256: 'd'.repeat(64),
          },
        ]
      : [],
    ids: {
      incomeClassifier: income.id,
      expenditureClassifier: expenditure.id,
      incomeEntry: income.entries[0]?.id ?? id(11),
      expenditureEntry: expenditure.entries[0]?.id ?? id(21),
      firstPeriod: firstPeriod.id,
      secondPeriod: secondPeriod.id,
    },
  }
}
