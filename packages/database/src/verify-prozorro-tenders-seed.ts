import type { ProzorroTendersTestFixture } from '@dosvit/prozorro-tenders/server'

import { assertCanonicalRows } from './seed-verification'
import type {
  prozorroTenderImportRuns,
  prozorroTenderOwners,
  prozorroTenderSettings,
  prozorroTenders,
} from './tenant/schema'

type SelectRow<Table extends { readonly $inferSelect: unknown }> =
  Table['$inferSelect']

export type ProzorroTendersSeedRows = {
  readonly settings: readonly SelectRow<typeof prozorroTenderSettings>[]
  readonly importRuns: readonly SelectRow<typeof prozorroTenderImportRuns>[]
  readonly tenders: readonly SelectRow<typeof prozorroTenders>[]
  readonly owners: readonly SelectRow<typeof prozorroTenderOwners>[]
}

const assertRowsMatch = (
  table: string,
  actual: readonly Readonly<Record<string, unknown>>[],
  expected: readonly Readonly<Record<string, unknown>>[],
): void => assertCanonicalRows('Prozorro Tenders', table, actual, expected)

export const assertProzorroTendersSeed = (input: {
  readonly fixture: ProzorroTendersTestFixture
  readonly rows: ProzorroTendersSeedRows
}): void => {
  const { fixture, rows } = input
  const seededAt = fixture.importRuns.find(
    (run) => run.id === fixture.ids.lastImport,
  )?.startedAt
  if (!seededAt) {
    throw new Error('Prozorro Tenders fixture has no canonical seed timestamp.')
  }

  assertRowsMatch('settings', rows.settings, [
    {
      singleton: true,
      relatedDocumentsTagId: fixture.settings.relatedDocumentsTagId,
      revision: fixture.settings.revision,
      createdAt: seededAt,
      updatedAt: seededAt,
    },
  ])
  assertRowsMatch(
    'import runs',
    rows.importRuns,
    fixture.importRuns.map((run) => ({
      ...run,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
    })),
  )
  assertRowsMatch(
    'tenders',
    rows.tenders,
    fixture.tenders.map((tender) => ({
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
      publishedAt: tender.publishedAt,
      sourceModifiedAt: tender.sourceModifiedAt,
      enquiryPeriodStartAt: tender.enquiryPeriod.startAt,
      enquiryPeriodEndAt: tender.enquiryPeriod.endAt,
      tenderPeriodStartAt: tender.tenderPeriod.startAt,
      tenderPeriodEndAt: tender.tenderPeriod.endAt,
      valueAmount: tender.value?.amount ?? null,
      valueCurrency: tender.value?.currency ?? null,
      valueAddedTaxIncluded: tender.value?.valueAddedTaxIncluded ?? null,
      externalUrl: tender.externalUrl,
      sourcePayloadSha256: tender.sourcePayloadSha256,
      lastSeenImportRunId: tender.lastSeenImportRunId,
      lastSeenAt: tender.lastSeenAt,
      isCurrent: tender.isCurrent,
    })),
  )
  assertRowsMatch(
    'owners',
    rows.owners,
    fixture.tenders.flatMap((tender) =>
      tender.owners.map((owner) => ({
        tenderId: tender.id,
        kind: owner.kind,
        ownerId: owner.id,
        edrpou: owner.edrpou,
        title: owner.title,
        publicPath: owner.publicPath,
      })),
    ),
  )
}
