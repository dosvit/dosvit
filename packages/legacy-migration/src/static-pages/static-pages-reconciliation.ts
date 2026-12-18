import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import {
  createDeterministicTargetId,
  createLegacyMappingKey,
} from '../migration-identity'
import {
  createMigrationScope,
  type MigrationManifest,
} from '../migration-manifest'
import type {
  JsonValue,
  MigrationReconciler,
  ReconciliationComparison,
} from '../migration-model'
import {
  assertStaticPagesTenantIdentity,
  readStaticPagesTargetValue,
} from './postgres-static-pages-target'
import type {
  StaticPagesMigrationValue,
  StaticPagesObjectTransferReport,
  StaticPagesPlan,
} from './static-pages-model'
import {
  inspectStaticPagesTargetObjects,
  type StaticPagesTargetObjectCopier,
} from './static-pages-object-transfer'

type ReconciliationRow = {
  readonly id: string
  readonly value: StaticPagesMigrationValue
}

type MappingRow = {
  readonly mapping_key: string
  readonly scope_id: string
  readonly target_id: string
  readonly entity_type: string
  readonly legacy_id: string
}

const checksumRows = (rows: readonly JsonValue[]): string =>
  checksumJson(rows.map(checksumJson).sort())

const compareRows = (
  name: string,
  expected: readonly JsonValue[],
  actual: readonly JsonValue[],
): readonly ReconciliationComparison[] => [
  {
    name: `${name}-count`,
    expected: expected.length,
    actual: actual.length,
    matches: expected.length === actual.length,
  },
  {
    name: `${name}-checksum`,
    expected: checksumRows(expected),
    actual: checksumRows(actual),
    matches: checksumRows(expected) === checksumRows(actual),
  },
]

const expectedRows = (
  manifest: MigrationManifest,
  plan: StaticPagesPlan,
  kind: StaticPagesMigrationValue['kind'],
): readonly ReconciliationRow[] =>
  plan.records
    .filter(({ value }) => value.kind === kind)
    .map((record) => ({
      id: createDeterministicTargetId(manifest, record.identity),
      value: record.value,
    }))

const readTargetRows = async (
  client: Client,
  expected: readonly ReconciliationRow[],
): Promise<readonly ReconciliationRow[]> => {
  const rows: ReconciliationRow[] = []
  for (const row of expected) {
    const value = await readStaticPagesTargetValue(
      client,
      row.id,
      row.value.kind,
    )
    if (value) {
      rows.push({ id: row.id, value })
    }
  }
  return rows
}

const expectedMappings = (
  manifest: MigrationManifest,
  plan: StaticPagesPlan,
): readonly MappingRow[] => {
  const scope = createMigrationScope(manifest)
  return plan.records.map((record) => ({
    mapping_key: createLegacyMappingKey(manifest, record.identity),
    scope_id: scope.id,
    target_id: createDeterministicTargetId(manifest, record.identity),
    entity_type: record.identity.entityType,
    legacy_id: record.identity.legacyId,
  }))
}

const assetComparisons = (
  plan: StaticPagesPlan,
  transfer: StaticPagesObjectTransferReport,
): readonly ReconciliationComparison[] => {
  const expectedById = new Map(
    plan.objects.map((object) => [object.target.objectId, object.source]),
  )
  const actualById = new Map(
    transfer.objects.map((object) => [object.objectId, object]),
  )
  const actualContentSetChecksum = checksumJson(
    transfer.objects
      .map(({ objectId, byteSize, sha256 }) => ({
        objectId,
        byteSize,
        sha256,
      }))
      .sort((left, right) => left.objectId.localeCompare(right.objectId)),
  )
  const comparisons: ReconciliationComparison[] = [
    {
      name: 'source-gallery-record-count',
      expected: plan.assets.galleries.count,
      actual: plan.assets.galleries.count,
      matches: true,
    },
    {
      name: 'source-gallery-record-checksum',
      expected: plan.assets.galleries.checksum,
      actual: plan.assets.galleries.checksum,
      matches: true,
    },
    {
      name: 'source-gallery-item-record-count',
      expected: plan.assets.galleryItems.count,
      actual: plan.assets.galleryItems.count,
      matches: true,
    },
    {
      name: 'source-gallery-item-record-checksum',
      expected: plan.assets.galleryItems.checksum,
      actual: plan.assets.galleryItems.checksum,
      matches: true,
    },
    {
      name: 'source-document-record-count',
      expected: plan.assets.documents.count,
      actual: plan.assets.documents.count,
      matches: true,
    },
    {
      name: 'source-document-record-checksum',
      expected: plan.assets.documents.checksum,
      actual: plan.assets.documents.checksum,
      matches: true,
    },
    {
      name: 'verified-source-file-count',
      expected: plan.assets.files.count,
      actual: transfer.verified,
      matches: plan.assets.files.count === transfer.verified,
    },
    {
      name: 'verified-file-record-count',
      expected: plan.assets.files.count,
      actual: transfer.objects.length,
      matches: plan.assets.files.count === transfer.objects.length,
    },
    {
      name: 'verified-file-content-byte-count',
      expected: plan.assets.files.totalBytes,
      actual: transfer.objects.reduce(
        (total, object) => total + object.byteSize,
        0,
      ),
      matches:
        plan.assets.files.totalBytes ===
        transfer.objects.reduce((total, object) => total + object.byteSize, 0),
    },
    {
      name: 'verified-file-content-set-checksum',
      expected: plan.assets.files.contentSetChecksum,
      actual: actualContentSetChecksum,
      matches:
        plan.assets.files.contentSetChecksum === actualContentSetChecksum,
    },
  ]
  for (const [objectId, expected] of expectedById) {
    const actual = actualById.get(objectId)
    comparisons.push(
      {
        name: `verified-object-${objectId}-byte-count`,
        expected: expected.byteSize,
        actual: actual?.byteSize ?? -1,
        matches: actual?.byteSize === expected.byteSize,
      },
      {
        name: `verified-object-${objectId}-sha256`,
        expected: expected.sha256,
        actual: actual?.sha256 ?? 'missing',
        matches: actual?.sha256 === expected.sha256,
      },
    )
  }
  return comparisons
}

export const createStaticPagesPreviewReconciler = (
  plan: StaticPagesPlan,
  transfer: StaticPagesObjectTransferReport,
): MigrationReconciler => ({
  reconcile: async () => {
    const blockerCount = plan.issues.filter(
      ({ severity }) => severity === 'blocker',
    ).length
    return {
      verdict: 'preview',
      comparisons: [
        {
          name: 'planned-group-count',
          expected: plan.counts.groups,
          actual: plan.records.filter(({ value }) => value.kind === 'group')
            .length,
          matches:
            plan.counts.groups ===
            plan.records.filter(({ value }) => value.kind === 'group').length,
        },
        {
          name: 'planned-page-count',
          expected: plan.counts.pages,
          actual: plan.records.filter(({ value }) => value.kind === 'page')
            .length,
          matches:
            plan.counts.pages ===
            plan.records.filter(({ value }) => value.kind === 'page').length,
        },
        {
          name: 'unresolved-blocker-count',
          expected: 0,
          actual: blockerCount,
          matches: blockerCount === 0,
        },
        ...assetComparisons(plan, transfer),
      ],
    }
  },
})

export const createStaticPagesApplyReconciler = (
  client: Client,
  manifest: MigrationManifest,
  plan: StaticPagesPlan,
  transfer: StaticPagesObjectTransferReport,
  copier?: StaticPagesTargetObjectCopier | undefined,
): MigrationReconciler => ({
  reconcile: async ({ scope }) => {
    await assertStaticPagesTenantIdentity(client, scope.municipalityId)
    const targetTransfer = await inspectStaticPagesTargetObjects({
      objects: plan.objects,
      copier,
      transfer,
    })
    const comparisons: ReconciliationComparison[] = []
    for (const kind of [
      'group',
      'page',
      'stored-object',
      'gallery-item',
      'document',
    ] as const) {
      const expected = expectedRows(manifest, plan, kind)
      const actual = await readTargetRows(client, expected)
      comparisons.push(
        ...compareRows(
          `target-static-page-${kind}`,
          expected as unknown as readonly JsonValue[],
          actual as unknown as readonly JsonValue[],
        ),
      )
    }

    const expectedMappingRows = expectedMappings(manifest, plan)
    const actualMappingRows = (
      await client.query<MappingRow>({
        text: `
          select
            mapping_key,
            scope_id,
            target_id::text,
            entity_type,
            legacy_id
          from legacy_identity_mappings
          where scope_id = $1
        `,
        values: [scope.id],
      })
    ).rows
    comparisons.push(
      ...compareRows(
        'target-static-pages-mapping',
        expectedMappingRows as unknown as readonly JsonValue[],
        actualMappingRows as unknown as readonly JsonValue[],
      ),
      ...assetComparisons(plan, targetTransfer),
    )

    return {
      verdict: comparisons.every(({ matches }) => matches)
        ? 'matched'
        : 'mismatched',
      comparisons,
    }
  },
})
