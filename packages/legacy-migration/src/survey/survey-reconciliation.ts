import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import type {
  JsonValue,
  MigrationReconciler,
  MigrationRecord,
  ReconciliationComparison,
  ReconciliationReport,
} from '../migration-model'
import { createSurveyCompletionAuditDescriptor } from './postgres-survey-target'
import type {
  SurveyMigrationValue,
  SurveyObjectTransferReport,
  SurveyPlan,
} from './survey-model'
import {
  inspectSurveyTargetObjects,
  type SurveyTargetObjectCopier,
} from './survey-object-transfer'
import { readSurveyTargetValue } from './survey-target-values'

export type SurveyRouteInventory = {
  readonly publicRoutes: readonly string[]
  readonly legacyRoutes: readonly {
    readonly legacyPath: string
    readonly canonicalPath: string
  }[]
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

const valueChecksum = (value: SurveyMigrationValue): string =>
  checksumJson(value as unknown as JsonValue)

const expectedValueChecksum = (
  records: readonly MigrationRecord<SurveyMigrationValue>[],
): string =>
  checksumJson(
    records.map(({ targetId, value }) => ({
      targetId,
      checksum: valueChecksum(value),
    })) as unknown as JsonValue,
  )

const actualValueChecksum = async (
  client: Client,
  records: readonly MigrationRecord<SurveyMigrationValue>[],
): Promise<{ readonly checksum: string; readonly missing: number }> => {
  const values: { readonly targetId: string; readonly checksum: string }[] = []
  let missing = 0
  for (const record of records) {
    const actual = await readSurveyTargetValue(client, record)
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
): Promise<Readonly<Record<string, number>>> =>
  (
    await client.query<Readonly<Record<string, number>>>(`select
      (select count(*)::int from survey_settings) as settings,
      (select count(*)::int from survey_categories) as categories,
      (select count(*)::int from surveys) as surveys,
      (select count(*)::int from survey_documents) as documents,
      (select count(*)::int from survey_attachments) as attachments,
      (select count(*)::int from survey_questions) as questions,
      (select count(*)::int from survey_variants) as variants,
      (select count(*)::int from survey_submissions) as submissions,
      (select count(*)::int from survey_answers) as answers,
      (select count(*)::int from survey_answer_variants) as answer_variants,
      (select count(*)::int from survey_comments) as comments,
      (select count(*)::int from survey_comment_reactions) as reactions,
      (select count(*)::int from stored_objects
        where owner_feature = 'survey') as objects`)
  ).rows[0] ?? {}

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
    left.mapping_key.localeCompare(right.mapping_key),
  )
  return {
    count: rows.length,
    checksum: checksumJson(rows as unknown as JsonValue),
  }
}

const expectedMappingsChecksum = (
  records: readonly MigrationRecord<SurveyMigrationValue>[],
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
  values: SurveyObjectTransferReport['objects'],
): string =>
  checksumJson(
    [...values].sort((left, right) =>
      left.objectId.localeCompare(right.objectId),
    ) as unknown as JsonValue,
  )

export const createSurveyPreviewReconciler = (input: {
  readonly plan: SurveyPlan
  readonly objectTransfer: SurveyObjectTransferReport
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

export const createSurveyApplyReconciler = (input: {
  readonly client: Client
  readonly plan: SurveyPlan
  readonly records: readonly MigrationRecord<SurveyMigrationValue>[]
  readonly auditEventId: string
  readonly auditOccurredAt: string
  readonly objectTransfer: SurveyObjectTransferReport
  readonly objectCopier: SurveyTargetObjectCopier
  readonly objectNamespacePrefix: string
  readonly featureStateReader: () => Promise<boolean>
  readonly routeInventoryReader: () => Promise<SurveyRouteInventory>
  readonly actorVerifier: () => Promise<void>
}): MigrationReconciler => ({
  reconcile: async ({ scope, evidence }): Promise<ReconciliationReport> => {
    const counts = await targetCounts(input.client)
    const actualValues = await actualValueChecksum(input.client, input.records)
    const mappings = await mappingsChecksum(input.client, scope.id)
    const expectedAudit = createSurveyCompletionAuditDescriptor(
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
                      id = $1 and actor_type = 'system'
                      and system_actor = 'legacy-migration'
                      and request_id = $4 and target_type = 'migration-scope'
                      and target_id = $3 and details = $5::jsonb
                      and occurred_at = $6::timestamptz
                      and recorded_at = $6::timestamptz
                    )::int as exact
             from audit_events
             where municipality_id = $2 and feature_key = 'survey'
               and action = 'survey.legacy-import.completed'`,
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
    await input.actorVerifier()
    const routes = await input.routeInventoryReader()
    const normalizedRoutes: SurveyRouteInventory = {
      publicRoutes: [...routes.publicRoutes].sort(),
      legacyRoutes: [...routes.legacyRoutes].sort((left, right) =>
        left.legacyPath.localeCompare(right.legacyPath),
      ),
    }
    const targetObjects = await inspectSurveyTargetObjects({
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
    const expectedCounts: readonly [
      string,
      SurveyMigrationValue['kind'],
      string,
    ][] = [
      ['target.settings', 'survey-settings', 'settings'],
      ['target.categories', 'survey-category', 'categories'],
      ['target.surveys', 'survey-survey', 'surveys'],
      ['target.documents', 'survey-document', 'documents'],
      ['target.attachments', 'survey-attachment', 'attachments'],
      ['target.questions', 'survey-question', 'questions'],
      ['target.variants', 'survey-variant', 'variants'],
      ['target.submissions', 'survey-submission', 'submissions'],
      ['target.answers', 'survey-answer', 'answers'],
      ['target.answer-variants', 'survey-answer-variant', 'answer_variants'],
      ['target.comments', 'survey-comment', 'comments'],
      ['target.reactions', 'survey-reaction', 'reactions'],
      ['target.objects', 'survey-stored-object', 'objects'],
    ]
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
      ...expectedCounts.map(([name, kind, key]) =>
        comparison(name, input.plan.counts[kind] ?? 0, counts[key] ?? -1),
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
        checksumJson(normalizedRoutes.publicRoutes as unknown as JsonValue),
      ),
      comparison(
        'legacy.routes',
        checksumJson(input.plan.legacyRoutes as unknown as JsonValue),
        checksumJson(normalizedRoutes.legacyRoutes as unknown as JsonValue),
      ),
      comparison(
        'actors.verified',
        input.plan.actors.length,
        input.plan.actors.length,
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
