import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import type {
  JsonValue,
  MigrationReconciler,
  MigrationRecord,
  ReconciliationComparison,
  ReconciliationReport,
} from '../migration-model'
import type {
  CalendarMigrationValue,
  CalendarObjectTransferReport,
  CalendarPlan,
} from './calendar-model'
import {
  type CalendarTargetObjectCopier,
  inspectCalendarTargetObjects,
} from './calendar-object-transfer'
import { readCalendarTargetValue } from './calendar-target-values'
import { createCalendarCompletionAuditDescriptor } from './postgres-calendar-target'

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

const valueChecksum = (value: CalendarMigrationValue): string =>
  checksumJson(value as unknown as JsonValue)

const expectedValueChecksum = (
  records: readonly MigrationRecord<CalendarMigrationValue>[],
): string =>
  checksumJson(
    records.map(({ targetId, value }) => ({
      targetId,
      checksum: valueChecksum(value),
    })) as unknown as JsonValue,
  )

const actualValueChecksum = async (
  client: Client,
  records: readonly MigrationRecord<CalendarMigrationValue>[],
): Promise<{ readonly checksum: string; readonly missing: number }> => {
  const values: { readonly targetId: string; readonly checksum: string }[] = []
  let missing = 0
  for (const record of records) {
    const actual = await readCalendarTargetValue(client, record)
    if (!actual) {
      missing += 1
      continue
    }
    values.push({ targetId: record.targetId, checksum: valueChecksum(actual) })
  }
  return { checksum: checksumJson(values as unknown as JsonValue), missing }
}

const targetCounts = async (
  client: Client,
): Promise<Readonly<Record<string, number>>> => {
  const row = (
    await client.query<Readonly<Record<string, number>>>(`select
      (select count(*)::int from calendar_event_types) as types,
      (select count(*)::int from calendar_event_tags) as tags,
      (select count(*)::int from calendar_events) as events,
      (select count(*)::int from calendar_event_tag_links) as event_tags,
      (select count(*)::int from calendar_event_gallery_items) as gallery,
      (select count(*)::int from calendar_event_attachments) as attachments,
      (select count(*)::int from calendar_event_inline_images) as inline_images,
      (select count(*)::int from stored_objects
        where owner_feature = 'calendar') as objects`)
  ).rows[0]
  return row ?? {}
}

const mappingsChecksum = async (
  client: Client,
  scopeId: string,
): Promise<{ readonly count: number; readonly checksum: string }> => {
  const rows = (
    await client.query<{
      readonly mapping_key: string
      readonly target_id: string
      readonly entity_type: string
      readonly legacy_id: string
    }>({
      text: `select mapping_key, target_id::text, entity_type, legacy_id
             from legacy_identity_mappings where scope_id = $1
             order by mapping_key`,
      values: [scopeId],
    })
  ).rows
  return {
    count: rows.length,
    checksum: checksumJson(rows as unknown as JsonValue),
  }
}

const expectedMappingsChecksum = (
  records: readonly MigrationRecord<CalendarMigrationValue>[],
): string =>
  checksumJson(
    [...records]
      .sort((left, right) => left.mappingKey.localeCompare(right.mappingKey))
      .map(({ mappingKey, targetId, identity }) => ({
        mapping_key: mappingKey,
        target_id: targetId,
        entity_type: identity.entityType,
        legacy_id: identity.legacyId,
      })) as unknown as JsonValue,
  )

const objectChecksum = (
  objects: CalendarObjectTransferReport['objects'],
): string =>
  checksumJson(
    [...objects].sort((left, right) =>
      left.objectId.localeCompare(right.objectId),
    ) as unknown as JsonValue,
  )

export const createCalendarPreviewReconciler = (input: {
  readonly plan: CalendarPlan
  readonly objectTransfer: CalendarObjectTransferReport
}): MigrationReconciler => ({
  reconcile: async ({ evidence }): Promise<ReconciliationReport> => {
    const expectedObjects = input.plan.objects.map((object) => ({
      objectId: object.target.objectId,
      byteSize: object.source.byteSize,
      sha256: object.source.sha256,
    }))
    return {
      verdict: 'preview',
      comparisons: [
        comparison(
          'records.extracted',
          input.plan.records.length,
          evidence.extractedRecordCount,
        ),
        comparison(
          'records.transformed',
          input.plan.records.length,
          evidence.loadedRecordCount,
        ),
        comparison(
          'objects.verified',
          input.plan.objects.length,
          input.objectTransfer.verified,
        ),
        comparison(
          'objects.checksum',
          objectChecksum(expectedObjects),
          objectChecksum(input.objectTransfer.objects),
        ),
        comparison(
          'blockers',
          0,
          input.plan.issues.filter(({ severity }) => severity === 'blocker')
            .length,
        ),
      ],
    }
  },
})

export const createCalendarApplyReconciler = (input: {
  readonly client: Client
  readonly plan: CalendarPlan
  readonly records: readonly MigrationRecord<CalendarMigrationValue>[]
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly objectTransfer: CalendarObjectTransferReport
  readonly objectCopier: CalendarTargetObjectCopier
  readonly objectNamespacePrefix: string
  readonly featureStateReader: () => Promise<boolean>
  readonly publicRoutesReader: () => Promise<readonly string[]>
}): MigrationReconciler => ({
  reconcile: async ({ scope, evidence }): Promise<ReconciliationReport> => {
    const counts = await targetCounts(input.client)
    const actualValues = await actualValueChecksum(input.client, input.records)
    const mappings = await mappingsChecksum(input.client, scope.id)
    const expectedAudit = createCalendarCompletionAuditDescriptor(
      {
        auditEventId: input.auditEventId,
        auditOccurredAt: input.auditOccurredAt,
        featureEnabled: input.plan.featureEnabled,
        sourceVersion: input.plan.sourceAdapter.version,
        coreAssignmentId: input.plan.coreAssignment.assignmentId,
        sourceInventoryChecksum: input.plan.sourceInventoryChecksum,
        objectInventoryChecksum: checksumJson(
          input.plan.objects as unknown as JsonValue,
        ),
      },
      scope,
      { manifestChecksum: scope.manifestChecksum, ...evidence },
    )
    const audit = await input.client.query<{
      readonly total: number
      readonly exact: number
    }>({
      text: `select count(*)::int as total,
                    count(*) filter (where
                      id = $1
                      and actor_type = 'system'
                      and actor_id is null
                      and actor_subject is null
                      and actor_organization_id is null
                      and actor_display_name is null
                      and system_actor = 'legacy-migration'
                      and request_id = $4
                      and target_type = 'migration-scope'
                      and target_id = $3
                      and details = $5::jsonb
                      and occurred_at = $6::timestamptz
                      and recorded_at = $6::timestamptz
                    )::int as exact
             from audit_events
             where municipality_id = $2
               and feature_key = 'calendar'
               and action = 'calendar.legacy-import.completed'`,
      values: [
        expectedAudit.id,
        expectedAudit.municipalityId,
        expectedAudit.targetId,
        expectedAudit.requestId,
        JSON.stringify(expectedAudit.details),
        expectedAudit.occurredAt,
      ],
    })
    const featureEnabled = await input.featureStateReader()
    const routes = [...(await input.publicRoutesReader())].sort()
    const targetObjects = await inspectCalendarTargetObjects({
      objects: input.plan.objects,
      copier: input.objectCopier,
      namespacePrefix: input.objectNamespacePrefix,
      transfer: input.objectTransfer,
    })
    const expectedObjects = input.plan.objects.map((object) => ({
      objectId: object.target.objectId,
      byteSize: object.source.byteSize,
      sha256: object.source.sha256,
    }))
    const comparisons: ReconciliationComparison[] = [
      comparison(
        'records.extracted',
        input.records.length,
        evidence.extractedRecordCount,
      ),
      comparison(
        'records.loaded',
        input.records.length,
        evidence.loadedRecordCount,
      ),
      comparison('target.values.missing', 0, actualValues.missing),
      comparison(
        'target.values.checksum',
        expectedValueChecksum(input.records),
        actualValues.checksum,
      ),
      comparison(
        'target.types',
        input.plan.counts['calendar-type'],
        counts.types ?? -1,
      ),
      comparison(
        'target.tags',
        input.plan.counts['calendar-tag'],
        counts.tags ?? -1,
      ),
      comparison(
        'target.events',
        input.plan.counts['calendar-event'],
        counts.events ?? -1,
      ),
      comparison(
        'target.event-tags',
        input.plan.counts['calendar-event-tag'],
        counts.event_tags ?? -1,
      ),
      comparison(
        'target.gallery-items',
        input.plan.counts['calendar-gallery-item'],
        counts.gallery ?? -1,
      ),
      comparison(
        'target.attachments',
        input.plan.counts['calendar-attachment'],
        counts.attachments ?? -1,
      ),
      comparison(
        'target.inline-images',
        input.plan.counts['calendar-inline-image'],
        counts.inline_images ?? -1,
      ),
      comparison(
        'target.objects',
        input.plan.counts['calendar-stored-object'],
        counts.objects ?? -1,
      ),
      comparison('mappings.count', input.records.length, mappings.count),
      comparison(
        'mappings.checksum',
        expectedMappingsChecksum(input.records),
        mappings.checksum,
      ),
      comparison(
        'objects.count',
        expectedObjects.length,
        targetObjects.objects.length,
      ),
      comparison(
        'objects.checksum',
        objectChecksum(expectedObjects),
        objectChecksum(targetObjects.objects),
      ),
      comparison('audit.completed.count', 1, audit.rows[0]?.total ?? -1),
      comparison('audit.completed.exact', 1, audit.rows[0]?.exact ?? -1),
      comparison(
        'feature.enabled',
        input.plan.featureEnabled ? 1 : 0,
        featureEnabled ? 1 : 0,
      ),
      comparison(
        'public.routes',
        checksumJson(input.plan.publicRoutes as unknown as JsonValue),
        checksumJson(routes as unknown as JsonValue),
      ),
    ]
    return {
      verdict: comparisons.every(({ matches }) => matches)
        ? 'matched'
        : 'mismatched',
      comparisons,
    }
  },
})
