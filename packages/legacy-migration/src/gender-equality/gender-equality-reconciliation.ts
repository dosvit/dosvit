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
  GenderEqualityMigrationValue,
  GenderEqualityPlan,
  GenderEqualityPlanRecord,
} from './gender-equality-model'
import {
  expectedGenderEqualitySectionTargetValue,
  expectedGenderEqualitySettingsTargetValue,
  readGenderEqualitySectionTargetValue,
  readGenderEqualitySettingsTargetValue,
} from './gender-equality-target-values'
import { assertGenderEqualityTenantIdentity } from './postgres-gender-equality-target'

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

const sectionRecords = (records: readonly GenderEqualityPlanRecord[]) =>
  records.filter(
    (
      record,
    ): record is GenderEqualityPlanRecord & {
      readonly value: Extract<
        GenderEqualityMigrationValue,
        { readonly kind: 'gender-equality-section' }
      >
    } => record.value.kind === 'gender-equality-section',
  )

const settingsRecord = (records: readonly GenderEqualityPlanRecord[]) => {
  const settings = records.filter(
    (
      record,
    ): record is GenderEqualityPlanRecord & {
      readonly value: Extract<
        GenderEqualityMigrationValue,
        { readonly kind: 'gender-equality-settings' }
      >
    } => record.value.kind === 'gender-equality-settings',
  )
  if (settings.length !== 1 || !settings[0]) {
    throw new Error('Gender Equality plan must contain one Settings record')
  }
  return settings[0]
}

const expectedMappings = (
  manifest: MigrationManifest,
  records: readonly GenderEqualityPlanRecord[],
) => {
  const scope = createMigrationScope(manifest)
  return records
    .filter((record) =>
      record.value.kind === 'gender-equality-section'
        ? record.value.legacyArticleId !== null
        : record.value.legacySettingsId !== null,
    )
    .map((record) => ({
      mapping_key: createLegacyMappingKey(manifest, record.identity),
      scope_id: scope.id,
      target_id: createDeterministicTargetId(manifest, record.identity),
      entity_type: record.identity.entityType,
      legacy_id: record.identity.legacyId,
    }))
    .sort((left, right) => left.mapping_key.localeCompare(right.mapping_key))
}

const auditComparisons = async (
  client: Client,
  manifest: MigrationManifest,
  scopeId: string,
  plan: GenderEqualityPlan,
): Promise<readonly ReconciliationComparison[]> => {
  const auditId = createDeterministicTargetId(manifest, {
    entityType: 'gender-equality-migration-audit',
    legacyId: 'completed',
  })
  const actual = (
    await client.query<{
      readonly actor_type: string
      readonly actor_id: string | null
      readonly actor_subject: string | null
      readonly actor_organization_id: string | null
      readonly actor_display_name: string | null
      readonly system_actor: string | null
      readonly request_id: string | null
      readonly municipality_id: string
      readonly feature_key: string
      readonly action: string
      readonly target_type: string | null
      readonly target_id: string | null
      readonly details: unknown
    }>({
      text: `select a.actor_type, a.actor_id::text, a.actor_subject,
                    a.actor_organization_id, a.actor_display_name,
                    a.system_actor, a.request_id, a.municipality_id::text,
                    a.feature_key, a.action, a.target_type, a.target_id,
                    a.details
             from audit_events a
             join legacy_migration_checkpoints c
               on c.scope_id = a.target_id
             where a.id = $1 and c.scope_id = $2`,
      values: [auditId, scopeId],
    })
  ).rows
  const checkpoint = (
    await client.query<{
      readonly manifest_checksum: string
      readonly extracted_record_count: number
      readonly loaded_record_count: number
      readonly source_checksum: string
      readonly target_checksum: string
    }>({
      text: `select manifest_checksum, extracted_record_count,
                    loaded_record_count, source_checksum, target_checksum
             from legacy_migration_checkpoints where scope_id = $1`,
      values: [scopeId],
    })
  ).rows[0]
  const expected = [
    {
      actor_type: 'system',
      actor_id: null,
      actor_subject: null,
      actor_organization_id: null,
      actor_display_name: null,
      system_actor: 'legacy-migration',
      request_id: checkpoint
        ? `legacy-gender-equality:${checkpoint.manifest_checksum.slice(0, 24)}`
        : null,
      municipality_id: manifest.municipalityId,
      feature_key: 'gender-equality',
      action: 'gender-equality.legacy-import.completed',
      target_type: 'migration-scope',
      target_id: scopeId,
      details: checkpoint
        ? {
            scopeId,
            manifestChecksum: checkpoint.manifest_checksum,
            extractedRecordCount: checkpoint.extracted_record_count,
            loadedRecordCount: checkpoint.loaded_record_count,
            sourceChecksum: checkpoint.source_checksum,
            targetChecksum: checkpoint.target_checksum,
            featureEnabled: plan.featureEnabled,
            sourceVersion: plan.sourceVersion,
            coreAssignmentId: plan.coreAssignment.assignmentId,
            sourceArticleCount: plan.counts.sourceArticles,
            sourceSettingsCount: plan.counts.sourceSettings,
            sourceInventoryChecksum: plan.sourceInventoryChecksum,
          }
        : null,
    },
  ]
  return compareRows(
    'target-gender-equality-completion-audit',
    expected as unknown as readonly JsonValue[],
    actual as unknown as readonly JsonValue[],
  )
}

export const createGenderEqualityPreviewReconciler = (
  plan: GenderEqualityPlan,
): MigrationReconciler => ({
  reconcile: async () => {
    const blockerCount = plan.issues.filter(
      ({ severity }) => severity === 'blocker',
    ).length
    return {
      verdict: 'preview',
      comparisons: [
        {
          name: 'planned-section-count',
          expected: 10,
          actual: sectionRecords(plan.records).length,
          matches: sectionRecords(plan.records).length === 10,
        },
        {
          name: 'planned-settings-count',
          expected: 1,
          actual: plan.records.length - sectionRecords(plan.records).length,
          matches:
            plan.records.length - sectionRecords(plan.records).length === 1,
        },
        {
          name: 'source-article-disposition-count',
          expected: plan.counts.sourceArticles,
          actual: plan.counts.mappedArticles + plan.counts.unknownArticles,
          matches:
            plan.counts.sourceArticles ===
            plan.counts.mappedArticles + plan.counts.unknownArticles,
        },
        {
          name: 'source-settings-disposition-count',
          expected: plan.counts.sourceSettings,
          actual: plan.counts.selectedSettings + plan.counts.discardedSettings,
          matches:
            plan.counts.sourceSettings ===
            plan.counts.selectedSettings + plan.counts.discardedSettings,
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

export const createGenderEqualityApplyReconciler = (
  client: Client,
  manifest: MigrationManifest,
  plan: GenderEqualityPlan,
): MigrationReconciler => ({
  reconcile: async ({ scope }) => {
    await assertGenderEqualityTenantIdentity(client, scope.municipalityId)
    const expectedSections = sectionRecords(plan.records).map(({ value }) =>
      expectedGenderEqualitySectionTargetValue(value),
    )
    const actualSections = []
    for (const { key } of expectedSections) {
      const value = await readGenderEqualitySectionTargetValue(client, key)
      if (value !== null) actualSections.push(value)
    }
    const expectedSettings = expectedGenderEqualitySettingsTargetValue(
      settingsRecord(plan.records).value,
    )
    const actualSettings = await readGenderEqualitySettingsTargetValue(client)
    const sectionCount = Number(
      (
        await client.query<{ readonly count: string }>(
          'select count(*)::text as count from gender_equality_sections',
        )
      ).rows[0]?.count ?? '-1',
    )
    const settingsCount = Number(
      (
        await client.query<{ readonly count: string }>(
          'select count(*)::text as count from gender_equality_settings',
        )
      ).rows[0]?.count ?? '-1',
    )
    const publishedKeys = (
      await client.query<{ readonly key: string }>(
        `select key from gender_equality_sections
         where is_published = true order by key`,
      )
    ).rows.map(({ key }) => key)
    const expectedPublishedKeys = [...plan.publishedSectionKeys].sort()
    const expectedMappingRows = expectedMappings(manifest, plan.records)
    const actualMappingRows = (
      await client.query({
        text: `select mapping_key, scope_id, target_id::text, entity_type,
                      legacy_id
               from legacy_identity_mappings where scope_id = $1
               order by mapping_key`,
        values: [scope.id],
      })
    ).rows
    const comparisons: ReconciliationComparison[] = [
      ...compareRows(
        'target-gender-equality-section',
        expectedSections as unknown as readonly JsonValue[],
        actualSections as unknown as readonly JsonValue[],
      ),
      {
        name: 'target-gender-equality-full-section-count',
        expected: 10,
        actual: sectionCount,
        matches: sectionCount === 10,
      },
      ...compareRows(
        'target-gender-equality-settings',
        [expectedSettings as unknown as JsonValue],
        actualSettings ? [actualSettings as unknown as JsonValue] : [],
      ),
      {
        name: 'target-gender-equality-full-settings-count',
        expected: 1,
        actual: settingsCount,
        matches: settingsCount === 1,
      },
      ...compareRows(
        'target-gender-equality-published-key',
        expectedPublishedKeys as unknown as readonly JsonValue[],
        publishedKeys as unknown as readonly JsonValue[],
      ),
      ...compareRows(
        'target-gender-equality-mapping',
        expectedMappingRows as unknown as readonly JsonValue[],
        actualMappingRows as unknown as readonly JsonValue[],
      ),
      ...(await auditComparisons(client, manifest, scope.id, plan)),
    ]
    return {
      verdict: comparisons.every(({ matches }) => matches)
        ? 'matched'
        : 'mismatched',
      comparisons,
    }
  },
})
