import type { OpenBudgetTestFixture } from '@dosvit/open-budget/server'

import { assertCanonicalRows } from './seed-verification'
import type {
  openBudgetAttachments,
  openBudgetClassifiers,
  openBudgetEntries,
  openBudgetOfficialProjections,
  openBudgetPeriods,
  openBudgetSettings,
  openBudgetValues,
  storedObjects,
} from './tenant/schema'

type SelectRow<Table extends { readonly $inferSelect: unknown }> =
  Table['$inferSelect']

export type OpenBudgetSeedRows = {
  readonly settings: readonly SelectRow<typeof openBudgetSettings>[]
  readonly attachments: readonly SelectRow<typeof openBudgetAttachments>[]
  readonly storedObjects: readonly SelectRow<typeof storedObjects>[]
  readonly periods: readonly SelectRow<typeof openBudgetPeriods>[]
  readonly classifiers: readonly SelectRow<typeof openBudgetClassifiers>[]
  readonly entries: readonly SelectRow<typeof openBudgetEntries>[]
  readonly values: readonly SelectRow<typeof openBudgetValues>[]
  readonly officialProjections: readonly SelectRow<
    typeof openBudgetOfficialProjections
  >[]
}

const assertRowsMatch = (
  table: string,
  actual: readonly Readonly<Record<string, unknown>>[],
  expected: readonly Readonly<Record<string, unknown>>[],
): void => assertCanonicalRows('Open Budget', table, actual, expected)

export const assertOpenBudgetSeed = (input: {
  readonly fixture: OpenBudgetTestFixture
  readonly rows: OpenBudgetSeedRows
  readonly seededAt: Date
}): void => {
  const { fixture, rows, seededAt } = input
  const timestamp = seededAt.toISOString()
  assertRowsMatch('settings', rows.settings, [
    {
      singleton: true,
      mode: fixture.settings.mode,
      officialBudgetId: fixture.settings.officialBudgetId,
      titleText: fixture.settings.titleText,
      relatedDocumentsTagId: fixture.settings.relatedDocumentsTagId,
      responsibleUnitId: fixture.settings.responsibleUnitId,
      showParticipationBudget: fixture.settings.showParticipationBudget,
      revision: fixture.settings.revision,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ])
  assertRowsMatch(
    'attachments',
    rows.attachments,
    fixture.attachments.map((attachment) => ({
      storedObjectId: attachment.objectId,
      sort: attachment.sort,
      createdAt: attachment.createdAt,
      updatedAt: attachment.readyAt,
    })),
  )
  assertRowsMatch(
    'stored objects',
    rows.storedObjects,
    fixture.attachments.map((attachment) => ({
      id: attachment.objectId,
      municipalityId: fixture.municipalityId,
      ownerFeature: 'open-budget',
      objectKey: attachment.objectKey,
      originalName: attachment.originalName,
      mediaType: attachment.mediaType,
      sizeBytes: attachment.sizeBytes,
      sha256: attachment.sha256,
      state: 'ready',
      createdAt: attachment.createdAt,
      readyAt: attachment.readyAt,
      retiredAt: null,
      deletedAt: null,
    })),
  )
  assertRowsMatch(
    'periods',
    rows.periods,
    fixture.periods.map((period) => ({
      ...period,
      createdAt: timestamp,
      updatedAt: period.updatedAt,
    })),
  )
  assertRowsMatch(
    'classifiers',
    rows.classifiers,
    fixture.classifiers.map((classifier) => ({
      id: classifier.id,
      type: classifier.type,
      code: classifier.code,
      name: classifier.name,
      alias: classifier.alias,
      isDefault: classifier.isDefault,
      isTotal: classifier.isTotal,
      isProfitable: classifier.isProfitable,
      sortOrder: classifier.sortOrder,
      createdAt: timestamp,
      updatedAt: timestamp,
    })),
  )
  assertRowsMatch(
    'entries',
    rows.entries,
    fixture.classifiers.flatMap((classifier) =>
      classifier.entries.map((entry) => ({
        id: entry.id,
        classifierId: classifier.id,
        code: entry.code,
        name: entry.name,
        groupCode: entry.groupCode,
        groupName: entry.groupName,
        isTransfer: entry.isTransfer,
        sortOrder: entry.sortOrder,
        createdAt: timestamp,
        updatedAt: timestamp,
      })),
    ),
  )
  const periodIdByKey = new Map(
    fixture.periods.map((period) => [
      `${period.year}:${period.quarter}`,
      period.id,
    ]),
  )
  assertRowsMatch(
    'values',
    rows.values,
    fixture.classifiers.flatMap((classifier) =>
      classifier.entries.flatMap((entry) =>
        entry.values.map((value) => ({
          periodId: periodIdByKey.get(
            `${value.period.year}:${value.period.quarter}`,
          ),
          entryId: entry.id,
          plan: value.plan,
          fact: value.fact,
        })),
      ),
    ),
  )
  assertRowsMatch(
    'official projections',
    rows.officialProjections,
    fixture.officialProjections.map((projection) => ({
      ...projection,
      sourceUpdatedAt: projection.sourceUpdatedAt,
      fetchedAt: projection.fetchedAt,
    })),
  )
}
