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
import { assertServicesTenantIdentity } from './postgres-services-target'
import type {
  ServicesMigrationValue,
  ServicesObjectTransferReport,
  ServicesPlan,
  ServicesPlanRecord,
} from './services-model'
import {
  inspectServicesTargetObjects,
  type ServicesTargetObjectCopier,
} from './services-object-transfer'
import { readServicesTargetValue } from './services-target-values'

type ExpectedRow = {
  readonly id: string
  readonly value: ServicesMigrationValue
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
  plan: ServicesPlan,
  kind: ServicesMigrationValue['kind'],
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
    const value = await readServicesTargetValue(client, row.id, row.value)
    if (value) {
      rows.push({ id: row.id, value })
    }
  }
  return rows
}

const targetKindCount = async (
  client: Client,
  kind: ServicesMigrationValue['kind'],
): Promise<number> => {
  const queryByKind = {
    settings: `select count(*)::text as count from service_catalog_settings`,
    section: `select count(*)::text as count from service_catalog_sections`,
    service: `select count(*)::text as count from citizen_services`,
    'online-link': `select count(*)::text as count from citizen_service_online_links`,
    'regulatory-link': `select count(*)::text as count from citizen_service_regulatory_links`,
    rate: `select count(*)::text as count from citizen_service_rates`,
    'stored-object': `select count(*)::text as count from stored_objects where owner_feature = 'services'`,
    template: `select count(*)::text as count from citizen_service_templates`,
    'provider-link': `select count(*)::text as count from citizen_service_provider_links`,
    'document-link': `select count(*)::text as count from citizen_service_document_links`,
  } as const satisfies Readonly<Record<ServicesMigrationValue['kind'], string>>
  const count = (
    await client.query<{ readonly count: string }>(queryByKind[kind])
  ).rows[0]?.count
  return Number(count ?? '-1')
}

const expectedMappings = (
  manifest: MigrationManifest,
  records: readonly ServicesPlanRecord[],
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
  plan: ServicesPlan,
  transfer: ServicesObjectTransferReport,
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
    {
      name: 'verified-template-object-count',
      expected: expected.length,
      actual: actual.length,
      matches: expected.length === actual.length,
    },
    {
      name: 'verified-template-object-checksum',
      expected: checksumJson(expected as unknown as JsonValue),
      actual: checksumJson(actual as unknown as JsonValue),
      matches:
        checksumJson(expected as unknown as JsonValue) ===
        checksumJson(actual as unknown as JsonValue),
    },
    {
      name: 'verified-template-byte-count',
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
  const sectionRows = await client.query<{ readonly slug: string }>({
    text: `select section.slug
           from service_catalog_sections section
           left join service_catalog_sections parent on parent.id = section.parent_id
           where section.state = 'published'
             and (section.parent_id is null or parent.state = 'published')
           order by section.slug`,
  })
  const serviceRows = await client.query<{
    readonly section_slug: string
    readonly service_slug: string
  }>({
    text: `select section.slug as section_slug, service.slug as service_slug
           from citizen_services service
           join service_catalog_sections section on section.id = service.section_id
           left join service_catalog_sections parent on parent.id = section.parent_id
           where service.state = 'published' and service.kind = 'internal'
             and section.state = 'published' and service.slug is not null
             and (section.parent_id is null or parent.state = 'published')
           order by section.slug, service.slug`,
  })
  const actualRoutes = [
    '/services',
    ...sectionRows.rows.map(({ slug }) => `/services/${slug}`),
    ...serviceRows.rows.map(
      ({ section_slug, service_slug }) =>
        `/services/${section_slug}/${service_slug}`,
    ),
  ].sort()
  return compareRows(
    'published-public-route',
    expectedRoutes as unknown as readonly JsonValue[],
    actualRoutes as unknown as readonly JsonValue[],
  )
}

const tariffFreshnessComparisons = async (
  client: Client,
  plan: ServicesPlan,
  manifest: MigrationManifest,
): Promise<readonly ReconciliationComparison[]> => {
  const comparisons: ReconciliationComparison[] = []
  for (const service of plan.records.filter(
    (
      record,
    ): record is ServicesPlanRecord & {
      readonly value: Extract<ServicesMigrationValue, { kind: 'service' }>
    } => record.value.kind === 'service',
  )) {
    const serviceId = createDeterministicTargetId(manifest, service.identity)
    const expected = plan.records
      .filter(
        (
          record,
        ): record is ServicesPlanRecord & {
          readonly value: Extract<ServicesMigrationValue, { kind: 'rate' }>
        } =>
          record.value.kind === 'rate' && record.value.serviceId === serviceId,
      )
      .map(({ value }) => value.updatedAt)
      .sort()
      .at(-1)
    const actual = (
      await client.query<{ readonly updated_at: Date | string | null }>({
        text: `select max(updated_at) as updated_at
               from citizen_service_rates where service_id = $1`,
        values: [serviceId],
      })
    ).rows[0]?.updated_at
    const actualIso = actual ? new Date(actual).toISOString() : 'none'
    comparisons.push({
      name: `tariff-updated-at-${serviceId}`,
      expected: expected ?? 'none',
      actual: actualIso,
      matches: (expected ?? 'none') === actualIso,
    })
  }
  return comparisons
}

const migrationAuditComparisons = async (
  client: Client,
  manifest: MigrationManifest,
  scopeId: string,
): Promise<readonly ReconciliationComparison[]> => {
  const auditId = createDeterministicTargetId(manifest, {
    entityType: 'services-migration-audit',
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
  const actual = rows[0]
  const expected = {
    municipality_id: manifest.municipalityId,
    feature_key: 'services',
    action: 'services.legacy-import.completed',
    target_id: scopeId,
  }
  return compareRows(
    'target-services-completion-audit',
    [expected as unknown as JsonValue],
    actual ? [actual as unknown as JsonValue] : [],
  )
}

export const createServicesPreviewReconciler = (
  plan: ServicesPlan,
  transfer: ServicesObjectTransferReport,
): MigrationReconciler => ({
  reconcile: async () => {
    const blockerCount = plan.issues.filter(
      ({ severity }) => severity === 'blocker',
    ).length
    return {
      verdict: 'preview',
      comparisons: [
        {
          name: 'planned-settings-count',
          expected: 1,
          actual: plan.counts.settings,
          matches: plan.counts.settings === 1,
        },
        {
          name: 'planned-section-count',
          expected: plan.counts.sections,
          actual: plan.records.filter(({ value }) => value.kind === 'section')
            .length,
          matches:
            plan.counts.sections ===
            plan.records.filter(({ value }) => value.kind === 'section').length,
        },
        {
          name: 'planned-service-count',
          expected: plan.counts.services,
          actual: plan.records.filter(({ value }) => value.kind === 'service')
            .length,
          matches:
            plan.counts.services ===
            plan.records.filter(({ value }) => value.kind === 'service').length,
        },
        {
          name: 'unresolved-blocker-count',
          expected: 0,
          actual: blockerCount,
          matches: blockerCount === 0,
        },
        ...objectComparisons(plan, transfer),
      ],
    }
  },
})

export const createServicesApplyReconciler = (
  client: Client,
  manifest: MigrationManifest,
  plan: ServicesPlan,
  transfer: ServicesObjectTransferReport,
  copier?: ServicesTargetObjectCopier | undefined,
): MigrationReconciler => ({
  reconcile: async ({ scope }) => {
    await assertServicesTenantIdentity(client, scope.municipalityId)
    const targetTransfer = await inspectServicesTargetObjects({
      objects: plan.objects,
      transfer,
      ...(copier ? { copier } : {}),
    })
    const comparisons: ReconciliationComparison[] = []
    for (const kind of [
      'settings',
      'section',
      'service',
      'online-link',
      'regulatory-link',
      'rate',
      'stored-object',
      'template',
      'provider-link',
      'document-link',
    ] as const) {
      const expected = expectedRows(manifest, plan, kind)
      const actual = await readExpectedRows(client, expected)
      comparisons.push(
        ...compareRows(
          `target-services-${kind}`,
          expected as unknown as readonly JsonValue[],
          actual as unknown as readonly JsonValue[],
        ),
      )
      const fullCount = await targetKindCount(client, kind)
      comparisons.push({
        name: `target-services-${kind}-full-table-count`,
        expected: expected.length,
        actual: fullCount,
        matches: expected.length === fullCount,
      })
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
        'target-services-mapping',
        expectedMappingRows as unknown as readonly JsonValue[],
        actualMappingRows as unknown as readonly JsonValue[],
      ),
      ...objectComparisons(plan, targetTransfer),
      ...(await routeComparisons(client, plan.routes)),
      ...(await tariffFreshnessComparisons(client, plan, manifest)),
      ...(await migrationAuditComparisons(client, manifest, scope.id)),
    )
    return {
      verdict: comparisons.every(({ matches }) => matches)
        ? 'matched'
        : 'mismatched',
      comparisons,
    }
  },
})
