import type {
  OpenBudgetAttachment,
  OpenBudgetClassifier,
  OpenBudgetOfficialProjection,
  OpenBudgetPeriod,
  OpenBudgetSettings,
} from '@dosvit/contracts/open-budget'

export type OpenBudgetAttachmentRecord = OpenBudgetAttachment & {
  readonly objectKey: string
  readonly sha256: string
  readonly createdAt: string
  readonly readyAt: string
}

export type OpenBudgetOfficialProjectionRecord =
  OpenBudgetOfficialProjection & {
    readonly sourcePayloadSha256: string
  }

export type OpenBudgetMutation = {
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

type OpenBudgetAuditBase = {
  readonly featureKey: 'open-budget'
  readonly actor: OpenBudgetMutation['actor'] & {
    readonly kind: 'authenticated'
  }
  readonly requestId: string
  readonly occurredAt: Date
}

export type OpenBudgetAuditEvent = OpenBudgetAuditBase &
  (
    | {
        readonly action: 'open-budget.settings.updated'
        readonly target: {
          readonly type: 'open-budget-settings'
          readonly id: 'singleton'
        }
        readonly details: {
          readonly previous: OpenBudgetSettings
          readonly current: OpenBudgetSettings
          readonly previousAttachmentObjectIds: readonly string[]
          readonly currentAttachmentObjectIds: readonly string[]
        }
      }
    | {
        readonly action: 'open-budget.period.replaced'
        readonly target: {
          readonly type: 'open-budget-period'
          readonly id: string
        }
        readonly details: {
          readonly year: number
          readonly quarter: number
          readonly previousRevision: number | null
          readonly revision: number
          readonly classifierCount: number
          readonly entryCount: number
          readonly valueCount: number
        }
      }
    | {
        readonly action: 'open-budget.period.deleted'
        readonly target: {
          readonly type: 'open-budget-period'
          readonly id: string
        }
        readonly details: {
          readonly year: number
          readonly quarter: number
          readonly revision: number
        }
      }
  )

export type OpenBudgetRepositorySeed = {
  readonly municipalityId: string
  readonly settings: OpenBudgetSettings
  readonly attachments: readonly OpenBudgetAttachmentRecord[]
  readonly periods: readonly OpenBudgetPeriod[]
  readonly classifiers: readonly OpenBudgetClassifier[]
  readonly officialProjections: readonly OpenBudgetOfficialProjectionRecord[]
  readonly auditEvents?: readonly OpenBudgetAuditEvent[]
}

export type OpenBudgetTestFixture = OpenBudgetRepositorySeed & {
  readonly featureEnabled: boolean
  readonly scenario: 'rich' | 'sparse' | 'disabled-retained'
  readonly ids: {
    readonly incomeClassifier: string
    readonly expenditureClassifier: string
    readonly incomeEntry: string
    readonly expenditureEntry: string
    readonly firstPeriod: string
    readonly secondPeriod: string
  }
}
