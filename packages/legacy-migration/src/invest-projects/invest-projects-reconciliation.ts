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
  MigrationEvidence,
  MigrationReconciler,
  ReconciliationComparison,
} from '../migration-model'
import type {
  InvestmentProjectsMigrationValue,
  InvestmentProjectsObjectTransferReport,
  InvestmentProjectsPlan,
  InvestmentProjectsPlanRecord,
} from './invest-projects-model'
import {
  type InvestmentProjectsTargetObjectCopier,
  inspectInvestmentProjectsTargetObjects,
} from './invest-projects-object-transfer'
import { readInvestmentProjectsTargetValue } from './invest-projects-target-values'
import { assertInvestmentProjectsTenantIdentity } from './postgres-invest-projects-target'

type ExpectedRow = {
  readonly id: string
  readonly value: InvestmentProjectsMigrationValue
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
  plan: InvestmentProjectsPlan,
  kind: InvestmentProjectsMigrationValue['kind'],
): readonly ExpectedRow[] =>
  plan.records
    .filter(({ value }) => value.kind === kind)
    .map((record) => ({
      id: createDeterministicTargetId(manifest, record.identity),
      value: record.value,
    }))

const readExpectedRows = async (
  client: Client,
  expected: readonly ExpectedRow[],
): Promise<readonly ExpectedRow[]> => {
  const rows: ExpectedRow[] = []
  for (const row of expected) {
    const value = await readInvestmentProjectsTargetValue(
      client,
      row.id,
      row.value,
    )
    if (value) {
      rows.push({ id: row.id, value })
    }
  }
  return rows
}

const targetKindCount = async (
  client: Client,
  kind: InvestmentProjectsMigrationValue['kind'],
): Promise<number> => {
  const queryByKind = {
    category:
      'select count(*)::text as count from investment_project_categories',
    'funding-source':
      'select count(*)::text as count from investment_project_funding_sources',
    tag: 'select count(*)::text as count from investment_project_tags',
    'stored-object':
      "select count(*)::text as count from stored_objects where owner_feature = 'invest-projects'",
    project: 'select count(*)::text as count from investment_projects',
    address: 'select count(*)::text as count from investment_project_addresses',
    'project-tag':
      'select count(*)::text as count from investment_project_project_tags',
    'gallery-item':
      'select count(*)::text as count from investment_project_gallery_items',
    document:
      'select count(*)::text as count from investment_project_documents',
  } as const satisfies Readonly<
    Record<InvestmentProjectsMigrationValue['kind'], string>
  >
  return Number(
    (await client.query<{ readonly count: string }>(queryByKind[kind])).rows[0]
      ?.count ?? '-1',
  )
}

const expectedMappings = (
  manifest: MigrationManifest,
  records: readonly InvestmentProjectsPlanRecord[],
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

const objectComparisons = (
  plan: InvestmentProjectsPlan,
  transfer: InvestmentProjectsObjectTransferReport,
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
      'verified-invest-project-object',
      expected as unknown as readonly JsonValue[],
      actual as unknown as readonly JsonValue[],
    ),
    {
      name: 'verified-invest-project-object-byte-count',
      expected: expected.reduce((sum, object) => sum + object.byteSize, 0),
      actual: actual.reduce((sum, object) => sum + object.byteSize, 0),
      matches:
        expected.reduce((sum, object) => sum + object.byteSize, 0) ===
        actual.reduce((sum, object) => sum + object.byteSize, 0),
    },
  ]
}

const routeComparisons = async (
  client: Client,
  expectedRoutes: readonly string[],
): Promise<readonly ReconciliationComparison[]> => {
  const rows = await client.query<{ readonly slug: string }>(`
    select project.slug
    from investment_projects project
    join investment_project_categories category on category.id = project.category_id
    left join investment_project_funding_sources funding
      on funding.id = project.funding_source_id
    where project.lifecycle = 'published'
      and category.is_active
      and (project.funding_source_id is null or funding.is_active)
    order by project.slug
  `)
  const actualRoutes = [
    '/invest-projects',
    ...rows.rows.map(({ slug }) => `/invest-projects/${slug}`),
  ].sort()
  return compareRows(
    'intended-invest-project-route',
    expectedRoutes as unknown as readonly JsonValue[],
    actualRoutes as unknown as readonly JsonValue[],
  )
}

const budgetComparisons = async (
  client: Client,
  plan: InvestmentProjectsPlan,
): Promise<readonly ReconciliationComparison[]> => {
  const row = (
    await client.query<{
      readonly count: string
      readonly minimum: string | null
      readonly maximum: string | null
      readonly sum: string | null
    }>(`
      select count(*)::text as count,
             min(budget_amount)::text as minimum,
             max(budget_amount)::text as maximum,
             sum(budget_amount)::text as sum
      from investment_projects
    `)
  ).rows[0]
  const actual = {
    count: Number(row?.count ?? '-1'),
    minimum: row?.minimum ?? '0',
    maximum: row?.maximum ?? '0',
    sum: row?.sum ?? '0',
  }
  return compareRows(
    'investment-project-budget-aggregate',
    [plan.budget as unknown as JsonValue],
    [actual as unknown as JsonValue],
  )
}

const auditComparisons = async (
  client: Client,
  manifest: MigrationManifest,
  scopeId: string,
  evidence: MigrationEvidence,
  featureEnabled: boolean,
): Promise<readonly ReconciliationComparison[]> => {
  const auditId = createDeterministicTargetId(manifest, {
    entityType: 'investment-project-migration-audit',
    legacyId: 'completed',
  })
  const row = (
    await client.query<{
      readonly municipality_id: string
      readonly feature_key: string
      readonly action: string
      readonly target_id: string | null
      readonly details: unknown
    }>({
      text: `select municipality_id::text, feature_key, action, target_id, details
             from audit_events where id = $1`,
      values: [auditId],
    })
  ).rows[0]
  const expected = {
    municipality_id: manifest.municipalityId,
    feature_key: 'invest-projects',
    action: 'invest-projects.legacy-import.completed',
    target_id: scopeId,
    details: {
      scopeId,
      manifestChecksum: createMigrationScope(manifest).manifestChecksum,
      extractedRecordCount: evidence.extractedRecordCount,
      loadedRecordCount: evidence.loadedRecordCount,
      sourceChecksum: evidence.sourceChecksum,
      targetChecksum: evidence.targetChecksum,
      featureEnabled,
    },
  }
  return compareRows(
    'target-invest-projects-completion-audit',
    [expected as unknown as JsonValue],
    row ? [row as unknown as JsonValue] : [],
  )
}

export const createInvestmentProjectsPreviewReconciler = (
  plan: InvestmentProjectsPlan,
  transfer: InvestmentProjectsObjectTransferReport,
): MigrationReconciler => ({
  reconcile: async () => {
    const blockers = plan.issues.filter(
      ({ severity }) => severity === 'blocker',
    )
    return {
      verdict: 'preview',
      comparisons: [
        {
          name: 'planned-investment-project-count',
          expected: plan.counts.project,
          actual: plan.records.filter(({ value }) => value.kind === 'project')
            .length,
          matches:
            plan.counts.project ===
            plan.records.filter(({ value }) => value.kind === 'project').length,
        },
        {
          name: 'planned-address-decision-count',
          expected: plan.counts.project,
          actual: plan.addressDecisions.length,
          matches: plan.counts.project === plan.addressDecisions.length,
        },
        {
          name: 'unresolved-blocker-count',
          expected: 0,
          actual: blockers.length,
          matches: blockers.length === 0,
        },
        ...objectComparisons(plan, transfer),
      ],
    }
  },
})

export const createInvestmentProjectsApplyReconciler = (
  client: Client,
  manifest: MigrationManifest,
  plan: InvestmentProjectsPlan,
  transfer: InvestmentProjectsObjectTransferReport,
  copier?: InvestmentProjectsTargetObjectCopier | undefined,
): MigrationReconciler => ({
  reconcile: async ({ scope, evidence }) => {
    await assertInvestmentProjectsTenantIdentity(client, scope.municipalityId)
    const targetTransfer = await inspectInvestmentProjectsTargetObjects({
      objects: plan.objects,
      transfer,
      ...(copier ? { copier } : {}),
    })
    const comparisons: ReconciliationComparison[] = []
    for (const kind of [
      'category',
      'funding-source',
      'tag',
      'stored-object',
      'project',
      'address',
      'project-tag',
      'gallery-item',
      'document',
    ] as const) {
      const expected = expectedRows(manifest, plan, kind)
      const actual = await readExpectedRows(client, expected)
      const fullCount = await targetKindCount(client, kind)
      comparisons.push(
        ...compareRows(
          `target-invest-projects-${kind}`,
          expected as unknown as readonly JsonValue[],
          actual as unknown as readonly JsonValue[],
        ),
        {
          name: `target-invest-projects-${kind}-full-table-count`,
          expected: expected.length,
          actual: fullCount,
          matches: expected.length === fullCount,
        },
      )
    }
    const expectedMappingRows = expectedMappings(manifest, plan.records)
    const actualMappingRows = (
      await client.query({
        text: `select mapping_key, scope_id, target_id::text, entity_type,
                      legacy_id
               from legacy_identity_mappings where scope_id = $1`,
        values: [scope.id],
      })
    ).rows
    comparisons.push(
      ...compareRows(
        'target-invest-projects-mapping',
        expectedMappingRows as unknown as readonly JsonValue[],
        actualMappingRows as unknown as readonly JsonValue[],
      ),
      ...objectComparisons(plan, targetTransfer),
      ...(await routeComparisons(client, plan.routes)),
      ...(await budgetComparisons(client, plan)),
      ...(await auditComparisons(
        client,
        manifest,
        scope.id,
        evidence,
        plan.featureEnabled,
      )),
    )
    return {
      verdict: comparisons.every(({ matches }) => matches)
        ? 'matched'
        : 'mismatched',
      comparisons,
    }
  },
})
