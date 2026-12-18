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
import { assertProzorroTendersTenantIdentity } from './postgres-prozorro-tenders-target'
import type {
  ProzorroTendersMigrationValue,
  ProzorroTendersPlan,
  ProzorroTendersPlanRecord,
} from './prozorro-tenders-model'
import {
  expectedProzorroTendersImportRunTargetValue,
  expectedProzorroTendersSettingsTargetValue,
  expectedProzorroTenderTargetValue,
  type ProzorroTendersImportRunTargetValue,
  type ProzorroTendersSettingsTargetValue,
  type ProzorroTenderTargetValue,
  readProzorroTendersImportRunTargetValue,
  readProzorroTendersSettingsTargetValue,
  readProzorroTenderTargetValue,
} from './prozorro-tenders-target-values'

type TenderRecord = ProzorroTendersPlanRecord & {
  readonly value: Extract<
    ProzorroTendersMigrationValue,
    { readonly kind: 'prozorro-tender' }
  >
}
type SettingsRecord = ProzorroTendersPlanRecord & {
  readonly value: Extract<
    ProzorroTendersMigrationValue,
    { readonly kind: 'prozorro-tenders-settings' }
  >
}
type ImportRunRecord = ProzorroTendersPlanRecord & {
  readonly value: Extract<
    ProzorroTendersMigrationValue,
    { readonly kind: 'prozorro-tenders-import-run' }
  >
}

type CheckpointEvidence = {
  readonly manifest_checksum: string
  readonly extracted_record_count: number
  readonly loaded_record_count: number
  readonly source_checksum: string
  readonly target_checksum: string
}

export type ProzorroTendersTargetInspector = {
  readonly assertTenant: (municipalityId: string) => Promise<void>
  readonly readSettings: () => Promise<ProzorroTendersSettingsTargetValue | null>
  readonly readImportRun: (
    id: string,
  ) => Promise<ProzorroTendersImportRunTargetValue | null>
  readonly readTender: (id: string) => Promise<ProzorroTenderTargetValue | null>
  readonly countRows: (
    table: 'settings' | 'import-runs' | 'tenders' | 'owners',
  ) => Promise<number>
  readonly readMappings: (scopeId: string) => Promise<readonly unknown[]>
  readonly readCheckpointEvidence: (
    scopeId: string,
  ) => Promise<CheckpointEvidence | null>
  readonly readCompletionAudit: (
    auditId: string,
    scopeId: string,
  ) => Promise<readonly unknown[]>
}

export const createPostgresProzorroTendersTargetInspector = (
  client: Client,
): ProzorroTendersTargetInspector => ({
  assertTenant: (municipalityId) =>
    assertProzorroTendersTenantIdentity(client, municipalityId),
  readSettings: () => readProzorroTendersSettingsTargetValue(client),
  readImportRun: (id) => readProzorroTendersImportRunTargetValue(client, id),
  readTender: (id) => readProzorroTenderTargetValue(client, id),
  countRows: async (table) => {
    const tableName =
      table === 'settings'
        ? 'prozorro_tender_settings'
        : table === 'import-runs'
          ? 'prozorro_tender_import_runs'
          : table === 'tenders'
            ? 'prozorro_tenders'
            : 'prozorro_tender_owners'
    return Number(
      (
        await client.query<{ readonly count: string }>(
          `select count(*)::text as count from ${tableName}`,
        )
      ).rows[0]?.count ?? '-1',
    )
  },
  readMappings: async (scopeId) =>
    (
      await client.query({
        text: `select mapping_key, scope_id, target_id::text, entity_type,
                      legacy_id
               from legacy_identity_mappings where scope_id = $1
               order by mapping_key`,
        values: [scopeId],
      })
    ).rows,
  readCheckpointEvidence: async (scopeId) =>
    (
      await client.query<CheckpointEvidence>({
        text: `select manifest_checksum, extracted_record_count,
                      loaded_record_count, source_checksum, target_checksum
               from legacy_migration_checkpoints where scope_id = $1`,
        values: [scopeId],
      })
    ).rows[0] ?? null,
  readCompletionAudit: async (auditId, scopeId) =>
    (
      await client.query({
        text: `select a.actor_type, a.actor_id::text, a.actor_subject,
                      a.actor_organization_id, a.actor_display_name,
                      a.system_actor, a.request_id,
                      a.municipality_id::text, a.feature_key, a.action,
                      a.target_type, a.target_id, a.details
               from audit_events a
               join legacy_migration_checkpoints c
                 on c.scope_id = a.target_id
               where a.id = $1 and c.scope_id = $2`,
        values: [auditId, scopeId],
      })
    ).rows,
})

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

const tenderRecords = (
  records: readonly ProzorroTendersPlanRecord[],
): readonly TenderRecord[] =>
  records.filter(
    (record): record is TenderRecord => record.value.kind === 'prozorro-tender',
  )

const singletonRecord = <Record extends ProzorroTendersPlanRecord>(
  records: readonly ProzorroTendersPlanRecord[],
  predicate: (record: ProzorroTendersPlanRecord) => record is Record,
  message: string,
): Record => {
  const selected = records.filter(predicate)
  if (selected.length !== 1 || !selected[0]) throw new Error(message)
  return selected[0]
}

const settingsRecord = (
  records: readonly ProzorroTendersPlanRecord[],
): SettingsRecord =>
  singletonRecord(
    records,
    (record): record is SettingsRecord =>
      record.value.kind === 'prozorro-tenders-settings',
    'Prozorro Tenders plan must contain one Settings record',
  )

const importRunRecord = (
  records: readonly ProzorroTendersPlanRecord[],
): ImportRunRecord =>
  singletonRecord(
    records,
    (record): record is ImportRunRecord =>
      record.value.kind === 'prozorro-tenders-import-run',
    'Prozorro Tenders plan must contain one snapshot import run',
  )

const expectedMappings = (
  manifest: MigrationManifest,
  records: readonly TenderRecord[],
) => {
  const scope = createMigrationScope(manifest)
  return records
    .map((record) => ({
      mapping_key: createLegacyMappingKey(manifest, record.identity),
      scope_id: scope.id,
      target_id: createDeterministicTargetId(manifest, record.identity),
      entity_type: record.identity.entityType,
      legacy_id: record.identity.legacyId,
    }))
    .sort((left, right) => left.mapping_key.localeCompare(right.mapping_key))
}

const addDecimal = (left: string, right: string): string => {
  const parts = (value: string): readonly [bigint, number] => {
    const [integer = '0', fraction = ''] = value.split('.')
    return [BigInt(`${integer}${fraction}`), fraction.length]
  }
  const [leftValue, leftScale] = parts(left)
  const [rightValue, rightScale] = parts(right)
  const scale = Math.max(leftScale, rightScale)
  const sum =
    leftValue * 10n ** BigInt(scale - leftScale) +
    rightValue * 10n ** BigInt(scale - rightScale)
  if (scale === 0) return sum.toString()
  const padded = sum.toString().padStart(scale + 1, '0')
  const integer = padded.slice(0, -scale)
  const fraction = padded.slice(-scale).replace(/0+$/u, '')
  return fraction ? `${integer}.${fraction}` : integer
}

const summarizeTenders = (tenders: readonly ProzorroTenderTargetValue[]) => {
  const status = new Map<string, number>()
  const edrpou = new Map<string, number>()
  const values = new Map<string, string>()
  for (const tender of tenders) {
    status.set(tender.status, (status.get(tender.status) ?? 0) + 1)
    edrpou.set(
      tender.procuringEntityEdrpou,
      (edrpou.get(tender.procuringEntityEdrpou) ?? 0) + 1,
    )
    if (tender.value) {
      const key = `${tender.statusGroup}:${tender.value.currency}`
      values.set(key, addDecimal(values.get(key) ?? '0', tender.value.amount))
    }
  }
  const sortedObject = <Value>(map: ReadonlyMap<string, Value>) =>
    Object.fromEntries(
      [...map.entries()].sort(([left], [right]) => left.localeCompare(right)),
    )
  return {
    statusCounts: sortedObject(status),
    edrpouCounts: sortedObject(edrpou),
    exactValueSums: sortedObject(values),
  }
}

const auditComparisons = async (
  inspector: ProzorroTendersTargetInspector,
  manifest: MigrationManifest,
  scopeId: string,
  plan: ProzorroTendersPlan,
): Promise<readonly ReconciliationComparison[]> => {
  const auditId = createDeterministicTargetId(manifest, {
    entityType: 'prozorro-tenders-migration-audit',
    legacyId: 'completed',
  })
  const checkpoint = await inspector.readCheckpointEvidence(scopeId)
  const expected = checkpoint
    ? [
        {
          actor_type: 'system',
          actor_id: null,
          actor_subject: null,
          actor_organization_id: null,
          actor_display_name: null,
          system_actor: 'legacy-migration',
          request_id: `legacy-prozorro:${checkpoint.manifest_checksum.slice(0, 24)}`,
          municipality_id: manifest.municipalityId,
          feature_key: 'prozorro-tenders',
          action: 'prozorro-tenders.legacy-import.completed',
          target_type: 'migration-scope',
          target_id: scopeId,
          details: {
            scopeId,
            manifestChecksum: checkpoint.manifest_checksum,
            extractedRecordCount: checkpoint.extracted_record_count,
            loadedRecordCount: checkpoint.loaded_record_count,
            sourceChecksum: checkpoint.source_checksum,
            targetChecksum: checkpoint.target_checksum,
            featureEnabled: plan.featureEnabled,
            sourceVersion: plan.sourceVersion,
            coreAssignmentId: plan.coreAssignment.assignmentId,
            sourceTenderCount: plan.counts.sourceTenders,
            sourceSettingsCount: plan.counts.sourceSettings,
            sourceUpdaterCount: plan.counts.sourceUpdaters,
            sourceInventoryChecksum: plan.sourceInventoryChecksum,
          },
        },
      ]
    : []
  const actual = await inspector.readCompletionAudit(auditId, scopeId)
  return compareRows(
    'target-prozorro-tenders-completion-audit',
    expected as unknown as readonly JsonValue[],
    actual as unknown as readonly JsonValue[],
  )
}

export const createProzorroTendersPreviewReconciler = (
  plan: ProzorroTendersPlan,
): MigrationReconciler => ({
  reconcile: async () => {
    const blockers = plan.issues.filter(
      ({ severity }) => severity === 'blocker',
    ).length
    const comparisons: ReconciliationComparison[] = [
      {
        name: 'source-tender-disposition-count',
        expected: plan.counts.sourceTenders,
        actual: plan.counts.mappedTenders,
        matches: plan.counts.sourceTenders === plan.counts.mappedTenders,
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
        name: 'owner-disposition-count',
        expected: plan.counts.sourceTenders,
        actual:
          plan.counts.mappedOwners +
          plan.counts.edrpouOnlyOwners +
          plan.counts.ownerlessTenders,
        matches:
          plan.counts.sourceTenders ===
          plan.counts.mappedOwners +
            plan.counts.edrpouOnlyOwners +
            plan.counts.ownerlessTenders,
      },
      {
        name: 'unresolved-blocker-count',
        expected: 0,
        actual: blockers,
        matches: blockers === 0,
      },
    ]
    return { verdict: 'preview', comparisons }
  },
})

export const createProzorroTendersApplyReconciler = (
  inspector: ProzorroTendersTargetInspector,
  manifest: MigrationManifest,
  plan: ProzorroTendersPlan,
): MigrationReconciler => ({
  reconcile: async ({ scope }) => {
    await inspector.assertTenant(scope.municipalityId)
    const settings = settingsRecord(plan.records)
    const run = importRunRecord(plan.records)
    const tenders = tenderRecords(plan.records)
    const expectedSettings = expectedProzorroTendersSettingsTargetValue(
      settings.value,
    )
    const actualSettings = await inspector.readSettings()
    const expectedRun = expectedProzorroTendersImportRunTargetValue(run.value)
    const actualRun = await inspector.readImportRun(run.value.id)
    const expectedTenders = tenders.map((record) => ({
      id: createDeterministicTargetId(manifest, record.identity),
      value: expectedProzorroTenderTargetValue(record.value),
    }))
    const actualTenders: {
      readonly id: string
      readonly value: ProzorroTenderTargetValue
    }[] = []
    for (const expected of expectedTenders) {
      const actual = await inspector.readTender(expected.id)
      if (actual) actualTenders.push({ id: expected.id, value: actual })
    }
    const expectedOwnerCount = expectedTenders.reduce(
      (count, tender) => count + tender.value.owners.length,
      0,
    )
    const expectedSummary = summarizeTenders(
      expectedTenders.map(({ value }) => value),
    )
    const actualSummary = summarizeTenders(
      actualTenders.map(({ value }) => value),
    )
    const settingsCount = await inspector.countRows('settings')
    const importRunCount = await inspector.countRows('import-runs')
    const tenderCount = await inspector.countRows('tenders')
    const ownerCount = await inspector.countRows('owners')
    const comparisons: ReconciliationComparison[] = [
      ...compareRows(
        'target-prozorro-tenders-settings',
        [expectedSettings as unknown as JsonValue],
        actualSettings ? [actualSettings as unknown as JsonValue] : [],
      ),
      {
        name: 'target-prozorro-tenders-full-settings-count',
        expected: 1,
        actual: settingsCount,
        matches: settingsCount === 1,
      },
      ...compareRows(
        'target-prozorro-tenders-import-run',
        [expectedRun as unknown as JsonValue],
        actualRun ? [actualRun as unknown as JsonValue] : [],
      ),
      {
        name: 'target-prozorro-tenders-full-import-run-count',
        expected: 1,
        actual: importRunCount,
        matches: importRunCount === 1,
      },
      ...compareRows(
        'target-prozorro-tender',
        expectedTenders as unknown as readonly JsonValue[],
        actualTenders as unknown as readonly JsonValue[],
      ),
      {
        name: 'target-prozorro-tenders-full-tender-count',
        expected: expectedTenders.length,
        actual: tenderCount,
        matches: tenderCount === expectedTenders.length,
      },
      {
        name: 'target-prozorro-tenders-full-owner-count',
        expected: expectedOwnerCount,
        actual: ownerCount,
        matches: ownerCount === expectedOwnerCount,
      },
      ...compareRows(
        'target-prozorro-tenders-status-distribution',
        [expectedSummary.statusCounts as unknown as JsonValue],
        [actualSummary.statusCounts as unknown as JsonValue],
      ),
      ...compareRows(
        'target-prozorro-tenders-edrpou-distribution',
        [expectedSummary.edrpouCounts as unknown as JsonValue],
        [actualSummary.edrpouCounts as unknown as JsonValue],
      ),
      ...compareRows(
        'target-prozorro-tenders-exact-value-sums',
        [expectedSummary.exactValueSums as unknown as JsonValue],
        [actualSummary.exactValueSums as unknown as JsonValue],
      ),
      ...compareRows(
        'target-prozorro-tenders-mapping',
        expectedMappings(manifest, tenders) as unknown as readonly JsonValue[],
        (await inspector.readMappings(scope.id)) as readonly JsonValue[],
      ),
      ...(await auditComparisons(inspector, manifest, scope.id, plan)),
    ]
    return {
      verdict: comparisons.every(({ matches }) => matches)
        ? 'matched'
        : 'mismatched',
      comparisons,
    }
  },
})
