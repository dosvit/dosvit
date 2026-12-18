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
import type {
  LinksMigrationValue,
  LinksPlan,
  LinksPlanRecord,
} from './links-model'
import { readLinksTargetValue } from './links-target-values'
import { assertLinksTenantIdentity } from './postgres-links-target'

type ExpectedRow = {
  readonly id: string
  readonly value: LinksMigrationValue
}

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

const expectedRows = (
  manifest: MigrationManifest,
  records: readonly LinksPlanRecord[],
): readonly ExpectedRow[] =>
  records.map((record) => ({
    id: createDeterministicTargetId(manifest, record.identity),
    value: record.value,
  }))

const actualRows = async (
  client: Client,
  expected: readonly ExpectedRow[],
): Promise<readonly ExpectedRow[]> => {
  const rows: ExpectedRow[] = []
  for (const row of expected) {
    const value = await readLinksTargetValue(client, row.id)
    if (value) {
      rows.push({ id: row.id, value })
    }
  }
  return rows
}

const expectedMappings = (
  manifest: MigrationManifest,
  records: readonly LinksPlanRecord[],
) => {
  const scope = createMigrationScope(manifest)
  return records.map((record) => ({
    mapping_key: createLegacyMappingKey(manifest, record.identity),
    scope_id: scope.id,
    target_id: createDeterministicTargetId(manifest, record.identity),
    entity_type: record.identity.entityType,
    legacy_id: record.identity.legacyId,
  }))
}

const migrationAuditComparisons = async (
  client: Client,
  manifest: MigrationManifest,
  scopeId: string,
): Promise<readonly ReconciliationComparison[]> => {
  const auditId = createDeterministicTargetId(manifest, {
    entityType: 'links-migration-audit',
    legacyId: 'completed',
  })
  const rows = (
    await client.query<{
      readonly municipality_id: string
      readonly feature_key: string
      readonly action: string
      readonly target_id: string | null
    }>({
      text: `select municipality_id::text, feature_key, action, target_id
             from audit_events where id = $1`,
      values: [auditId],
    })
  ).rows
  const expected = {
    municipality_id: manifest.municipalityId,
    feature_key: 'links',
    action: 'links.legacy-import.completed',
    target_id: scopeId,
  }
  return compareRows(
    'target-links-completion-audit',
    [expected as unknown as JsonValue],
    rows as unknown as readonly JsonValue[],
  )
}

export const createLinksPreviewReconciler = (
  plan: LinksPlan,
): MigrationReconciler => ({
  reconcile: async () => {
    const blockerCount = plan.issues.filter(
      ({ severity }) => severity === 'blocker',
    ).length
    return {
      verdict: 'preview',
      comparisons: [
        {
          name: 'planned-link-count',
          expected: plan.counts.links,
          actual: plan.records.length,
          matches: plan.counts.links === plan.records.length,
        },
        {
          name: 'selected-ukrainian-translation-count',
          expected: plan.counts.links,
          actual: plan.counts.selectedUkrainianTranslations,
          matches:
            plan.counts.links === plan.counts.selectedUkrainianTranslations,
        },
        {
          name: 'unresolved-blocker-count',
          expected: 0,
          actual: blockerCount,
          matches: blockerCount === 0,
        },
      ],
    }
  },
})

export const createLinksApplyReconciler = (
  client: Client,
  manifest: MigrationManifest,
  plan: LinksPlan,
): MigrationReconciler => ({
  reconcile: async ({ scope }) => {
    await assertLinksTenantIdentity(client, scope.municipalityId)
    const expected = expectedRows(manifest, plan.records)
    const actual = await actualRows(client, expected)
    const fullCount = Number(
      (
        await client.query<{ readonly count: string }>(
          'select count(*)::text as count from links_external_links',
        )
      ).rows[0]?.count ?? '-1',
    )
    const activeIds = (
      await client.query<{ readonly id: string }>(
        `select id::text from links_external_links
         where is_active = true order by created_at, id`,
      )
    ).rows.map(({ id }) => id)
    const expectedActiveIds = expected
      .filter(({ value }) => value.isActive)
      .map(({ id }) => id)
    const expectedMappingRows = expectedMappings(manifest, plan.records)
    const actualMappingRows = (
      await client.query({
        text: `select mapping_key, scope_id, target_id::text, entity_type,
                      legacy_id
               from legacy_identity_mappings where scope_id = $1`,
        values: [scope.id],
      })
    ).rows

    const comparisons: ReconciliationComparison[] = [
      ...compareRows(
        'target-links-row',
        expected as unknown as readonly JsonValue[],
        actual as unknown as readonly JsonValue[],
      ),
      {
        name: 'target-links-full-table-count',
        expected: expected.length,
        actual: fullCount,
        matches: expected.length === fullCount,
      },
      ...compareRows(
        'target-links-public-active-id',
        expectedActiveIds as unknown as readonly JsonValue[],
        activeIds as unknown as readonly JsonValue[],
      ),
      ...compareRows(
        'target-links-mapping',
        expectedMappingRows as unknown as readonly JsonValue[],
        actualMappingRows as unknown as readonly JsonValue[],
      ),
      ...(await migrationAuditComparisons(client, manifest, scope.id)),
    ]

    return {
      verdict: comparisons.every(({ matches }) => matches)
        ? 'matched'
        : 'mismatched',
      comparisons,
    }
  },
})
