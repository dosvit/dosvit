import type {
  ProzorroAdminOverview,
  ProzorroImportRun,
  ProzorroTenderFacets,
  ProzorroTenderList,
  ProzorroTenderListInput,
  ProzorroTenderOwner,
  ProzorroTenderSettings,
  ProzorroTenderStatistics,
  ProzorroTenderStatisticsInput,
} from '@dosvit/contracts/prozorro-tenders'

import type {
  ProzorroImportMutation,
  ProzorroSettingsAuditEvent,
  ProzorroSettingsMutation,
  ProzorroTenderRecord,
  ProzorroTendersRepositorySeed,
  ProzorroUpstreamTender,
} from './model'

export type ProzorroSettingsUpdateResult =
  | { readonly kind: 'saved'; readonly settings: ProzorroTenderSettings }
  | { readonly kind: 'revision-conflict' }

export type ProzorroImportBeginResult =
  | { readonly kind: 'started'; readonly run: ProzorroImportRun }
  | { readonly kind: 'existing'; readonly run: ProzorroImportRun }
  | { readonly kind: 'already-running'; readonly run: ProzorroImportRun }

export type ProzorroImportUpsertResult =
  | 'created'
  | 'updated'
  | 'unchanged'
  | 'rejected-stale'

export type ProzorroImportRetireResult = 'missing' | 'retired' | 'unchanged'

export type ProzorroImportCompletionMode = 'incremental' | 'snapshot'

export type ProzorroImportRunRequest = {
  readonly id: string
  readonly idempotencyKey: string
  readonly startedAt: Date
}

export type ProzorroImportedTender = {
  readonly tender: ProzorroUpstreamTender
  readonly owners: readonly ProzorroTenderOwner[]
}

/** Protocol-neutral, single-municipality persistence boundary. */
export type ProzorroTendersRepository = {
  readonly municipalityId: string
  listPublic(input: ProzorroTenderListInput): Promise<ProzorroTenderList>
  publicFacets(): Promise<ProzorroTenderFacets>
  publicStatistics(
    input: ProzorroTenderStatisticsInput,
  ): Promise<ProzorroTenderStatistics>
  adminOverview(): Promise<ProzorroAdminOverview>
  updateSettings(
    expectedRevision: number,
    relatedDocumentsTagId: string | null,
    mutation: ProzorroSettingsMutation,
  ): Promise<ProzorroSettingsUpdateResult>
  beginImport(
    request: ProzorroImportRunRequest,
  ): Promise<ProzorroImportBeginResult>
  listCurrentSourceIds(): Promise<readonly string[]>
  noteDiscovered(runId: string, count: number): Promise<void>
  noteRejected(runId: string, count?: number, fetched?: boolean): Promise<void>
  retireImportedTender(
    sourceId: string,
    mutation: ProzorroImportMutation,
  ): Promise<ProzorroImportRetireResult>
  upsertImportedTender(
    imported: ProzorroImportedTender,
    mutation: ProzorroImportMutation,
  ): Promise<ProzorroImportUpsertResult>
  completeImport(
    runId: string,
    activeOwners: readonly ProzorroTenderOwner[],
    finishedAt: Date,
    mode?: ProzorroImportCompletionMode,
  ): Promise<ProzorroImportRun>
  failImport(
    runId: string,
    failureCode: string,
    finishedAt: Date,
  ): Promise<ProzorroImportRun>
}

export type InMemoryProzorroTendersRepository = ProzorroTendersRepository & {
  readonly listAllTenderRecords: () => readonly ProzorroTenderRecord[]
  readonly listImportRuns: () => readonly ProzorroImportRun[]
  readonly listSettingsAuditEvents: () => readonly ProzorroSettingsAuditEvent[]
}

export type ProzorroSettingsAuditWriter = {
  readonly append: (event: ProzorroSettingsAuditEvent) => Promise<unknown>
}

export type { ProzorroTendersRepositorySeed }
