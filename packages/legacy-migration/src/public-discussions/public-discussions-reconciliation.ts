import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import type {
  JsonValue,
  MigrationReconciler,
  MigrationRecord,
  ReconciliationComparison,
  ReconciliationReport,
} from '../migration-model'
import { createPublicDiscussionsCompletionAuditDescriptor } from './postgres-public-discussions-target'
import type {
  PublicDiscussionsMigrationValue,
  PublicDiscussionsObjectTransferReport,
  PublicDiscussionsPlan,
} from './public-discussions-model'
import {
  inspectPublicDiscussionsTargetObjects,
  type PublicDiscussionsTargetObjectCopier,
} from './public-discussions-object-transfer'
import { readPublicDiscussionsTargetValue } from './public-discussions-target-values'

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

const valueChecksum = (value: PublicDiscussionsMigrationValue): string =>
  checksumJson(value as unknown as JsonValue)

const expectedValueChecksum = (
  records: readonly MigrationRecord<PublicDiscussionsMigrationValue>[],
): string =>
  checksumJson(
    records.map(({ targetId, value }) => ({
      targetId,
      checksum: valueChecksum(value),
    })) as unknown as JsonValue,
  )

const actualValueChecksum = async (
  client: Client,
  records: readonly MigrationRecord<PublicDiscussionsMigrationValue>[],
): Promise<{ readonly checksum: string; readonly missing: number }> => {
  const values: { readonly targetId: string; readonly checksum: string }[] = []
  let missing = 0
  for (const record of records) {
    const actual = await readPublicDiscussionsTargetValue(client, record)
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
      (select count(*)::int from public_discussions_settings) as settings,
      (select count(*)::int from public_discussion_categories) as categories,
      (select count(*)::int from public_discussion_types) as types,
      (select count(*)::int from public_discussion_tags) as tags,
      (select count(*)::int from public_discussion_acts) as acts,
      (select count(*)::int from public_discussion_act_tags) as act_tags,
      (select count(*)::int from public_discussion_act_documents) as act_documents,
      (select count(*)::int from public_discussion_sections) as sections,
      (select count(*)::int from public_discussion_comments) as comments,
      (select count(*)::int from public_discussion_act_reactions) as act_reactions,
      (select count(*)::int from public_discussion_section_reactions) as section_reactions,
      (select count(*)::int from public_discussion_comment_reactions) as comment_reactions,
      (select count(*)::int from public_discussion_consultations) as consultations,
      (select count(*)::int from public_discussion_consultation_acts) as consultation_acts,
      (select count(*)::int from public_discussion_content_objects) as content_objects,
      (select count(*)::int from stored_objects
        where owner_feature = 'public-discussions') as objects`)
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
             from legacy_identity_mappings where scope_id = $1`,
      values: [scopeId],
    })
  ).rows.sort((left, right) =>
    left.mapping_key < right.mapping_key
      ? -1
      : left.mapping_key > right.mapping_key
        ? 1
        : 0,
  )
  return {
    count: rows.length,
    checksum: checksumJson(rows as unknown as JsonValue),
  }
}

const expectedMappingsChecksum = (
  records: readonly MigrationRecord<PublicDiscussionsMigrationValue>[],
): string =>
  checksumJson(
    [...records]
      .sort((left, right) =>
        left.mappingKey < right.mappingKey
          ? -1
          : left.mappingKey > right.mappingKey
            ? 1
            : 0,
      )
      .map(({ mappingKey, targetId, identity }) => ({
        mapping_key: mappingKey,
        target_id: targetId,
        entity_type: identity.entityType,
        legacy_id: identity.legacyId,
      })) as unknown as JsonValue,
  )

const objectChecksum = (
  objects: PublicDiscussionsObjectTransferReport['objects'],
): string =>
  checksumJson(
    [...objects].sort((left, right) =>
      left.objectId.localeCompare(right.objectId),
    ) as unknown as JsonValue,
  )

export const createPublicDiscussionsPreviewReconciler = (input: {
  readonly plan: PublicDiscussionsPlan
  readonly objectTransfer: PublicDiscussionsObjectTransferReport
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

const expectedTargetCounts = (
  plan: PublicDiscussionsPlan,
): Readonly<Record<string, number>> => ({
  settings: plan.counts['public-discussions-settings'] ?? 0,
  categories: plan.counts['public-discussion-category'] ?? 0,
  types: plan.counts['public-discussion-type'] ?? 0,
  tags: plan.counts['public-discussion-tag'] ?? 0,
  acts: plan.counts['public-discussion-act'] ?? 0,
  act_tags: plan.counts['public-discussion-act-tag'] ?? 0,
  act_documents: plan.counts['public-discussion-act-document'] ?? 0,
  sections: plan.counts['public-discussion-section'] ?? 0,
  comments: plan.counts['public-discussion-comment'] ?? 0,
  act_reactions: plan.counts['public-discussion-act-reaction'] ?? 0,
  section_reactions: plan.counts['public-discussion-section-reaction'] ?? 0,
  comment_reactions: plan.counts['public-discussion-comment-reaction'] ?? 0,
  consultations: plan.counts['public-discussion-consultation'] ?? 0,
  consultation_acts: plan.counts['public-discussion-consultation-act'] ?? 0,
  content_objects: plan.counts['public-discussion-content-object'] ?? 0,
  objects: plan.counts['public-discussion-stored-object'] ?? 0,
})

export const createPublicDiscussionsApplyReconciler = (input: {
  readonly client: Client
  readonly plan: PublicDiscussionsPlan
  readonly records: readonly MigrationRecord<PublicDiscussionsMigrationValue>[]
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly objectTransfer: PublicDiscussionsObjectTransferReport
  readonly objectCopier: PublicDiscussionsTargetObjectCopier
  readonly objectNamespacePrefix: string
  readonly featureStateReader: () => Promise<boolean>
  readonly publicRoutesReader: () => Promise<readonly string[]>
}): MigrationReconciler => ({
  reconcile: async ({ scope, evidence }): Promise<ReconciliationReport> => {
    const counts = await targetCounts(input.client)
    const expectedCounts = expectedTargetCounts(input.plan)
    const actualValues = await actualValueChecksum(input.client, input.records)
    const mappings = await mappingsChecksum(input.client, scope.id)
    const expectedAudit = createPublicDiscussionsCompletionAuditDescriptor(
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
        participantCount: input.plan.counterEvidence.comments,
      },
      scope,
      { manifestChecksum: scope.manifestChecksum, ...evidence },
    )
    const audit = (
      await input.client.query<{
        readonly total: number
        readonly exact: number
      }>({
        text: `select count(*)::int as total,
                      count(*) filter (where
                        id = $1
                        and municipality_id = $2
                        and actor_type = 'system'
                        and actor_id is null
                        and actor_subject is null
                        and actor_organization_id is null
                        and actor_display_name is null
                        and system_actor = 'legacy-migration'
                        and request_id = $4
                        and target_type = 'migration-scope'
                        and details = $5::jsonb
                        and occurred_at = $6::timestamptz
                        and recorded_at = $6::timestamptz
                      )::int as exact
               from audit_events
               where feature_key = 'public-discussions'
                 and action = 'public-discussions.legacy-import.completed'
                 and target_id = $3`,
        values: [
          expectedAudit.id,
          expectedAudit.municipalityId,
          expectedAudit.targetId,
          expectedAudit.requestId,
          JSON.stringify(expectedAudit.details),
          expectedAudit.occurredAt,
        ],
      })
    ).rows[0] ?? { total: 0, exact: 0 }
    const expectedObjects = input.plan.objects.map((object) => ({
      objectId: object.target.objectId,
      byteSize: object.source.byteSize,
      sha256: object.source.sha256,
    }))
    const freshObjectInventory = await inspectPublicDiscussionsTargetObjects({
      copier: input.objectCopier,
      namespacePrefix: input.objectNamespacePrefix,
      objects: input.plan.objects,
    })
    const objectIdByKey = new Map(
      input.plan.objects.map(({ target }) => [
        target.objectKey,
        target.objectId,
      ]),
    )
    const freshObjects = freshObjectInventory.map((item) => ({
      objectId: objectIdByKey.get(item.objectKey) ?? '',
      byteSize: item.byteSize,
      sha256: item.sha256,
    }))
    const featureEnabled = await input.featureStateReader()
    const actualRoutes = [...(await input.publicRoutesReader())].sort()
    const expectedRoutes = [...input.plan.publicRoutes].sort()
    const comparisons: ReconciliationComparison[] = [
      comparison(
        'records.extracted',
        input.plan.records.length,
        evidence.extractedRecordCount,
      ),
      comparison(
        'records.loaded',
        input.plan.records.length,
        evidence.loadedRecordCount,
      ),
      comparison('records.missing', 0, actualValues.missing),
      comparison(
        'records.value-checksum',
        expectedValueChecksum(input.records),
        actualValues.checksum,
      ),
      comparison('mappings.count', input.records.length, mappings.count),
      comparison(
        'mappings.checksum',
        expectedMappingsChecksum(input.records),
        mappings.checksum,
      ),
      ...Object.entries(expectedCounts).map(([name, count]) =>
        comparison(`target.${name}`, count, counts[name] ?? -1),
      ),
      comparison(
        'objects.transfer-checksum',
        objectChecksum(expectedObjects),
        objectChecksum(input.objectTransfer.objects),
      ),
      comparison(
        'objects.fresh-namespace-checksum',
        objectChecksum(expectedObjects),
        objectChecksum(freshObjects),
      ),
      comparison(
        'feature.enabled',
        input.plan.featureEnabled ? 1 : 0,
        featureEnabled ? 1 : 0,
      ),
      comparison(
        'routes.checksum',
        checksumJson(expectedRoutes as unknown as JsonValue),
        checksumJson(actualRoutes as unknown as JsonValue),
      ),
      comparison('audit.total', 1, audit.total),
      comparison('audit.exact', 1, audit.exact),
      comparison(
        'blockers',
        0,
        input.plan.issues.filter(({ severity }) => severity === 'blocker')
          .length,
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
