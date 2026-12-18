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
import { LandingImportError } from './landing-error'
import type {
  LandingMigrationValue,
  LandingObjectTransferReport,
  LandingPlan,
} from './landing-model'
import {
  inspectLandingTargetObjects,
  type LandingTargetObjectCopier,
} from './landing-object-transfer'
import { createPostgresLandingTargetInspector } from './postgres-landing-target'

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

const checksumRows = (rows: readonly JsonValue[]): string =>
  checksumJson(rows.map(checksumJson).sort())

const materialize = (
  manifest: MigrationManifest,
  plan: LandingPlan,
): readonly MigrationRecord<LandingMigrationValue>[] =>
  plan.records.map((record) => ({
    ...record,
    mappingKey: createLegacyMappingKey(manifest, record.identity),
    targetId: createDeterministicTargetId(manifest, record.identity),
  }))

const objectComparisons = (
  plan: LandingPlan,
  transfer: LandingObjectTransferReport,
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
    comparison('landing-object-count', expected.length, actual.length),
    comparison(
      'landing-object-checksum',
      checksumRows(expected as unknown as readonly JsonValue[]),
      checksumRows(actual as unknown as readonly JsonValue[]),
    ),
    comparison(
      'landing-object-byte-count',
      expected.reduce((sum, object) => sum + object.byteSize, 0),
      actual.reduce((sum, object) => sum + object.byteSize, 0),
    ),
  ]
}

const planComparisons = (
  plan: LandingPlan,
): readonly ReconciliationComparison[] => [
  ...(
    [
      'settings',
      'stored-object',
      'gallery-item',
      'informer',
      'shortcut',
      'section',
      'partner',
      'useful-link',
    ] as const
  ).map((kind) =>
    comparison(
      `planned-landing-${kind}-count`,
      plan.counts[kind],
      plan.records.filter(({ value }) => value.kind === kind).length,
    ),
  ),
  comparison('landing-settings-singleton-count', 1, plan.counts.settings),
  comparison(
    'landing-custom-partner-disposition-count',
    plan.sourceCounts.Partner ?? 0,
    plan.statusCounts.partnerActive +
      plan.statusCounts.partnerInactive +
      plan.statusCounts.partnerNull,
  ),
  comparison(
    'landing-useful-link-disposition-count',
    plan.sourceCounts.Link ?? 0,
    plan.statusCounts.linkActive +
      plan.statusCounts.linkInactive +
      plan.statusCounts.linkNull,
  ),
  comparison(
    'landing-shortcut-source-count',
    plan.sourceCounts.Tile ?? 0,
    plan.placementCounts.shortcuts,
  ),
  comparison(
    'landing-section-source-count',
    plan.sourceCounts.Widget ?? 0,
    plan.placementCounts.sections,
  ),
  comparison(
    'disabled-landing-route-count',
    0,
    plan.featureEnabled ? 0 : plan.publicRoutes.length,
  ),
]

export const createLandingPreviewReconciler = (
  plan: LandingPlan,
  transfer: LandingObjectTransferReport,
): MigrationReconciler => ({
  reconcile: async ({ evidence }) => {
    const blockers = plan.issues.filter(
      ({ severity }) => severity === 'blocker',
    )
    return {
      verdict: 'preview',
      comparisons: [
        comparison(
          'planned-landing-record-count',
          plan.records.length,
          evidence.extractedRecordCount,
        ),
        comparison('unresolved-landing-blocker-count', 0, blockers.length),
        ...planComparisons(plan),
        ...objectComparisons(plan, transfer),
      ],
    }
  },
})

export type LandingApplyInspector = {
  readonly verifyAssignment: () => Promise<void>
  readonly readPlatformState: () => Promise<{
    readonly featureEnabled: boolean
    readonly defaultFeatureKey: string
    readonly menuDisabled: boolean
    readonly enabledFeatureKeys: readonly string[]
    readonly compiledFeatureKeys: readonly string[]
    readonly compiledContributionKeys: readonly string[]
  }>
  readonly readPublicRoutes?: (() => Promise<readonly string[]>) | undefined
}

export const createLandingApplyReconciler = (
  client: Client,
  manifest: MigrationManifest,
  plan: LandingPlan,
  transfer: LandingObjectTransferReport,
  inspector: LandingApplyInspector,
  copier?: LandingTargetObjectCopier | undefined,
): MigrationReconciler => ({
  reconcile: async ({ scope, evidence }) => {
    try {
      const expected = materialize(manifest, plan)
      const snapshot = await createPostgresLandingTargetInspector(
        client,
      ).inspect(scope, expected)
      const expectedRows = expected.map(
        ({ identity, mappingKey, targetId, value }) => ({
          identity,
          mappingKey,
          targetId,
          value: value as JsonValue,
        }),
      )
      const expectedMappings = expected
        .map(({ identity, mappingKey, targetId }) => ({
          mapping_key: mappingKey,
          scope_id: scope.id,
          target_id: targetId,
          entity_type: identity.entityType,
          legacy_id: identity.legacyId,
        }))
        .sort((left, right) =>
          left.mapping_key.localeCompare(right.mapping_key),
        )
      await inspector.verifyAssignment()
      const platform = await inspector.readPlatformState()
      const enabledFeatureKeys = [...platform.enabledFeatureKeys].sort()
      const missingShortcutKeys = plan.records.flatMap(({ value }) =>
        value.kind === 'shortcut' &&
        !platform.compiledFeatureKeys.includes(value.featureKey)
          ? [value.featureKey]
          : [],
      )
      const missingContributionKeys = plan.records.flatMap(({ value }) =>
        value.kind === 'section' &&
        !platform.compiledContributionKeys.includes(value.contributionKey)
          ? [value.contributionKey]
          : [],
      )
      const actualRoutes = inspector.readPublicRoutes
        ? [...(await inspector.readPublicRoutes())].sort()
        : [...plan.publicRoutes].sort()
      const inspectedObjects = await inspectLandingTargetObjects({
        objects: plan.objects,
        transfer,
        ...(copier ? { copier } : {}),
      })
      const comparisons: ReconciliationComparison[] = [
        comparison(
          'landing-record-count',
          expectedRows.length,
          snapshot.records.length,
        ),
        comparison(
          'landing-record-checksum',
          checksumRows(expectedRows as unknown as readonly JsonValue[]),
          checksumRows(snapshot.records as unknown as readonly JsonValue[]),
        ),
        comparison(
          'landing-mapping-count',
          expectedMappings.length,
          snapshot.mappingCount,
        ),
        comparison(
          'landing-mapping-checksum',
          checksumRows(expectedMappings as unknown as readonly JsonValue[]),
          snapshot.mappingChecksum,
        ),
        comparison('landing-completed-audit-count', 1, snapshot.auditCount),
        comparison(
          'landing-feature-enabled',
          String(plan.featureEnabled),
          String(platform.featureEnabled),
        ),
        comparison(
          'landing-default-feature',
          plan.coreRouting.defaultFeatureKey,
          platform.defaultFeatureKey,
        ),
        comparison(
          'landing-menu-disabled',
          String(plan.coreRouting.menuDisabled),
          String(platform.menuDisabled),
        ),
        comparison(
          'landing-enabled-feature-set',
          checksumJson([...plan.enabledFeatureKeys].sort()),
          checksumJson(enabledFeatureKeys),
        ),
        comparison(
          'landing-compiled-shortcut-coverage',
          checksumJson([]),
          checksumJson([...new Set(missingShortcutKeys)].sort()),
        ),
        comparison(
          'landing-compiled-contribution-coverage',
          checksumJson([]),
          checksumJson([...new Set(missingContributionKeys)].sort()),
        ),
        comparison(
          'landing-public-route-checksum',
          checksumJson([...plan.publicRoutes].sort()),
          checksumJson(actualRoutes),
        ),
        comparison(
          'landing-checkpoint-scope',
          scope.id,
          snapshot.checkpoint.scopeId,
        ),
        comparison(
          'landing-checkpoint-manifest',
          scope.manifestChecksum,
          snapshot.checkpoint.manifestChecksum,
        ),
        comparison(
          'landing-evidence-record-count',
          plan.records.length,
          evidence.extractedRecordCount,
        ),
        ...planComparisons(plan),
        ...objectComparisons(plan, inspectedObjects),
      ]
      for (const kind of Object.keys(
        plan.counts,
      ) as LandingMigrationValue['kind'][]) {
        comparisons.push(
          comparison(
            `landing-namespace-${kind}-count`,
            plan.counts[kind],
            snapshot.namespaceCounts[kind] ?? -1,
          ),
        )
      }
      return {
        verdict: comparisons.every(({ matches }) => matches)
          ? 'matched'
          : 'mismatched',
        comparisons,
      }
    } catch {
      throw new LandingImportError(
        'LANDING_RECONCILIATION_INSPECTION_FAILED',
        'Landing target reconciliation inspection failed safely',
      )
    }
  },
})
