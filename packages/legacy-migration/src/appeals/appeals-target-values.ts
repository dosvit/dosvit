import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type {
  AppealsImportedActor,
  AppealsImportedStatus,
  AppealsMigrationValue,
} from './appeals-model'

const timeSelect = (column: string): string =>
  `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`

const same = (
  left: AppealsMigrationValue,
  right: AppealsMigrationValue,
): boolean =>
  checksumJson(left as unknown as JsonValue) ===
  checksumJson(right as unknown as JsonValue)

const safeInteger = (value: string | number, field: string): number => {
  const result = Number(value)
  if (!Number.isSafeInteger(result)) {
    throw new MigrationOperationalError(
      'APPEALS_TARGET_VALUE_INVALID',
      `Appeals target ${field} is not a safe integer`,
    )
  }
  return result
}

const actor = (input: {
  readonly actor_id: string
  readonly display_name: string
  readonly email: string | null
  readonly phone: string | null
}): AppealsImportedActor => ({
  actorId: input.actor_id,
  displayName: input.display_name,
  email: input.email,
  phone: input.phone,
})

const responsible = (input: {
  readonly kind: 'community-structure-unit' | 'enterprise' | null
  readonly reference_id: string | null
  readonly title: string | null
  readonly public_path: string | null
  readonly is_historical: boolean | null
}): Extract<
  AppealsMigrationValue,
  { readonly kind: 'appeal' }
>['responsible'] => {
  if (
    input.kind === null &&
    input.reference_id === null &&
    input.title === null &&
    input.public_path === null &&
    input.is_historical === null
  ) {
    return null
  }
  if (
    input.kind === null ||
    input.reference_id === null ||
    input.title === null ||
    input.is_historical === null
  ) {
    throw new MigrationOperationalError(
      'APPEALS_TARGET_VALUE_INVALID',
      'Appeals target responsible snapshot is incomplete',
    )
  }
  return {
    kind: input.kind,
    referenceId: input.reference_id,
    title: input.title,
    publicPath: input.public_path,
    isHistorical: input.is_historical,
  }
}

export type AppealsTargetIdentity = Pick<
  MigrationRecord<AppealsMigrationValue>,
  'targetId' | 'identity'
>

export const readAppealsTargetValue = async (
  client: Client,
  record: AppealsTargetIdentity,
): Promise<AppealsMigrationValue | null> => {
  switch (record.identity.entityType) {
    case 'appeal-settings': {
      const row = (
        await client.query<{
          readonly profile_requirements_json: JsonValue
          readonly rules_content_json: JsonValue
          readonly rules_content_html: string
          readonly rules_version: string
          readonly rules_effective_at: string
          readonly terms_content_json: JsonValue
          readonly terms_content_html: string
          readonly terms_version: string
          readonly terms_effective_at: string
          readonly reminder_after_hours: number | null
          readonly revision: number
          readonly created_at: string
          readonly updated_at: string
        }>({
          text: `select profile_requirements_json, rules_content_json,
                        rules_content_html, rules_version,
                        ${timeSelect('rules_effective_at')} as rules_effective_at,
                        terms_content_json, terms_content_html, terms_version,
                        ${timeSelect('terms_effective_at')} as terms_effective_at,
                        reminder_after_hours, revision,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at
                 from appeal_settings where singleton = true`,
        })
      ).rows[0]
      return row
        ? {
            kind: 'settings',
            profileRequirements: row.profile_requirements_json,
            rules: {
              content: row.rules_content_json,
              contentHtml: row.rules_content_html,
              version: row.rules_version,
              effectiveAt: row.rules_effective_at,
            },
            terms: {
              content: row.terms_content_json,
              contentHtml: row.terms_content_html,
              version: row.terms_version,
              effectiveAt: row.terms_effective_at,
            },
            reminderAfterHours: row.reminder_after_hours,
            revision: row.revision,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
          }
        : null
    }
    case 'appeal-settings-document': {
      const separator = record.identity.legacyId.lastIndexOf(':')
      const documentId = record.identity.legacyId.slice(separator + 1)
      if (separator < 0) {
        throw new MigrationOperationalError(
          'APPEALS_TARGET_VALUE_INVALID',
          'Appeals settings-document mapping identity is invalid',
        )
      }
      const row = (
        await client.query<{
          readonly document_id: string
          readonly position: number
        }>({
          text: `select document_id::text, position
                 from appeal_settings_documents
                 where settings_singleton = true and document_id = $1`,
          values: [documentId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'settings-document',
            documentId: row.document_id,
            position: row.position,
          }
        : null
    }
    case 'appeal-state': {
      const row = (
        await client.query<{
          readonly number_sequence: number
          readonly workflow_revision: number
        }>(
          `select number_sequence, workflow_revision
           from appeal_state where singleton = true`,
        )
      ).rows[0]
      return row
        ? {
            kind: 'state',
            numberSequence: row.number_sequence,
            workflowRevision: row.workflow_revision,
          }
        : null
    }
    case 'appeal-topic': {
      const row = (
        await client.query<{
          readonly code: string
          readonly label: string
          readonly color: string | null
          readonly is_active: boolean
          readonly position: number
          readonly revision: number
          readonly created_at: string
          readonly updated_at: string
        }>({
          text: `select code, label, color, is_active, position, revision,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at
                 from appeal_topics where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'topic',
            code: row.code,
            label: row.label,
            color: row.color,
            isActive: row.is_active,
            position: row.position,
            revision: row.revision,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
          }
        : null
    }
    case 'appeal-status': {
      const row = (
        await client.query<{
          readonly code: string
          readonly label: string
          readonly color: string
          readonly behavior: AppealsImportedStatus['behavior']
          readonly is_public: boolean
          readonly is_initial: boolean
          readonly is_terminal: boolean
          readonly is_active: boolean
          readonly position: number
          readonly revision: number
          readonly created_at: string
          readonly updated_at: string
        }>({
          text: `select code, label, color, behavior, is_public, is_initial,
                        is_terminal, is_active, position, revision,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at
                 from appeal_statuses where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'status',
            code: row.code,
            label: row.label,
            color: row.color,
            behavior: row.behavior,
            isPublic: row.is_public,
            isInitial: row.is_initial,
            isTerminal: row.is_terminal,
            isActive: row.is_active,
            position: row.position,
            revision: row.revision,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
          }
        : null
    }
    case 'appeal-transition': {
      const row = (
        await client.query<{
          readonly from_status_id: string
          readonly to_status_id: string
          readonly requires_response: boolean
          readonly requires_responsible: boolean
          readonly is_active: boolean
          readonly revision: number
        }>({
          text: `select from_status_id::text, to_status_id::text,
                        requires_response, requires_responsible, is_active,
                        revision from appeal_status_transitions where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'transition',
            fromStatusId: row.from_status_id,
            toStatusId: row.to_status_id,
            requiresResponse: row.requires_response,
            requiresResponsible: row.requires_responsible,
            isActive: row.is_active,
            revision: row.revision,
          }
        : null
    }
    case 'appeal-stored-object': {
      const row = (
        await client.query<{
          readonly municipality_id: string
          readonly owner_feature: string
          readonly object_key: string
          readonly original_name: string
          readonly media_type: string
          readonly size_bytes: string | number
          readonly sha256: string
          readonly state: string
          readonly created_at: string
          readonly ready_at: string | null
        }>({
          text: `select municipality_id::text, owner_feature, object_key,
                        original_name, media_type, size_bytes, sha256, state,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('ready_at')} as ready_at
                 from stored_objects where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      if (!row) return null
      if (
        row.owner_feature !== 'appeals' ||
        row.state !== 'ready' ||
        !row.ready_at
      ) {
        throw new MigrationOperationalError(
          'APPEALS_TARGET_VALUE_INVALID',
          'Appeals target object is not feature-owned and ready',
        )
      }
      return {
        kind: 'stored-object',
        municipalityId: row.municipality_id,
        ownerFeature: 'appeals',
        objectKey: row.object_key,
        originalName: row.original_name,
        mediaType: row.media_type,
        sizeBytes: safeInteger(row.size_bytes, 'storedObject.sizeBytes'),
        sha256: row.sha256,
        state: 'ready',
        createdAt: row.created_at,
        readyAt: row.ready_at,
      }
    }
    case 'appeal': {
      const row = (
        await client.query<{
          readonly number: string
          readonly source: 'citizen' | 'admin'
          readonly type: 'proposal' | 'complaint' | 'application'
          readonly is_public: boolean
          readonly topic_id: string
          readonly status_id: string
          readonly author_actor_id: string
          readonly author_display_name: string
          readonly author_email: string | null
          readonly author_phone: string | null
          readonly submitted_by_actor_id: string
          readonly submitted_by_display_name: string
          readonly submitted_by_email: string | null
          readonly submitted_by_phone: string | null
          readonly body_json: JsonValue
          readonly body_html: string
          readonly body_text: string
          readonly response_json: JsonValue | null
          readonly response_html: string | null
          readonly response_text: string | null
          readonly address_json: JsonValue | null
          readonly responsible_kind:
            | 'community-structure-unit'
            | 'enterprise'
            | null
          readonly responsible_reference_id: string | null
          readonly responsible_title: string | null
          readonly responsible_public_path: string | null
          readonly responsible_is_historical: boolean | null
          readonly revision: number
          readonly created_at: string
          readonly updated_at: string
        }>({
          text: `select number, source, type, is_public, topic_id::text,
                        status_id::text, author_actor_id::text,
                        author_display_name, author_email, author_phone,
                        submitted_by_actor_id::text, submitted_by_display_name,
                        submitted_by_email, submitted_by_phone, body_json,
                        body_html, body_text, response_json, response_html,
                        response_text, address_json, responsible_kind,
                        responsible_reference_id::text, responsible_title,
                        responsible_public_path, responsible_is_historical,
                        revision, ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at
                 from appeals where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      if (!row) return null
      return {
        kind: 'appeal',
        number: row.number,
        source: row.source,
        type: row.type,
        isPublic: row.is_public,
        topicId: row.topic_id,
        statusId: row.status_id,
        author: actor({
          actor_id: row.author_actor_id,
          display_name: row.author_display_name,
          email: row.author_email,
          phone: row.author_phone,
        }),
        submittedBy: actor({
          actor_id: row.submitted_by_actor_id,
          display_name: row.submitted_by_display_name,
          email: row.submitted_by_email,
          phone: row.submitted_by_phone,
        }),
        body: row.body_json,
        bodyHtml: row.body_html,
        bodyText: row.body_text,
        response: row.response_json,
        responseHtml: row.response_html,
        responseText: row.response_text,
        address: row.address_json,
        responsible: responsible({
          kind: row.responsible_kind,
          reference_id: row.responsible_reference_id,
          title: row.responsible_title,
          public_path: row.responsible_public_path,
          is_historical: row.responsible_is_historical,
        }),
        revision: row.revision,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }
    }
    case 'appeal-file': {
      const row = (
        await client.query<{
          readonly appeal_id: string
          readonly object_id: string
          readonly role: 'cover' | 'gallery' | 'video' | 'document'
          readonly title: string | null
          readonly position: number
          readonly original_name: string
          readonly media_type:
            | 'image/jpeg'
            | 'image/png'
            | 'video/mp4'
            | 'application/pdf'
          readonly byte_size: number
        }>({
          text: `select appeal_id::text, object_id::text, role, title,
                        position, original_name, media_type, byte_size
                 from appeal_files where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'file',
            appealId: row.appeal_id,
            objectId: row.object_id,
            role: row.role,
            title: row.title,
            position: row.position,
            originalName: row.original_name,
            mediaType: row.media_type,
            byteSize: row.byte_size,
          }
        : null
    }
    case 'appeal-status-event': {
      const row = (
        await client.query<{
          readonly appeal_id: string
          readonly position: number
          readonly from_status_snapshot: AppealsImportedStatus | null
          readonly to_status_snapshot: AppealsImportedStatus
          readonly actor_snapshot: AppealsImportedActor
          readonly reason: string | null
          readonly imported: boolean
          readonly created_at: string
        }>({
          text: `select appeal_id::text, position, from_status_snapshot,
                        to_status_snapshot, actor_snapshot, reason, imported,
                        ${timeSelect('created_at')} as created_at
                 from appeal_status_events where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      if (!row) return null
      if (!row.imported || row.reason !== null) {
        throw new MigrationOperationalError(
          'APPEALS_TARGET_VALUE_INVALID',
          'Appeals imported status event flags are inconsistent',
        )
      }
      return {
        kind: 'status-event',
        appealId: row.appeal_id,
        position: row.position,
        fromStatus: row.from_status_snapshot,
        toStatus: row.to_status_snapshot,
        actor: row.actor_snapshot,
        reason: null,
        imported: true,
        createdAt: row.created_at,
      }
    }
    default:
      throw new MigrationOperationalError(
        'APPEALS_TARGET_MAPPING_INVALID',
        'Appeals target contains an unsupported migration entity mapping',
      )
  }
}

const responsibleColumns = (
  value: Extract<AppealsMigrationValue, { readonly kind: 'appeal' }>,
) => ({
  kind: value.responsible?.kind ?? null,
  referenceId: value.responsible?.referenceId ?? null,
  communityUnitId:
    value.responsible?.kind === 'community-structure-unit' &&
    !value.responsible.isHistorical
      ? value.responsible.referenceId
      : null,
  enterpriseId:
    value.responsible?.kind === 'enterprise' && !value.responsible.isHistorical
      ? value.responsible.referenceId
      : null,
  title: value.responsible?.title ?? null,
  publicPath: value.responsible?.publicPath ?? null,
  isHistorical: value.responsible?.isHistorical ?? null,
})

export const writeAppealsTargetRecord = async (
  client: Client,
  record: MigrationRecord<AppealsMigrationValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const current = await readAppealsTargetValue(client, record)
  if (current && same(current, record.value)) return 'unchanged'

  const value = record.value
  switch (value.kind) {
    case 'settings':
      await client.query({
        text: `insert into appeal_settings
                 (singleton, profile_requirements_json, rules_content_json,
                  rules_content_html, rules_version, rules_effective_at,
                  terms_content_json, terms_content_html, terms_version,
                  terms_effective_at, reminder_after_hours, revision,
                  created_at, updated_at)
               values (true, $1::jsonb, $2::jsonb, $3, $4,
                       $5::timestamptz, $6::jsonb, $7, $8, $9::timestamptz,
                       $10, $11, $12::timestamptz, $13::timestamptz)
               on conflict (singleton) do update set
                 profile_requirements_json = excluded.profile_requirements_json,
                 rules_content_json = excluded.rules_content_json,
                 rules_content_html = excluded.rules_content_html,
                 rules_version = excluded.rules_version,
                 rules_effective_at = excluded.rules_effective_at,
                 terms_content_json = excluded.terms_content_json,
                 terms_content_html = excluded.terms_content_html,
                 terms_version = excluded.terms_version,
                 terms_effective_at = excluded.terms_effective_at,
                 reminder_after_hours = excluded.reminder_after_hours,
                 revision = excluded.revision,
                 created_at = excluded.created_at,
                 updated_at = excluded.updated_at`,
        values: [
          JSON.stringify(value.profileRequirements),
          JSON.stringify(value.rules.content),
          value.rules.contentHtml,
          value.rules.version,
          value.rules.effectiveAt,
          JSON.stringify(value.terms.content),
          value.terms.contentHtml,
          value.terms.version,
          value.terms.effectiveAt,
          value.reminderAfterHours,
          value.revision,
          value.createdAt,
          value.updatedAt,
        ],
      })
      break
    case 'settings-document':
      await client.query({
        text: `insert into appeal_settings_documents
                 (settings_singleton, document_id, position)
               values (true, $1, $2)
               on conflict (settings_singleton, document_id) do update set
                 position = excluded.position`,
        values: [value.documentId, value.position],
      })
      break
    case 'state':
      await client.query({
        text: `insert into appeal_state
                 (singleton, number_sequence, workflow_revision)
               values (true, $1, $2)
               on conflict (singleton) do update set
                 number_sequence = excluded.number_sequence,
                 workflow_revision = excluded.workflow_revision`,
        values: [value.numberSequence, value.workflowRevision],
      })
      break
    case 'topic':
      await client.query({
        text: `insert into appeal_topics
                 (id, code, label, color, is_active, position, revision,
                  created_at, updated_at)
               values ($1,$2,$3,$4,$5,$6,$7,$8::timestamptz,$9::timestamptz)
               on conflict (id) do update set
                 code = excluded.code, label = excluded.label,
                 color = excluded.color, is_active = excluded.is_active,
                 position = excluded.position, revision = excluded.revision,
                 created_at = excluded.created_at,
                 updated_at = excluded.updated_at`,
        values: [
          record.targetId,
          value.code,
          value.label,
          value.color,
          value.isActive,
          value.position,
          value.revision,
          value.createdAt,
          value.updatedAt,
        ],
      })
      break
    case 'status':
      await client.query({
        text: `insert into appeal_statuses
                 (id, code, label, color, behavior, is_public, is_initial,
                  is_terminal, is_active, position, revision, created_at,
                  updated_at)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,
                       $12::timestamptz,$13::timestamptz)
               on conflict (id) do update set
                 code = excluded.code, label = excluded.label,
                 color = excluded.color, behavior = excluded.behavior,
                 is_public = excluded.is_public,
                 is_initial = excluded.is_initial,
                 is_terminal = excluded.is_terminal,
                 is_active = excluded.is_active,
                 position = excluded.position, revision = excluded.revision,
                 created_at = excluded.created_at,
                 updated_at = excluded.updated_at`,
        values: [
          record.targetId,
          value.code,
          value.label,
          value.color,
          value.behavior,
          value.isPublic,
          value.isInitial,
          value.isTerminal,
          value.isActive,
          value.position,
          value.revision,
          value.createdAt,
          value.updatedAt,
        ],
      })
      break
    case 'transition':
      await client.query({
        text: `insert into appeal_status_transitions
                 (id, from_status_id, to_status_id, requires_response,
                  requires_responsible, is_active, revision)
               values ($1,$2,$3,$4,$5,$6,$7)
               on conflict (id) do update set
                 from_status_id = excluded.from_status_id,
                 to_status_id = excluded.to_status_id,
                 requires_response = excluded.requires_response,
                 requires_responsible = excluded.requires_responsible,
                 is_active = excluded.is_active,
                 revision = excluded.revision`,
        values: [
          record.targetId,
          value.fromStatusId,
          value.toStatusId,
          value.requiresResponse,
          value.requiresResponsible,
          value.isActive,
          value.revision,
        ],
      })
      break
    case 'stored-object':
      await client.query({
        text: `insert into stored_objects
                 (id, municipality_id, owner_feature, object_key,
                  original_name, media_type, size_bytes, sha256, state,
                  created_at, ready_at)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9,
                       $10::timestamptz,$11::timestamptz)
               on conflict (id) do update set
                 municipality_id = excluded.municipality_id,
                 owner_feature = excluded.owner_feature,
                 object_key = excluded.object_key,
                 original_name = excluded.original_name,
                 media_type = excluded.media_type,
                 size_bytes = excluded.size_bytes,
                 sha256 = excluded.sha256, state = excluded.state,
                 created_at = excluded.created_at,
                 ready_at = excluded.ready_at`,
        values: [
          record.targetId,
          value.municipalityId,
          value.ownerFeature,
          value.objectKey,
          value.originalName,
          value.mediaType,
          value.sizeBytes,
          value.sha256,
          value.state,
          value.createdAt,
          value.readyAt,
        ],
      })
      break
    case 'appeal': {
      const owner = responsibleColumns(value)
      await client.query({
        text: `insert into appeals
                 (id, number, source, type, is_public, topic_id, status_id,
                  author_actor_id, author_display_name, author_email,
                  author_phone, submitted_by_actor_id,
                  submitted_by_display_name, submitted_by_email,
                  submitted_by_phone, body_json, body_html, body_text,
                  response_json, response_html, response_text, address_json,
                  responsible_kind, responsible_reference_id,
                  responsible_community_unit_id, responsible_enterprise_id,
                  responsible_title, responsible_public_path,
                  responsible_is_historical, revision, created_at, updated_at)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,
                       $16::jsonb,$17,$18,$19::jsonb,$20,$21,$22::jsonb,$23,
                       $24,$25,$26,$27,$28,$29,$30,$31::timestamptz,
                       $32::timestamptz)
               on conflict (id) do update set
                 number = excluded.number, source = excluded.source,
                 type = excluded.type, is_public = excluded.is_public,
                 topic_id = excluded.topic_id, status_id = excluded.status_id,
                 author_actor_id = excluded.author_actor_id,
                 author_display_name = excluded.author_display_name,
                 author_email = excluded.author_email,
                 author_phone = excluded.author_phone,
                 submitted_by_actor_id = excluded.submitted_by_actor_id,
                 submitted_by_display_name = excluded.submitted_by_display_name,
                 submitted_by_email = excluded.submitted_by_email,
                 submitted_by_phone = excluded.submitted_by_phone,
                 body_json = excluded.body_json, body_html = excluded.body_html,
                 body_text = excluded.body_text,
                 response_json = excluded.response_json,
                 response_html = excluded.response_html,
                 response_text = excluded.response_text,
                 address_json = excluded.address_json,
                 responsible_kind = excluded.responsible_kind,
                 responsible_reference_id = excluded.responsible_reference_id,
                 responsible_community_unit_id = excluded.responsible_community_unit_id,
                 responsible_enterprise_id = excluded.responsible_enterprise_id,
                 responsible_title = excluded.responsible_title,
                 responsible_public_path = excluded.responsible_public_path,
                 responsible_is_historical = excluded.responsible_is_historical,
                 revision = excluded.revision,
                 created_at = excluded.created_at,
                 updated_at = excluded.updated_at`,
        values: [
          record.targetId,
          value.number,
          value.source,
          value.type,
          value.isPublic,
          value.topicId,
          value.statusId,
          value.author.actorId,
          value.author.displayName,
          value.author.email,
          value.author.phone,
          value.submittedBy.actorId,
          value.submittedBy.displayName,
          value.submittedBy.email,
          value.submittedBy.phone,
          JSON.stringify(value.body),
          value.bodyHtml,
          value.bodyText,
          value.response === null ? null : JSON.stringify(value.response),
          value.responseHtml,
          value.responseText,
          value.address === null ? null : JSON.stringify(value.address),
          owner.kind,
          owner.referenceId,
          owner.communityUnitId,
          owner.enterpriseId,
          owner.title,
          owner.publicPath,
          owner.isHistorical,
          value.revision,
          value.createdAt,
          value.updatedAt,
        ],
      })
      break
    }
    case 'file':
      await client.query({
        text: `insert into appeal_files
                 (id, appeal_id, object_id, role, title, position,
                  original_name, media_type, byte_size)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
               on conflict (id) do update set
                 appeal_id = excluded.appeal_id,
                 object_id = excluded.object_id, role = excluded.role,
                 title = excluded.title, position = excluded.position,
                 original_name = excluded.original_name,
                 media_type = excluded.media_type,
                 byte_size = excluded.byte_size`,
        values: [
          record.targetId,
          value.appealId,
          value.objectId,
          value.role,
          value.title,
          value.position,
          value.originalName,
          value.mediaType,
          value.byteSize,
        ],
      })
      break
    case 'status-event':
      await client.query({
        text: `insert into appeal_status_events
                 (id, appeal_id, position, from_status_snapshot,
                  to_status_snapshot, actor_snapshot, reason, imported,
                  created_at)
               values ($1,$2,$3,$4::jsonb,$5::jsonb,$6::jsonb,$7,$8,
                       $9::timestamptz)
               on conflict (id) do update set
                 appeal_id = excluded.appeal_id,
                 position = excluded.position,
                 from_status_snapshot = excluded.from_status_snapshot,
                 to_status_snapshot = excluded.to_status_snapshot,
                 actor_snapshot = excluded.actor_snapshot,
                 reason = excluded.reason, imported = excluded.imported,
                 created_at = excluded.created_at`,
        values: [
          record.targetId,
          value.appealId,
          value.position,
          value.fromStatus === null ? null : JSON.stringify(value.fromStatus),
          JSON.stringify(value.toStatus),
          JSON.stringify(value.actor),
          value.reason,
          value.imported,
          value.createdAt,
        ],
      })
      break
  }
  return current ? 'updated' : 'inserted'
}
