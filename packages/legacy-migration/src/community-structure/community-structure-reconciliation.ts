import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import {
  createDeterministicTargetId,
  createLegacyMappingKey,
} from '../migration-identity'
import type { MigrationManifest } from '../migration-manifest'
import type {
  JsonValue,
  MigrationReconciler,
  MigrationRecord,
  ReconciliationComparison,
} from '../migration-model'
import type {
  CommunityStructureMigrationValue,
  CommunityStructureObjectTransferReport,
  CommunityStructurePlan,
} from './community-structure-model'
import {
  type CommunityStructureTargetObjectCopier,
  inspectCommunityStructureTargetObjects,
} from './community-structure-object-transfer'
import { readCommunityStructureTargetValue } from './community-structure-target-values'
import { assertCommunityStructureTenantIdentity } from './postgres-community-structure-target'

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

const comparison = (
  name: string,
  expected: number | string,
  actual: number | string,
): ReconciliationComparison => ({
  name,
  expected,
  actual,
  matches: expected === actual,
})

const materializePlan = (
  manifest: MigrationManifest,
  plan: CommunityStructurePlan,
): readonly MigrationRecord<CommunityStructureMigrationValue>[] =>
  plan.records.map((prepared) => ({
    ...prepared,
    mappingKey: createLegacyMappingKey(manifest, prepared.identity),
    targetId: createDeterministicTargetId(manifest, prepared.identity),
  }))

const targetValues = async (
  client: Client,
  records: readonly MigrationRecord<CommunityStructureMigrationValue>[],
): Promise<readonly JsonValue[]> => {
  const values: JsonValue[] = []
  for (const record of records) {
    const value = await readCommunityStructureTargetValue(client, record)
    if (value) values.push({ targetId: record.targetId, value } as JsonValue)
  }
  return values
}

const expectedMappings = (
  records: readonly MigrationRecord<CommunityStructureMigrationValue>[],
  scopeId: string,
) =>
  records.flatMap(({ identity, mappingKey, targetId, value }) =>
    value.kind === 'community-structure-hierarchy' ||
    value.kind === 'community-structure-unit-document'
      ? []
      : [
          {
            mapping_key: mappingKey,
            scope_id: scopeId,
            target_id: targetId,
            entity_type: identity.entityType,
            legacy_id: identity.legacyId,
          },
        ],
  )

const planComparisons = (
  plan: CommunityStructurePlan,
): readonly ReconciliationComparison[] => {
  const count = (kind: CommunityStructureMigrationValue['kind']) =>
    plan.records.filter(({ value }) => value.kind === kind).length
  const kinds = [
    'community-structure-stored-object',
    'community-structure-unit',
    'community-structure-hierarchy',
    'community-structure-elected-term',
    'community-structure-unit-file',
    'community-structure-unit-report',
    'community-structure-unit-document',
  ] as const
  return [
    ...kinds.map((kind) =>
      comparison(`planned-${kind}-count`, plan.counts[kind], count(kind)),
    ),
    comparison(
      'source-community-structure-unit-disposition-count',
      plan.sourceCounts.Unit ?? 0,
      count('community-structure-unit'),
    ),
    comparison(
      'community-structure-hierarchy-unit-cardinality',
      count('community-structure-unit'),
      count('community-structure-hierarchy'),
    ),
    comparison(
      'community-structure-kind-dimension-count',
      plan.sourceCounts.Unit ?? 0,
      plan.kindCounts.person + plan.kindCounts.department,
    ),
    comparison(
      'community-structure-status-dimension-count',
      plan.sourceCounts.Unit ?? 0,
      plan.statusCounts.active + plan.statusCounts.inactive,
    ),
    comparison(
      'disabled-community-structure-route-count',
      0,
      plan.featureEnabled ? 0 : plan.publicRoutes.length,
    ),
  ]
}

const objectRows = (
  objects: CommunityStructureObjectTransferReport['objects'],
): readonly JsonValue[] =>
  [...objects]
    .sort((left, right) => left.objectId.localeCompare(right.objectId))
    .map((value) => value as JsonValue)

export const createCommunityStructurePreviewReconciler = (
  plan: CommunityStructurePlan,
  objectTransfer: CommunityStructureObjectTransferReport,
): MigrationReconciler => ({
  reconcile: async ({ evidence }) => {
    const blockers = plan.issues.filter(
      ({ severity }) => severity === 'blocker',
    )
    const expectedObjects = plan.objects.map((object) => ({
      objectId: object.target.objectId,
      byteSize: object.source.byteSize,
      sha256: object.source.sha256,
    }))
    return {
      verdict: 'preview',
      comparisons: [
        comparison(
          'planned-community-structure-record-count',
          plan.records.length,
          evidence.extractedRecordCount,
        ),
        comparison(
          'unresolved-community-structure-blocker-count',
          0,
          blockers.length,
        ),
        comparison(
          'community-structure-objects-verified',
          plan.objects.length,
          objectTransfer.verified,
        ),
        ...compareRows(
          'community-structure-object-bytes',
          objectRows(expectedObjects),
          objectRows(objectTransfer.objects),
        ),
        ...planComparisons(plan),
      ],
    }
  },
})

export type CommunityStructureApplyInspector = {
  readonly readFeatureEnabled: () => Promise<boolean>
  readonly readPublicRoutes: () => Promise<readonly string[]>
  readonly objectTransfer: CommunityStructureObjectTransferReport
  readonly objectCopier: CommunityStructureTargetObjectCopier
  readonly objectNamespacePrefix: string
}

const targetCounts = async (
  client: Client,
): Promise<Readonly<Record<string, number>>> =>
  (
    await client.query<Readonly<Record<string, number>>>(`select
      (select count(*)::int from community_structure_units) as units,
      (select count(*)::int from community_structure_elected_terms) as terms,
      (select count(*)::int from stored_objects
        where owner_feature = 'community-structure') as objects,
      (select count(*)::int from community_structure_units
        where photo_object_id is not null) as photos,
      (select count(*)::int from community_structure_unit_files) as files,
      (select count(*)::int from community_structure_unit_reports) as reports,
      (select count(*)::int from community_structure_unit_documents) as documents`)
  ).rows[0] ?? {}

export const createCommunityStructureApplyReconciler = (
  client: Client,
  manifest: MigrationManifest,
  plan: CommunityStructurePlan,
  inspector: CommunityStructureApplyInspector,
): MigrationReconciler => ({
  reconcile: async ({ scope, evidence }) => {
    try {
      await assertCommunityStructureTenantIdentity(client, scope.municipalityId)
      const records = materializePlan(manifest, plan)
      const expectedValues = records.map(
        ({ targetId, value }) => ({ targetId, value }) as JsonValue,
      )
      const actualValues = await targetValues(client, records)
      const expectedMappingRows = expectedMappings(records, scope.id)
      const actualMappingRows = (
        await client.query({
          text: `select mapping_key, scope_id, target_id::text, entity_type,
                        legacy_id from legacy_identity_mappings
                 where scope_id = $1 order by mapping_key`,
          values: [scope.id],
        })
      ).rows
      const counts = await targetCounts(client)
      const featureEnabled = await inspector.readFeatureEnabled()
      const routes = [...(await inspector.readPublicRoutes())].sort()
      const expectedRoutes = [...plan.publicRoutes].sort()
      const auditId = createDeterministicTargetId(manifest, {
        entityType: 'community-structure-migration-audit',
        legacyId: 'completed',
      })
      const auditRows = (
        await client.query({
          text: `select municipality_id::text, feature_key, action, target_id,
                        details
                 from audit_events where id = $1`,
          values: [auditId],
        })
      ).rows
      const expectedAuditDetails = {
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
        objectInventoryChecksum: checksumJson(
          plan.objects as unknown as JsonValue,
        ),
      }
      const expectedAudit = [
        {
          municipality_id: manifest.municipalityId,
          feature_key: 'community-structure',
          action: 'community-structure.legacy-import.completed',
          target_id: scope.id,
          details: expectedAuditDetails,
        },
      ]
      const targetObjects = await inspectCommunityStructureTargetObjects({
        objects: plan.objects,
        copier: inspector.objectCopier,
        namespacePrefix: inspector.objectNamespacePrefix,
        transfer: inspector.objectTransfer,
      })
      const expectedObjects = plan.objects.map((object) => ({
        objectId: object.target.objectId,
        byteSize: object.source.byteSize,
        sha256: object.source.sha256,
      }))
      const comparisons: ReconciliationComparison[] = [
        ...planComparisons(plan),
        ...compareRows(
          'target-community-structure-value',
          expectedValues,
          actualValues,
        ),
        ...compareRows(
          'target-community-structure-mapping',
          expectedMappingRows as unknown as readonly JsonValue[],
          actualMappingRows as unknown as readonly JsonValue[],
        ),
        comparison(
          'target-community-structure-unit-count',
          plan.counts['community-structure-unit'],
          counts.units ?? -1,
        ),
        comparison(
          'target-community-structure-term-count',
          plan.counts['community-structure-elected-term'],
          counts.terms ?? -1,
        ),
        comparison(
          'target-community-structure-object-count',
          plan.counts['community-structure-stored-object'],
          counts.objects ?? -1,
        ),
        comparison(
          'target-community-structure-photo-count',
          plan.mediaCounts.photos,
          counts.photos ?? -1,
        ),
        comparison(
          'target-community-structure-file-count',
          plan.counts['community-structure-unit-file'],
          counts.files ?? -1,
        ),
        comparison(
          'target-community-structure-report-count',
          plan.counts['community-structure-unit-report'],
          counts.reports ?? -1,
        ),
        comparison(
          'target-community-structure-document-count',
          plan.counts['community-structure-unit-document'],
          counts.documents ?? -1,
        ),
        ...compareRows(
          'target-community-structure-object-bytes',
          objectRows(expectedObjects),
          objectRows(targetObjects.objects),
        ),
        comparison(
          'target-community-structure-feature-state',
          plan.featureEnabled ? 'enabled' : 'disabled',
          featureEnabled ? 'enabled' : 'disabled',
        ),
        ...compareRows(
          'target-community-structure-public-routes',
          expectedRoutes as unknown as readonly JsonValue[],
          routes as unknown as readonly JsonValue[],
        ),
        ...compareRows(
          'target-community-structure-completion-audit',
          expectedAudit as unknown as readonly JsonValue[],
          auditRows as unknown as readonly JsonValue[],
        ),
      ]
      return {
        verdict: comparisons.every(({ matches }) => matches)
          ? 'matched'
          : 'mismatched',
        comparisons,
      }
    } catch {
      return {
        verdict: 'mismatched',
        comparisons: [
          {
            name: 'target-community-structure-inspection',
            expected: 'readable exact target state',
            actual: 'inspection failed',
            matches: false,
          },
        ],
      }
    }
  },
})
