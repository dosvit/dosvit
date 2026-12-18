import type {
  ParticipationBudgetProjectStatus,
  ParticipationBudgetStageKey,
} from '@dosvit/contracts/participation-budget'

import type { JsonValue, PreparedMigrationRecord } from '../migration-model'
import type { ParticipationBudgetSourceVersion } from './participation-budget-version'

export type ParticipationBudgetCurrentProject = {
  readonly id: string
  readonly code: string
  readonly name: string
  readonly createdAt: string
  readonly categoryName: string | null
  readonly categoryColor: string | null
  readonly status: ParticipationBudgetProjectStatus
  readonly authorDisplayName: string | null
  readonly budget: string
  readonly externalUrl: string
  readonly sortOrder: number
}

export type ParticipationBudgetCurrentSnapshot = {
  readonly providerBaseUrl: string
  readonly sessionStartsAt: string | null
  readonly projectsCount: number
  readonly budget: string
  readonly capturedAt: string
  readonly stages: readonly {
    readonly key: ParticipationBudgetStageKey
    readonly endsAt: string
    readonly sortOrder: number
  }[]
  readonly projects: readonly ParticipationBudgetCurrentProject[]
}

export type ParticipationBudgetLegacyRecordType =
  | 'link-current'
  | 'link-change'
  | 'provider-snapshot'
  | 'provider-stage'
  | 'provider-project'

export type ParticipationBudgetLegacyRecord = {
  readonly id: string
  readonly importId: string
  readonly parentId: string | null
  readonly recordType: ParticipationBudgetLegacyRecordType
  readonly legacyId: string
  readonly position: number
  readonly payload: JsonValue
  readonly recordedAt: string
}

export type ParticipationBudgetLegacyMapping = {
  readonly mappingKey: string
  readonly targetId: string
  readonly entityType: string
  readonly legacyId: string
  readonly createdAt: string
  readonly updatedAt: string
}

export type ParticipationBudgetMigrationValue = {
  readonly kind: 'participation-budget-import-bundle'
  readonly settings: {
    readonly providerBaseUrl: string | null
    readonly revision: 1
    readonly createdAt: string
    readonly updatedAt: string
  }
  readonly currentSnapshot: ParticipationBudgetCurrentSnapshot | null
  readonly legacyImport: {
    readonly id: string
    readonly scopeId: string
    readonly sourceVersion: ParticipationBudgetSourceVersion
    readonly sourceCommit: string
    readonly schemaFingerprint: string
    readonly assignmentState: 'active' | 'inactive'
    readonly linkHistoryCoverage: 'unavailable' | 'partial'
    readonly providerSnapshotCoverage: 'none' | 'sampled'
    readonly providerState: JsonValue
    readonly sourceCapturedAt: string
    readonly recordsChecksum: string
    readonly importedAt: string
  }
  readonly legacyRecords: readonly ParticipationBudgetLegacyRecord[]
  readonly mappings: readonly ParticipationBudgetLegacyMapping[]
}

export type ParticipationBudgetPlanRecord =
  PreparedMigrationRecord<ParticipationBudgetMigrationValue>

export type ParticipationBudgetIssue = {
  readonly severity: 'blocker' | 'warning'
  readonly code:
    | 'abandoned-migration-residue'
    | 'current-project-cannot-map'
    | 'current-snapshot-origin-invalid'
    | 'current-stage-cannot-map'
    | 'link-history-incomplete'
    | 'multiple-source-rows'
    | 'provider-origin-canonicalized'
    | 'provider-origin-invalid'
    | 'provider-snapshots-incomplete'
    | 'source-has-no-settings-row'
    | 'unexpected-business-table'
  readonly entityType: string
  readonly legacyId: string
  readonly path: string
  readonly message: string
}

export type ParticipationBudgetPlan = {
  readonly sourceAdapter: 'prisma1-beta3-with-provider-evidence'
  readonly sourceVersion: ParticipationBudgetSourceVersion
  readonly sourceCommit: string
  readonly coreAssignment: {
    readonly id: string
    readonly moduleKey: 'pb-integration'
    readonly state: 'active' | 'inactive'
    readonly servingVersion: '0.0.3-beta.3'
  }
  readonly featureEnabled: boolean
  readonly records: readonly [ParticipationBudgetPlanRecord]
  readonly issues: readonly ParticipationBudgetIssue[]
  readonly counts: {
    readonly sourceLinks: number
    readonly linkChanges: number
    readonly providerSnapshots: number
    readonly providerStages: number
    readonly providerProjects: number
    readonly legacyRecords: number
    readonly mappings: number
    readonly materializedSnapshots: 0 | 1
    readonly materializedStages: number
    readonly materializedProjects: number
  }
  readonly routes: readonly string[]
  readonly sourceInventoryChecksum: string
}

export type ParticipationBudgetExecutionIdentity = {
  readonly transformInputsChecksum: string
  readonly effectivePlanChecksum: string
}
