import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { createDeterministicTargetId } from '../migration-identity'
import {
  createMigrationScope,
  type MigrationManifest,
} from '../migration-manifest'
import type {
  JsonValue,
  MigrationEvidence,
  MigrationReconciler,
  ReconciliationComparison,
  ReconciliationReport,
} from '../migration-model'
import type {
  DocumentsMigrationValue,
  DocumentsObjectTransferReport,
  DocumentsPlan,
  DocumentsPlannedObject,
} from './documents-model'
import {
  type DocumentsTargetObjectCopier,
  inspectDocumentsTargetObjects,
} from './documents-object-transfer'
import { readDocumentsTargetValue } from './documents-target-values'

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

const report = (
  mode: 'apply' | 'dry-run',
  comparisons: readonly ReconciliationComparison[],
): ReconciliationReport => ({
  verdict:
    mode === 'dry-run'
      ? 'preview'
      : comparisons.every(({ matches }) => matches)
        ? 'matched'
        : 'mismatched',
  comparisons,
})

const plannedRows = (
  manifest: MigrationManifest,
  plan: DocumentsPlan,
  kind: DocumentsMigrationValue['kind'],
) =>
  plan.records
    .filter((record) => record.value.kind === kind)
    .map((record) => ({
      targetId: createDeterministicTargetId(manifest, record.identity),
      value: record.value,
    }))
    .sort((left, right) => left.targetId.localeCompare(right.targetId))

const targetRows = async (
  client: Client,
  manifest: MigrationManifest,
  plan: DocumentsPlan,
  kind: DocumentsMigrationValue['kind'],
) => {
  const rows: {
    readonly targetId: string
    readonly value: DocumentsMigrationValue
  }[] = []
  for (const record of plan.records.filter(
    ({ value }) => value.kind === kind,
  )) {
    const targetId = createDeterministicTargetId(manifest, record.identity)
    const value = await readDocumentsTargetValue(client, targetId, record.value)
    if (value) rows.push({ targetId, value })
  }
  return rows.sort((left, right) => left.targetId.localeCompare(right.targetId))
}

const targetTableCounts = async (
  client: Client,
): Promise<Record<DocumentsMigrationValue['kind'], number>> => {
  const row = (
    await client.query<Record<string, string>>(`select
      (select count(*) from document_types)::text as types,
      (select count(*) from document_statuses)::text as statuses,
      (select count(*) from document_categories)::text as categories,
      (select count(*) from document_tags)::text as tags,
      (select count(*) from document_keywords)::text as keywords,
      (select count(*) from document_convocations)::text as convocations,
      (select count(*) from document_sessions)::text as sessions,
      (select count(*) from stored_objects where owner_feature = 'documents')::text
        as stored_objects,
      (select count(*) from documents)::text as documents,
      (select count(*) from document_tag_links)::text as document_tags,
      (select count(*) from document_keyword_links)::text as document_keywords,
      (select count(*) from document_relations)::text as document_relations,
      (select count(*) from document_attachments)::text as document_attachments,
      (select count(*) from document_archives)::text as archives,
      (select count(*) from document_archive_directories)::text as directories,
      (select count(*) from document_archive_files)::text as archive_files`)
  ).rows[0]
  const count = (key: string): number => Number(row?.[key] ?? '-1')
  return {
    type: count('types'),
    'business-status': count('statuses'),
    category: count('categories'),
    tag: count('tags'),
    keyword: count('keywords'),
    convocation: count('convocations'),
    session: count('sessions'),
    'stored-object': count('stored_objects'),
    document: count('documents'),
    'document-tag': count('document_tags'),
    'document-keyword': count('document_keywords'),
    'document-relation': count('document_relations'),
    'document-attachment': count('document_attachments'),
    archive: count('archives'),
    'archive-directory': count('directories'),
    'archive-file': count('archive_files'),
  }
}

const objectEvidence = (
  objects: readonly DocumentsPlannedObject[],
  transfer: DocumentsObjectTransferReport,
): ReconciliationComparison[] => {
  const expected = objects
    .map(({ target, source }) => ({
      objectId: target.objectId,
      byteSize: source.byteSize,
      sha256: source.sha256,
    }))
    .sort((left, right) => left.objectId.localeCompare(right.objectId))
  const actual = [...transfer.objects].sort((left, right) =>
    left.objectId.localeCompare(right.objectId),
  )
  return [
    comparison('target-documents-object-count', expected.length, actual.length),
    comparison(
      'target-documents-object-checksum',
      checksumJson(expected as unknown as readonly JsonValue[]),
      checksumJson(actual as unknown as readonly JsonValue[]),
    ),
  ]
}

const migrationInfrastructureComparisons = async (
  client: Client,
  manifest: MigrationManifest,
  plan: DocumentsPlan,
  evidence: MigrationEvidence,
  auditOccurredAt: string,
): Promise<ReconciliationComparison[]> => {
  const scope = createMigrationScope(manifest)
  const scopeId = scope.id
  const mappings = await client.query<{
    target_id: string
    entity_type: string
    legacy_id: string
  }>({
    text: `select target_id::text, entity_type, legacy_id
           from legacy_identity_mappings where scope_id = $1
           order by target_id`,
    values: [scopeId],
  })
  const expectedMappings = plan.records
    .map((record) => ({
      target_id: createDeterministicTargetId(manifest, record.identity),
      entity_type: record.identity.entityType,
      legacy_id: record.identity.legacyId,
    }))
    .sort((left, right) => left.target_id.localeCompare(right.target_id))
  const checkpoint = (
    await client.query<{
      scope_id: string
      manifest_checksum: string
      revision: number
      status: string
      cursor: string | null
      extracted_record_count: number
      loaded_record_count: number
      source_checksum: string
      target_checksum: string
    }>({
      text: `select scope_id, manifest_checksum, revision, status, cursor,
                    extracted_record_count, loaded_record_count,
                    source_checksum, target_checksum
             from legacy_migration_checkpoints where scope_id = $1`,
      values: [scopeId],
    })
  ).rows[0]
  const auditCount = (
    await client.query<{ count: string }>({
      text: `select count(*)::text as count from audit_events
             where feature_key = 'documents'
               and action = 'documents.legacy-import.completed'
               and target_id = $1`,
      values: [scopeId],
    })
  ).rows[0]
  const auditEventId = createDeterministicTargetId(manifest, {
    entityType: 'DocumentsMigrationAudit',
    legacyId: 'completed',
  })
  const audit = (
    await client.query<{
      municipality_id: string
      actor_type: string
      actor_id: string | null
      actor_subject: string | null
      actor_organization_id: string | null
      actor_display_name: string | null
      system_actor: string | null
      request_id: string | null
      feature_key: string
      action: string
      target_type: string | null
      target_id: string | null
      details: JsonValue
      occurred_at: Date | string
    }>({
      text: `select municipality_id::text, actor_type, actor_id::text,
                    actor_subject, actor_organization_id, actor_display_name,
                    system_actor, request_id, feature_key, action, target_type,
                    target_id, details, occurred_at
             from audit_events where id = $1`,
      values: [auditEventId],
    })
  ).rows[0]
  const expectedCheckpoint = {
    scopeId,
    manifestChecksum: scope.manifestChecksum,
    revision:
      Math.max(1, Math.ceil(plan.records.length / manifest.batchSize)) + 1,
    status: 'completed',
    cursor: null,
    extractedRecordCount: evidence.extractedRecordCount,
    loadedRecordCount: evidence.loadedRecordCount,
    sourceChecksum: evidence.sourceChecksum,
    targetChecksum: evidence.targetChecksum,
  }
  const actualCheckpoint = checkpoint
    ? {
        scopeId: checkpoint.scope_id,
        manifestChecksum: checkpoint.manifest_checksum,
        revision: checkpoint.revision,
        status: checkpoint.status,
        cursor: checkpoint.cursor,
        extractedRecordCount: checkpoint.extracted_record_count,
        loadedRecordCount: checkpoint.loaded_record_count,
        sourceChecksum: checkpoint.source_checksum,
        targetChecksum: checkpoint.target_checksum,
      }
    : null
  const expectedAuditDetails = {
    scopeId,
    manifestChecksum: scope.manifestChecksum,
    extractedRecordCount: evidence.extractedRecordCount,
    loadedRecordCount: evidence.loadedRecordCount,
    sourceChecksum: evidence.sourceChecksum,
    targetChecksum: evidence.targetChecksum,
    featureEnabled: plan.featureEnabled,
    sourceVersion: plan.sourceVersion,
    coreAssignmentId: plan.coreAssignment.assignmentId,
    sourceInventoryChecksum: plan.sourceInventoryChecksum,
    targetCounts: plan.counts,
    objectCount: plan.objects.length,
  }
  const expectedAudit = {
    municipalityId: scope.municipalityId,
    actorType: 'system',
    actorId: null,
    actorSubject: null,
    actorOrganizationId: null,
    actorDisplayName: null,
    systemActor: 'legacy-migration',
    requestId: `legacy-documents:${scope.manifestChecksum.slice(0, 24)}`,
    featureKey: 'documents',
    action: 'documents.legacy-import.completed',
    targetType: 'migration-scope',
    targetId: scopeId,
    details: expectedAuditDetails,
    occurredAt: new Date(auditOccurredAt).toISOString(),
  }
  const actualAudit = audit
    ? {
        municipalityId: audit.municipality_id,
        actorType: audit.actor_type,
        actorId: audit.actor_id,
        actorSubject: audit.actor_subject,
        actorOrganizationId: audit.actor_organization_id,
        actorDisplayName: audit.actor_display_name,
        systemActor: audit.system_actor,
        requestId: audit.request_id,
        featureKey: audit.feature_key,
        action: audit.action,
        targetType: audit.target_type,
        targetId: audit.target_id,
        details: audit.details,
        occurredAt: new Date(audit.occurred_at).toISOString(),
      }
    : null
  return [
    comparison(
      'target-documents-mapping-count',
      expectedMappings.length,
      mappings.rows.length,
    ),
    comparison(
      'target-documents-mapping-checksum',
      checksumJson(expectedMappings as unknown as readonly JsonValue[]),
      checksumJson(mappings.rows as unknown as readonly JsonValue[]),
    ),
    comparison(
      'target-documents-checkpoint-checksum',
      checksumJson(expectedCheckpoint),
      checksumJson(actualCheckpoint),
    ),
    comparison(
      'target-documents-completion-audit-count',
      1,
      Number(auditCount?.count ?? '-1'),
    ),
    comparison(
      'target-documents-completion-audit-checksum',
      checksumJson(expectedAudit as unknown as JsonValue),
      checksumJson(actualAudit as unknown as JsonValue),
    ),
  ]
}

const applyComparisons = async (options: {
  readonly client: Client
  readonly manifest: MigrationManifest
  readonly plan: DocumentsPlan
  readonly evidence: MigrationEvidence
  readonly objectTransfer: DocumentsObjectTransferReport
  readonly copier?: DocumentsTargetObjectCopier | undefined
  readonly auditOccurredAt: string
}): Promise<ReconciliationComparison[]> => {
  const comparisons: ReconciliationComparison[] = [
    comparison(
      'target-documents-loaded-record-count',
      options.plan.records.length,
      options.evidence.loadedRecordCount,
    ),
  ]
  const actualCounts = await targetTableCounts(options.client)
  for (const kind of Object.keys(
    options.plan.counts,
  ) as DocumentsMigrationValue['kind'][]) {
    comparisons.push(
      comparison(
        `target-documents-${kind}-count`,
        options.plan.counts[kind],
        actualCounts[kind],
      ),
    )
    const expected = plannedRows(options.manifest, options.plan, kind)
    const actual = await targetRows(
      options.client,
      options.manifest,
      options.plan,
      kind,
    )
    comparisons.push(
      comparison(
        `target-documents-${kind}-checksum`,
        checksumJson(expected as unknown as readonly JsonValue[]),
        checksumJson(actual as unknown as readonly JsonValue[]),
      ),
    )
  }
  const targetObjects = await inspectDocumentsTargetObjects({
    objects: options.plan.objects,
    transfer: options.objectTransfer,
    ...(options.copier ? { copier: options.copier } : {}),
  })
  comparisons.push(...objectEvidence(options.plan.objects, targetObjects))
  comparisons.push(
    ...(await migrationInfrastructureComparisons(
      options.client,
      options.manifest,
      options.plan,
      options.evidence,
      options.auditOccurredAt,
    )),
  )
  return comparisons
}

export const createDocumentsPreviewReconciler = (
  plan: DocumentsPlan,
  objectTransfer: DocumentsObjectTransferReport,
): MigrationReconciler => ({
  reconcile: async ({ evidence }) =>
    report('dry-run', [
      comparison(
        'planned-documents-record-count',
        plan.records.length,
        evidence.loadedRecordCount,
      ),
      comparison(
        'planned-documents-unresolved-blocker-count',
        0,
        plan.issues.filter(({ severity }) => severity === 'blocker').length,
      ),
      ...objectEvidence(plan.objects, objectTransfer),
    ]),
})

export const createDocumentsApplyReconciler = (
  client: Client,
  manifest: MigrationManifest,
  plan: DocumentsPlan,
  objectTransfer: DocumentsObjectTransferReport,
  auditOccurredAt: string,
  copier?: DocumentsTargetObjectCopier,
): MigrationReconciler => ({
  reconcile: async ({ evidence }) =>
    report(
      'apply',
      await applyComparisons({
        client,
        manifest,
        plan,
        evidence,
        objectTransfer,
        auditOccurredAt,
        ...(copier ? { copier } : {}),
      }),
    ),
})
