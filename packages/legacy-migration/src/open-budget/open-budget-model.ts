import type { PreparedMigrationRecord } from '../migration-model'
import type { SupportedOpenBudgetSourceVersion } from './open-budget-version'

export type OpenBudgetMigrationValue =
  | {
      readonly kind: 'settings'
      readonly mode: 'local' | 'official'
      readonly officialBudgetId: string | null
      readonly titleText: string | null
      readonly relatedDocumentsTagId: string | null
      readonly responsibleUnitId: string | null
      readonly showParticipationBudget: boolean
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'classifier'
      readonly type: 'income' | 'expenditure'
      readonly code: string | null
      readonly name: string
      readonly alias: string | null
      readonly isDefault: boolean
      readonly isTotal: boolean
      readonly isProfitable: boolean
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'entry'
      readonly classifierId: string
      readonly code: string | null
      readonly name: string
      readonly groupCode: string | null
      readonly groupName: string | null
      readonly isTransfer: boolean
      readonly sortOrder: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'period'
      readonly year: number
      readonly quarter: number
      readonly revision: number
      readonly createdAt: string
      readonly updatedAt: string
    }
  | {
      readonly kind: 'value'
      readonly periodId: string
      readonly entryId: string
      readonly classifierType: 'income' | 'expenditure'
      readonly year: number
      readonly quarter: number
      readonly plan: string
      readonly fact: string
    }
  | {
      readonly kind: 'stored-object'
      readonly municipalityId: string
      readonly ownerFeature: 'open-budget'
      readonly objectKey: string
      readonly originalName: string
      readonly mediaType: string
      readonly sizeBytes: number
      readonly sha256: string
      readonly state: 'ready'
      readonly sort: number
      readonly createdAt: string
      readonly readyAt: string
    }

export type OpenBudgetPlanRecord =
  PreparedMigrationRecord<OpenBudgetMigrationValue>

export type OpenBudgetIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'abandoned-migration-residue'
    | 'duplicate-source-identity'
    | 'invalid-settings-cardinality'
    | 'invalid-ukrainian-translation'
    | 'invalid-reference'
    | 'unresolved-reference'
    | 'invalid-relation'
    | 'invalid-period'
    | 'invalid-money'
    | 'invalid-target-value'
    | 'nullable-legacy-value-normalized'
    | 'orphan-source-row'
    | 'attachment-metadata-conflict'
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type OpenBudgetPlannedObject = {
  readonly source: {
    readonly storageArea: string
    readonly objectKey: string
    readonly byteSize: number
    readonly sha256: string
  }
  readonly target: {
    readonly municipalityId: string
    readonly objectId: string
    readonly objectKey: string
    readonly mediaType: string
  }
}

export type OpenBudgetVerifiedObject = {
  readonly objectId: string
  readonly byteSize: number
  readonly sha256: string
}

export type OpenBudgetObjectTransferReport = {
  readonly verified: number
  readonly copied: number
  readonly replacedOrphans: number
  readonly unchanged: number
  readonly objects: readonly OpenBudgetVerifiedObject[]
}

export type OpenBudgetExactSum = {
  readonly classifierType: 'income' | 'expenditure'
  readonly year: number
  readonly quarter: number
  readonly plan: string
  readonly fact: string
}

export type OpenBudgetPlan = {
  readonly sourceVersion: SupportedOpenBudgetSourceVersion
  readonly featureEnabled: boolean
  readonly records: readonly OpenBudgetPlanRecord[]
  readonly objects: readonly OpenBudgetPlannedObject[]
  readonly issues: readonly OpenBudgetIssue[]
  readonly counts: {
    readonly settings: number
    readonly classifiers: number
    readonly entries: number
    readonly periods: number
    readonly values: number
    readonly attachments: number
    readonly storedObjects: number
  }
  readonly exactSums: readonly OpenBudgetExactSum[]
  readonly sourceInventoryChecksum: string
}

export type OpenBudgetExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}
