import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import {
  createDeterministicTargetId,
  createLegacyMappingKey,
} from '../migration-identity'
import type { MigrationManifest } from '../migration-manifest'
import type {
  JsonValue,
  MigrationCheckpoint,
  MigrationReconciler,
  MigrationRecord,
  ReconciliationComparison,
} from '../migration-model'
import { BroadcastsImportError } from './broadcasts-error'
import type {
  BroadcastsMigrationValue,
  BroadcastsObjectTransferReport,
  BroadcastsPlan,
  BroadcastsPlanRecord,
} from './broadcasts-model'
import {
  type BroadcastsTargetObjectCopier,
  inspectBroadcastsTargetObjects,
} from './broadcasts-object-transfer'
import {
  expectedBroadcastsAboutTargetValue,
  expectedBroadcastsObjectTargetValue,
  expectedBroadcastsVideoTargetValue,
  readAllBroadcastsTargetValues,
} from './broadcasts-target-values'
import { assertBroadcastsTenantIdentity } from './postgres-broadcasts-target'

const checksumRows = (rows: readonly JsonValue[]): string =>
  checksumJson(rows.map(checksumJson).sort())

const compareRows = (
  name: string,
  expected: readonly JsonValue[],
  actual: readonly JsonValue[],
): readonly ReconciliationComparison[] => {
  const expectedChecksum = checksumRows(expected)
  const actualChecksum = checksumRows(actual)
  return [
    {
      name: `${name}-count`,
      expected: expected.length,
      actual: actual.length,
      matches: expected.length === actual.length,
    },
    {
      name: `${name}-checksum`,
      expected: expectedChecksum,
      actual: actualChecksum,
      matches: expectedChecksum === actualChecksum,
    },
  ]
}

const materialize = (
  manifest: MigrationManifest,
  records: readonly BroadcastsPlanRecord[],
): readonly MigrationRecord<BroadcastsMigrationValue>[] =>
  records.map((record) => ({
    ...record,
    mappingKey: createLegacyMappingKey(manifest, record.identity),
    targetId: createDeterministicTargetId(manifest, record.identity),
  }))

const objectComparisons = (
  plan: BroadcastsPlan,
  transfer: BroadcastsObjectTransferReport,
): readonly ReconciliationComparison[] => {
  const expected = plan.objects
    .map((object) => ({
      objectId: object.target.objectId,
      byteSize: object.source.byteSize,
      sha256: object.source.sha256,
    }))
    .sort((left, right) => left.objectId.localeCompare(right.objectId))
  const actual = [...transfer.objects].sort((left, right) =>
    left.objectId.localeCompare(right.objectId),
  )
  return [
    ...compareRows(
      'verified-broadcasts-object',
      expected as unknown as readonly JsonValue[],
      actual as unknown as readonly JsonValue[],
    ),
    {
      name: 'verified-broadcasts-object-byte-count',
      expected: expected.reduce((sum, object) => sum + object.byteSize, 0),
      actual: actual.reduce((sum, object) => sum + object.byteSize, 0),
      matches:
        expected.reduce((sum, object) => sum + object.byteSize, 0) ===
        actual.reduce((sum, object) => sum + object.byteSize, 0),
    },
  ]
}

const planComparisons = (
  plan: BroadcastsPlan,
): readonly ReconciliationComparison[] => {
  const count = (kind: BroadcastsMigrationValue['kind']): number =>
    plan.records.filter(({ value }) => value.kind === kind).length
  return [
    ...(['broadcast-video', 'broadcast-about', 'stored-object'] as const).map(
      (kind) => ({
        name: `planned-broadcasts-${kind}-count`,
        expected: plan.counts[kind],
        actual: count(kind),
        matches: plan.counts[kind] === count(kind),
      }),
    ),
    {
      name: 'source-broadcasts-video-disposition-count',
      expected: plan.sourceCounts.Video ?? 0,
      actual: count('broadcast-video'),
      matches: (plan.sourceCounts.Video ?? 0) === count('broadcast-video'),
    },
    {
      name: 'target-broadcasts-about-cardinality',
      expected: 2,
      actual: count('broadcast-about'),
      matches: count('broadcast-about') === 2,
    },
    {
      name: 'source-broadcasts-status-dimension-count',
      expected: plan.sourceCounts.Video ?? 0,
      actual: plan.statusCounts.active + plan.statusCounts.inactive,
      matches:
        (plan.sourceCounts.Video ?? 0) ===
        plan.statusCounts.active + plan.statusCounts.inactive,
    },
    {
      name: 'source-broadcasts-kind-dimension-count',
      expected: plan.sourceCounts.Video ?? 0,
      actual: plan.kindCounts.boardMeetings + plan.kindCounts.surveillance,
      matches:
        (plan.sourceCounts.Video ?? 0) ===
        plan.kindCounts.boardMeetings + plan.kindCounts.surveillance,
    },
    {
      name: 'source-broadcasts-pin-dimension-count',
      expected: plan.sourceCounts.Video ?? 0,
      actual: plan.pinCounts.null + plan.pinCounts.false + plan.pinCounts.true,
      matches:
        (plan.sourceCounts.Video ?? 0) ===
        plan.pinCounts.null + plan.pinCounts.false + plan.pinCounts.true,
    },
    {
      name: 'planned-disabled-broadcasts-public-route-count',
      expected: 0,
      actual: plan.featureEnabled ? 0 : plan.publicRoutes.length,
      matches: plan.featureEnabled || plan.publicRoutes.length === 0,
    },
  ]
}

export const createBroadcastsPreviewReconciler = (
  plan: BroadcastsPlan,
  transfer: BroadcastsObjectTransferReport,
): MigrationReconciler => ({
  reconcile: async ({ evidence }) => {
    const blockers = plan.issues.filter(
      ({ severity }) => severity === 'blocker',
    )
    return {
      verdict: 'preview',
      comparisons: [
        {
          name: 'planned-broadcasts-record-count',
          expected: plan.records.length,
          actual: evidence.extractedRecordCount,
          matches: plan.records.length === evidence.extractedRecordCount,
        },
        {
          name: 'unresolved-broadcasts-blocker-count',
          expected: 0,
          actual: blockers.length,
          matches: blockers.length === 0,
        },
        ...planComparisons(plan),
        ...objectComparisons(plan, transfer),
      ],
    }
  },
})

type MappingRow = {
  readonly mapping_key: string
  readonly scope_id: string
  readonly target_id: string
  readonly entity_type: string
  readonly legacy_id: string
}

type CheckpointRow = {
  readonly scope_id: string
  readonly manifest_checksum: string
  readonly revision: number
  readonly status: 'running' | 'completed'
  readonly cursor: string | null
  readonly extracted_record_count: number
  readonly loaded_record_count: number
  readonly source_checksum: string
  readonly target_checksum: string
}

const checkpointValue = (row: CheckpointRow): MigrationCheckpoint => ({
  scopeId: row.scope_id,
  manifestChecksum: row.manifest_checksum,
  revision: row.revision,
  status: row.status,
  cursor: row.cursor,
  extractedRecordCount: row.extracted_record_count,
  loadedRecordCount: row.loaded_record_count,
  sourceChecksum: row.source_checksum,
  targetChecksum: row.target_checksum,
})

const hasSourceIdentity = (
  record: MigrationRecord<BroadcastsMigrationValue>,
): boolean =>
  record.value.kind !== 'broadcast-about' || record.value.legacyAboutId !== null

export type BroadcastsApplyInspector = {
  readonly readFeatureEnabled: () => Promise<boolean>
  readonly readPublicRoutes?: (() => Promise<readonly string[]>) | undefined
}

export const createBroadcastsApplyReconciler = (
  client: Client,
  manifest: MigrationManifest,
  plan: BroadcastsPlan,
  transfer: BroadcastsObjectTransferReport,
  inspector: BroadcastsApplyInspector,
  copier?: BroadcastsTargetObjectCopier | undefined,
): MigrationReconciler => ({
  reconcile: async ({ scope, evidence }) => {
    try {
      await assertBroadcastsTenantIdentity(client, scope.municipalityId)
      const expected = materialize(manifest, plan.records)
      const actual = await readAllBroadcastsTargetValues(client)
      const expectedVideos = expected.flatMap(({ targetId, value }) =>
        value.kind === 'broadcast-video'
          ? [{ targetId, value: expectedBroadcastsVideoTargetValue(value) }]
          : [],
      )
      const expectedAbouts = expected.flatMap(({ value }) =>
        value.kind === 'broadcast-about'
          ? [expectedBroadcastsAboutTargetValue(value)]
          : [],
      )
      const expectedObjects = expected.flatMap(({ targetId, value }) =>
        value.kind === 'stored-object'
          ? [{ targetId, value: expectedBroadcastsObjectTargetValue(value) }]
          : [],
      )
      const expectedMappings = expected
        .filter(hasSourceIdentity)
        .map(({ mappingKey, targetId, identity }) => ({
          mapping_key: mappingKey,
          scope_id: scope.id,
          target_id: targetId,
          entity_type: identity.entityType,
          legacy_id: identity.legacyId,
        }))
      const actualMappings = (
        await client.query<MappingRow>({
          text: `select mapping_key, scope_id, target_id::text, entity_type,
                        legacy_id from legacy_identity_mappings
                 where scope_id = $1 order by mapping_key`,
          values: [scope.id],
        })
      ).rows
      const checkpointRow = (
        await client.query<CheckpointRow>({
          text: `select scope_id, manifest_checksum, revision, status, cursor,
                        extracted_record_count, loaded_record_count,
                        source_checksum, target_checksum
                 from legacy_migration_checkpoints where scope_id = $1`,
          values: [scope.id],
        })
      ).rows[0]
      if (checkpointRow?.status !== 'completed') {
        throw new Error('missing completed checkpoint')
      }
      const checkpoint = checkpointValue(checkpointRow)
      const featureEnabled = await inspector.readFeatureEnabled()
      if (typeof featureEnabled !== 'boolean')
        throw new Error('invalid feature state')
      const derivedRoutes = featureEnabled
        ? [
            '/broadcasts',
            ...actual.videos
              .filter(({ value }) => value.state === 'published')
              .map(({ targetId }) => `/broadcasts/${targetId}`),
          ].sort()
        : []
      const publicRoutes = inspector.readPublicRoutes
        ? await inspector.readPublicRoutes()
        : derivedRoutes
      const audit = (
        await client.query<{
          readonly municipality_id: string
          readonly feature_key: string
          readonly action: string
          readonly target_id: string
          readonly details: unknown
        }>({
          text: `select municipality_id::text, feature_key, action, target_id,
                        details from audit_events where id = $1`,
          values: [
            createDeterministicTargetId(manifest, {
              entityType: 'broadcasts-migration-audit',
              legacyId: String(plan.coreAssignment.assignmentId),
            }),
          ],
        })
      ).rows[0]
      const expectedAudit = {
        municipality_id: manifest.municipalityId,
        feature_key: 'broadcasts',
        action: 'broadcasts.legacy-import.completed',
        target_id: scope.id,
        details: {
          scopeId: scope.id,
          manifestChecksum: scope.manifestChecksum,
          extractedRecordCount: evidence.extractedRecordCount,
          loadedRecordCount: evidence.loadedRecordCount,
          sourceChecksum: evidence.sourceChecksum,
          targetChecksum: evidence.targetChecksum,
          featureEnabled: plan.featureEnabled,
          sourceVersion: plan.sourceAdapter.version,
          coreAssignmentId: plan.coreAssignment.assignmentId,
          sourceInventoryChecksum: plan.sourceInventoryChecksum,
          objectCount: plan.objects.length,
        },
      }
      const targetTransfer = await inspectBroadcastsTargetObjects({
        objects: plan.objects,
        transfer,
        ...(copier ? { copier } : {}),
      })
      const comparisons: ReconciliationComparison[] = [
        ...compareRows(
          'target-broadcasts-video',
          expectedVideos as unknown as readonly JsonValue[],
          actual.videos as unknown as readonly JsonValue[],
        ),
        ...compareRows(
          'target-broadcasts-about',
          expectedAbouts as unknown as readonly JsonValue[],
          actual.abouts as unknown as readonly JsonValue[],
        ),
        ...compareRows(
          'target-broadcasts-object-metadata',
          expectedObjects as unknown as readonly JsonValue[],
          actual.objects as unknown as readonly JsonValue[],
        ),
        ...compareRows(
          'target-broadcasts-mapping',
          expectedMappings as unknown as readonly JsonValue[],
          actualMappings as unknown as readonly JsonValue[],
        ),
        ...compareRows(
          'target-broadcasts-public-route',
          plan.publicRoutes as unknown as readonly JsonValue[],
          [...publicRoutes].sort() as unknown as readonly JsonValue[],
        ),
        ...compareRows(
          'target-broadcasts-completion-audit',
          [expectedAudit as unknown as JsonValue],
          audit ? [audit as unknown as JsonValue] : [],
        ),
        ...planComparisons(plan),
        ...objectComparisons(plan, targetTransfer),
        {
          name: 'target-broadcasts-feature-enabled',
          expected: String(plan.featureEnabled),
          actual: String(featureEnabled),
          matches: plan.featureEnabled === featureEnabled,
        },
        {
          name: 'target-broadcasts-checkpoint-scope',
          expected: scope.id,
          actual: checkpoint.scopeId,
          matches: scope.id === checkpoint.scopeId,
        },
        {
          name: 'target-broadcasts-checkpoint-manifest',
          expected: scope.manifestChecksum,
          actual: checkpoint.manifestChecksum,
          matches: scope.manifestChecksum === checkpoint.manifestChecksum,
        },
      ]
      return {
        verdict: comparisons.every(({ matches }) => matches)
          ? 'matched'
          : 'mismatched',
        comparisons,
      }
    } catch (error) {
      if (error instanceof BroadcastsImportError) throw error
      throw new BroadcastsImportError(
        'BROADCASTS_TARGET_SNAPSHOT_FAILED',
        'Broadcasts target reconciliation snapshot failed',
      )
    }
  },
})
