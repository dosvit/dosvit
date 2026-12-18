import type {
  OpenBudgetAdminOverview,
  OpenBudgetAttachment,
  OpenBudgetAttachmentDownloadInput,
  OpenBudgetDeletePeriodInput,
  OpenBudgetPageInput,
  OpenBudgetPublicPage,
  OpenBudgetReplacePeriodInput,
  OpenBudgetReplacePeriodResult,
  OpenBudgetSettings,
  OpenBudgetSettingsUpdate,
} from '@dosvit/contracts/open-budget'

import type {
  OpenBudgetAuditEvent,
  OpenBudgetMutation,
  OpenBudgetOfficialProjectionRecord,
  OpenBudgetRepositorySeed,
} from './model'

export type OpenBudgetUpdateResult<Value> =
  | { readonly kind: 'saved'; readonly value: Value }
  | { readonly kind: 'revision-conflict' }
  | { readonly kind: 'invalid-attachment' }
  | { readonly kind: 'not-found' }

export type OpenBudgetAttachmentDownloadDescriptor = OpenBudgetAttachment & {
  readonly objectKey: string
}

/** Protocol-neutral, single-municipality persistence boundary. */
export type OpenBudgetRepository = {
  readonly municipalityId: string
  publicPage(input: OpenBudgetPageInput): Promise<OpenBudgetPublicPage>
  findPublicAttachmentForDownload(
    input: OpenBudgetAttachmentDownloadInput,
  ): Promise<OpenBudgetAttachmentDownloadDescriptor | null>
  adminOverview(): Promise<OpenBudgetAdminOverview>
  updateSettings(
    input: OpenBudgetSettingsUpdate,
    mutation: OpenBudgetMutation,
  ): Promise<OpenBudgetUpdateResult<OpenBudgetSettings>>
  replaceLocalPeriod(
    input: OpenBudgetReplacePeriodInput,
    mutation: OpenBudgetMutation,
  ): Promise<OpenBudgetUpdateResult<OpenBudgetReplacePeriodResult>>
  deleteLocalPeriod(
    input: OpenBudgetDeletePeriodInput,
    mutation: OpenBudgetMutation,
  ): Promise<OpenBudgetUpdateResult<{ readonly deleted: true }>>
  upsertOfficialProjection(
    projection: OpenBudgetOfficialProjectionRecord,
  ): Promise<void>
}

export type InMemoryOpenBudgetRepository = OpenBudgetRepository & {
  readonly exportSeed: () => OpenBudgetRepositorySeed
  readonly listAuditEvents: () => readonly OpenBudgetAuditEvent[]
}

export type OpenBudgetAuditWriter = {
  readonly append: (event: OpenBudgetAuditEvent) => Promise<unknown>
}

export type { OpenBudgetRepositorySeed }
