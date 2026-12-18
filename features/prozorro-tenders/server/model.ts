import type {
  ProzorroImportRun,
  ProzorroMoney,
  ProzorroTenderAdmin,
  ProzorroTenderOwner,
  ProzorroTenderSettings,
} from '@dosvit/contracts/prozorro-tenders'

export type ProzorroTenderRecord = ProzorroTenderAdmin

/**
 * Normalized source data returned by a future verified HTTP adapter. This is
 * deliberately not an HTTP response type: the current upstream wire contract
 * must be revalidated before that adapter is implemented.
 */
export type ProzorroUpstreamTender = {
  readonly identifierScheme: string
  readonly sourceId: string
  readonly tenderId: string
  readonly title: string
  readonly description: string | null
  readonly procuringEntityEdrpou: string
  readonly status: string
  readonly procurementMethod: string
  readonly procurementMethodType: string
  readonly numberOfBids: number | null
  readonly publishedAt: string | null
  readonly sourceModifiedAt: string
  readonly enquiryPeriod: {
    readonly startAt: string | null
    readonly endAt: string | null
  }
  readonly tenderPeriod: {
    readonly startAt: string | null
    readonly endAt: string | null
  }
  readonly value: ProzorroMoney | null
  readonly externalUrl: string
  readonly sourcePayloadSha256: string
}

export type ProzorroTenderReference = {
  readonly sourceId: string
  readonly edrpou: string | null
}

export type ProzorroImportMutation = {
  readonly runId: string
  readonly seenAt: Date
}

export type ProzorroSettingsMutation = {
  readonly actor: {
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly occurredAt: Date
}

export type ProzorroSettingsAuditEvent = {
  readonly featureKey: 'prozorro-tenders'
  readonly action: 'prozorro-tenders.settings.updated'
  readonly actor: ProzorroSettingsMutation['actor'] & {
    readonly kind: 'authenticated'
  }
  readonly requestId: string
  readonly target: {
    readonly type: 'prozorro-tenders-settings'
    readonly id: 'singleton'
  }
  readonly details: {
    readonly previousRevision: number
    readonly revision: number
    readonly previousRelatedDocumentsTagId: string | null
    readonly relatedDocumentsTagId: string | null
  }
  readonly occurredAt: Date
}

export type ProzorroTendersRepositorySeed = {
  readonly municipalityId: string
  readonly settings: ProzorroTenderSettings
  readonly tenders: readonly ProzorroTenderRecord[]
  readonly importRuns: readonly ProzorroImportRun[]
  readonly settingsAuditEvents?: readonly ProzorroSettingsAuditEvent[]
}

export type ProzorroTendersTestFixture = ProzorroTendersRepositorySeed & {
  readonly featureEnabled: boolean
  readonly scenario: 'rich' | 'sparse' | 'disabled-retained'
  readonly ids: {
    readonly activeTender: string
    readonly completedTender: string
    readonly retainedTender: string
    readonly owner: string
    readonly lastImport: string
  }
}

export const cloneProzorroTender = (
  tender: ProzorroTenderRecord,
): ProzorroTenderRecord => structuredClone(tender)

export const cloneProzorroImportRun = (
  run: ProzorroImportRun,
): ProzorroImportRun => structuredClone(run)

export const cloneProzorroOwner = (
  owner: ProzorroTenderOwner,
): ProzorroTenderOwner => structuredClone(owner)
