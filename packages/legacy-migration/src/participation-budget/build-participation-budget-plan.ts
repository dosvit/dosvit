import { checksumJson } from '../canonical-json'
import type { JsonValue, LegacyRecordIdentity } from '../migration-model'
import type {
  ParticipationBudgetIssue,
  ParticipationBudgetLegacyMapping,
  ParticipationBudgetLegacyRecord,
  ParticipationBudgetMigrationValue,
  ParticipationBudgetPlan,
} from './participation-budget-model'
import type { ParticipationBudgetSourceExport } from './participation-budget-source-schema'
import {
  mapLegacyProviderOrigin,
  materializeParticipationBudgetSnapshot,
} from './participation-budget-target-values'

type PlanIdentity = {
  readonly targetIdFor: (identity: LegacyRecordIdentity) => string
  readonly mappingKeyFor: (identity: LegacyRecordIdentity) => string
  readonly scopeId: string
}

const asJson = (value: unknown): JsonValue => value as JsonValue

const recordIdentity = (
  recordType: ParticipationBudgetLegacyRecord['recordType'],
  legacyId: string,
): LegacyRecordIdentity => ({
  entityType: `participation-budget-${recordType}`,
  legacyId,
})

const warning = (
  code: ParticipationBudgetIssue['code'],
  entityType: string,
  legacyId: string,
  path: string,
  message: string,
): ParticipationBudgetIssue => ({
  severity: 'warning',
  code,
  entityType,
  legacyId,
  path,
  message,
})

const blocker = (
  code: ParticipationBudgetIssue['code'],
  entityType: string,
  legacyId: string,
  path: string,
  message: string,
): ParticipationBudgetIssue => ({
  severity: 'blocker',
  code,
  entityType,
  legacyId,
  path,
  message,
})

const createLegacyRecords = (
  source: ParticipationBudgetSourceExport,
  importId: string,
  targetIdFor: PlanIdentity['targetIdFor'],
): readonly ParticipationBudgetLegacyRecord[] => {
  const records: ParticipationBudgetLegacyRecord[] = []
  source.records.links.forEach((link, position) => {
    const identity = recordIdentity('link-current', link.id)
    records.push({
      id: targetIdFor(identity),
      importId,
      parentId: null,
      recordType: 'link-current',
      legacyId: link.id,
      position,
      payload: asJson(link),
      recordedAt: new Date(source.manifest.capturedAt).toISOString(),
    })
  })
  source.records.linkChanges.forEach((change) => {
    const identity = recordIdentity('link-change', change.id)
    records.push({
      id: targetIdFor(identity),
      importId,
      parentId: null,
      recordType: 'link-change',
      legacyId: change.id,
      position: change.sequence,
      payload: asJson(change),
      recordedAt: new Date(change.occurredAt).toISOString(),
    })
  })
  source.records.providerSnapshots.forEach((snapshot, position) => {
    const snapshotIdentity = recordIdentity('provider-snapshot', snapshot.id)
    const snapshotId = targetIdFor(snapshotIdentity)
    records.push({
      id: snapshotId,
      importId,
      parentId: null,
      recordType: 'provider-snapshot',
      legacyId: snapshot.id,
      position,
      payload: asJson({
        id: snapshot.id,
        providerBaseUrl: snapshot.providerBaseUrl,
        capturedAt: snapshot.capturedAt,
        start: snapshot.projection.start,
        projectsCount: snapshot.projection.projectsCount,
        budget: snapshot.projection.budget,
      }),
      recordedAt: new Date(snapshot.capturedAt).toISOString(),
    })
    snapshot.projection.stages.forEach((stage, stagePosition) => {
      const legacyId = `${snapshot.id}:${stagePosition}:${stage.name}`
      records.push({
        id: targetIdFor(recordIdentity('provider-stage', legacyId)),
        importId,
        parentId: snapshotId,
        recordType: 'provider-stage',
        legacyId,
        position: stagePosition,
        payload: asJson(stage),
        recordedAt: new Date(snapshot.capturedAt).toISOString(),
      })
    })
    snapshot.projection.projects.forEach((project, projectPosition) => {
      const legacyId = `${snapshot.id}:${projectPosition}:${project.code}`
      records.push({
        id: targetIdFor(recordIdentity('provider-project', legacyId)),
        importId,
        parentId: snapshotId,
        recordType: 'provider-project',
        legacyId,
        position: projectPosition,
        payload: asJson(project),
        recordedAt: new Date(snapshot.capturedAt).toISOString(),
      })
    })
  })
  return records
}

const createMappings = (
  source: ParticipationBudgetSourceExport,
  importIdentity: LegacyRecordIdentity,
  importId: string,
  records: readonly ParticipationBudgetLegacyRecord[],
  mappingKeyFor: PlanIdentity['mappingKeyFor'],
): readonly ParticipationBudgetLegacyMapping[] => {
  const importedAt = new Date(source.manifest.capturedAt).toISOString()
  const identities = [
    { identity: importIdentity, targetId: importId },
    ...records.map((record) => ({
      identity: recordIdentity(record.recordType, record.legacyId),
      targetId: record.id,
    })),
  ]
  return identities.map(({ identity, targetId }) => ({
    mappingKey: mappingKeyFor(identity),
    targetId,
    entityType: identity.entityType,
    legacyId: identity.legacyId,
    createdAt: importedAt,
    updatedAt: importedAt,
  }))
}

export const buildParticipationBudgetPlan = (
  source: ParticipationBudgetSourceExport,
  identity: PlanIdentity,
): ParticipationBudgetPlan => {
  const issues: ParticipationBudgetIssue[] = [
    ...source.manifest.unexpectedBusinessTables.map((table) =>
      blocker(
        'unexpected-business-table',
        'SourceSchema',
        table,
        'manifest.unexpectedBusinessTables',
        'Unexpected Participation Budget business table requires a reviewed source adapter',
      ),
    ),
    ...source.manifest.abandonedPrefixedTables.map((table) =>
      blocker(
        'abandoned-migration-residue',
        'SourceSchema',
        table,
        'manifest.abandonedPrefixedTables',
        'Prefixed Participation Budget migration residue requires review',
      ),
    ),
    warning(
      'link-history-incomplete',
      'LinkChange',
      source.manifest.historyCoverage.linkChanges,
      'manifest.historyCoverage.linkChanges',
      'Beta.3 action logging is best-effort and cannot prove complete provider-setting history; every supplied change is retained',
    ),
    warning(
      'provider-snapshots-incomplete',
      'ProviderSnapshot',
      source.manifest.historyCoverage.providerSnapshots,
      'manifest.historyCoverage.providerSnapshots',
      'Beta.3 persisted no sessions; supplied provider captures are samples, never a claim of complete session history',
    ),
  ]
  if (source.records.links.length > 1) {
    issues.push(
      blocker(
        'multiple-source-rows',
        'Link',
        'multiple',
        'records.links',
        'Legacy first-row selection has no order; current provider origin cannot be chosen automatically',
      ),
    )
  }
  const selectedLink =
    source.records.links.length === 1 ? source.records.links[0] : undefined
  let providerBaseUrl: string | null = null
  if (!selectedLink) {
    if (source.records.links.length === 0) {
      issues.push(
        warning(
          'source-has-no-settings-row',
          'Link',
          'none',
          'records.links',
          'Complete Link snapshot is empty and maps to unconfigured settings',
        ),
      )
    }
  } else {
    const mapped = mapLegacyProviderOrigin(selectedLink.slug)
    if (!mapped.value) {
      issues.push(
        blocker(
          'provider-origin-invalid',
          'Link',
          selectedLink.id,
          'slug',
          'Legacy provider link is not a safe public HTTPS root origin',
        ),
      )
    } else {
      providerBaseUrl = mapped.value
      if (mapped.canonicalized) {
        issues.push(
          warning(
            'provider-origin-canonicalized',
            'Link',
            selectedLink.id,
            'slug',
            'Legacy root origin is mapped to the target canonical trailing-slash form; the exact source remains archived',
          ),
        )
      }
    }
  }

  const importIdentity: LegacyRecordIdentity = {
    entityType: 'participation-budget-legacy-import',
    legacyId: 'authoritative-beta3-full-snapshot',
  }
  const importId = identity.targetIdFor(importIdentity)
  const legacyRecords = createLegacyRecords(
    source,
    importId,
    identity.targetIdFor,
  )
  const selectedSnapshotId = source.manifest.providerState.selectedSnapshotId
  const selectedSnapshot = selectedSnapshotId
    ? source.records.providerSnapshots.find(
        ({ id }) => id === selectedSnapshotId,
      )
    : undefined
  let currentSnapshot: ParticipationBudgetMigrationValue['currentSnapshot'] =
    null
  if (selectedSnapshot) {
    const projectIds = selectedSnapshot.projection.projects.map(
      (project, position) =>
        identity.targetIdFor(
          recordIdentity(
            'provider-project',
            `${selectedSnapshot.id}:${position}:${project.code}`,
          ),
        ),
    )
    const materialized = materializeParticipationBudgetSnapshot(
      selectedSnapshot,
      projectIds,
    )
    issues.push(...materialized.issues)
    currentSnapshot = materialized.value
    if (materialized.canonicalizedOrigin) {
      issues.push(
        warning(
          'provider-origin-canonicalized',
          'ProviderSnapshot',
          selectedSnapshot.id,
          'providerBaseUrl',
          'Provider-capture origin is mapped to canonical trailing-slash form; exact source remains archived',
        ),
      )
    }
  }
  const mappings = createMappings(
    source,
    importIdentity,
    importId,
    legacyRecords,
    identity.mappingKeyFor,
  )
  const importedAt = new Date(source.manifest.capturedAt).toISOString()
  const value: ParticipationBudgetMigrationValue = {
    kind: 'participation-budget-import-bundle',
    settings: {
      providerBaseUrl,
      revision: 1,
      createdAt: importedAt,
      updatedAt: importedAt,
    },
    currentSnapshot,
    legacyImport: {
      id: importId,
      scopeId: identity.scopeId,
      sourceVersion: source.manifest.sourceVersion,
      sourceCommit: source.manifest.sourceCommit,
      schemaFingerprint: source.manifest.schemaFingerprint,
      assignmentState: source.manifest.coreAssignment.state,
      linkHistoryCoverage: source.manifest.historyCoverage.linkChanges,
      providerSnapshotCoverage:
        source.manifest.historyCoverage.providerSnapshots,
      providerState: asJson(source.manifest.providerState),
      sourceCapturedAt: importedAt,
      recordsChecksum: source.manifest.recordsChecksum,
      importedAt,
    },
    legacyRecords,
    mappings,
  }
  const providerStages = source.records.providerSnapshots.reduce(
    (sum, snapshot) => sum + snapshot.projection.stages.length,
    0,
  )
  const providerProjects = source.records.providerSnapshots.reduce(
    (sum, snapshot) => sum + snapshot.projection.projects.length,
    0,
  )
  return {
    sourceAdapter: 'prisma1-beta3-with-provider-evidence',
    sourceVersion: source.manifest.sourceVersion,
    sourceCommit: source.manifest.sourceCommit,
    coreAssignment: source.manifest.coreAssignment,
    featureEnabled: source.manifest.coreAssignment.state === 'active',
    records: [{ identity: importIdentity, value }],
    issues,
    counts: {
      sourceLinks: source.records.links.length,
      linkChanges: source.records.linkChanges.length,
      providerSnapshots: source.records.providerSnapshots.length,
      providerStages,
      providerProjects,
      legacyRecords: legacyRecords.length,
      mappings: mappings.length,
      materializedSnapshots: currentSnapshot ? 1 : 0,
      materializedStages: currentSnapshot?.stages.length ?? 0,
      materializedProjects: currentSnapshot?.projects.length ?? 0,
    },
    routes:
      source.manifest.coreAssignment.state === 'active'
        ? ['/participation-budget']
        : [],
    sourceInventoryChecksum: checksumJson(
      asJson({
        sourceVersion: source.manifest.sourceVersion,
        sourceCommit: source.manifest.sourceCommit,
        datamodelBlobGitOid: source.manifest.datamodelBlobGitOid,
        schemaFingerprint: source.manifest.schemaFingerprint,
        businessTableNames: source.manifest.businessTableNames,
        unexpectedBusinessTables: source.manifest.unexpectedBusinessTables,
        abandonedPrefixedTables: source.manifest.abandonedPrefixedTables,
        historyCoverage: source.manifest.historyCoverage,
        providerState: source.manifest.providerState,
        sourceCounts: source.manifest.sourceCounts,
        recordsChecksum: source.manifest.recordsChecksum,
      }),
    ),
  }
}
