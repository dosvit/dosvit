import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type { SurveyMigrationValue } from './survey-model'

const canonicalTimestamp = (value: Date | string): string => {
  if (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u.test(value)
  ) {
    return value
  }
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'SURVEY_TARGET_TIMESTAMP_INVALID',
      'Survey target contains an invalid timestamp',
    )
  }
  return parsed
    .toISOString()
    .replace(/\.\d{3}Z$/u, (fraction) => fraction.replace('Z', '000Z'))
}

const timeSelect = (column: string): string =>
  `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`

const same = (
  left: SurveyMigrationValue,
  right: SurveyMigrationValue,
): boolean =>
  checksumJson(left as unknown as JsonValue) ===
  checksumJson(right as unknown as JsonValue)

export const readSurveyTargetValue = async (
  client: Client,
  record: MigrationRecord<SurveyMigrationValue>,
): Promise<SurveyMigrationValue | null> => {
  const expected = record.value
  switch (expected.kind) {
    case 'survey-mapping-evidence':
      return expected
    case 'survey-settings': {
      const row = (
        await client.query<{
          readonly about_json: JsonValue
          readonly about_html: string
          readonly revision: number
          readonly created_at: string
          readonly updated_at: string
        }>({
          text: `select about_json, about_html, revision,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at
                 from survey_settings where singleton = true`,
        })
      ).rows[0]
      return row
        ? {
            kind: expected.kind,
            about: row.about_json,
            aboutHtml: row.about_html,
            revision: row.revision as 0,
            createdAt: canonicalTimestamp(row.created_at),
            updatedAt: canonicalTimestamp(row.updated_at),
          }
        : null
    }
    case 'survey-category': {
      const row = (
        await client.query<{
          readonly slug: string
          readonly name: string
          readonly color: string | null
          readonly is_active: boolean
          readonly revision: number
          readonly created_at: string
          readonly updated_at: string
          readonly archived_at: string | null
        }>({
          text: `select slug, name, color, is_active, revision,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at,
                        ${timeSelect('archived_at')} as archived_at
                 from survey_categories where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: expected.kind,
            slug: row.slug,
            name: row.name,
            color: row.color,
            isActive: row.is_active,
            revision: row.revision as 0,
            createdAt: canonicalTimestamp(row.created_at),
            updatedAt: canonicalTimestamp(row.updated_at),
            archivedAt: row.archived_at
              ? canonicalTimestamp(row.archived_at)
              : null,
          }
        : null
    }
    case 'survey-stored-object': {
      const row = (
        await client.query<{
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
          text: `select owner_feature, object_key, original_name, media_type,
                        size_bytes, sha256, state,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('ready_at')} as ready_at
                 from stored_objects where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      if (!row) return null
      if (
        row.owner_feature !== 'survey' ||
        row.state !== 'ready' ||
        row.ready_at === null
      ) {
        throw new MigrationOperationalError(
          'SURVEY_TARGET_OBJECT_INVALID',
          'Survey target object is not Survey-owned and ready',
        )
      }
      return {
        kind: expected.kind,
        originalName: row.original_name,
        mediaType: row.media_type,
        sizeBytes: Number(row.size_bytes),
        sha256: row.sha256,
        objectKey: row.object_key,
        createdAt: canonicalTimestamp(row.created_at),
        readyAt: canonicalTimestamp(row.ready_at),
      }
    }
    case 'survey-survey': {
      const row = (
        await client.query<{
          readonly legacy_id: string | null
          readonly title: string
          readonly description_json: JsonValue
          readonly description_html: string
          readonly category_id: string
          readonly lifecycle:
            | 'draft'
            | 'scheduled'
            | 'active'
            | 'finished'
            | 'archived'
          readonly visibility: 'public' | 'hidden'
          readonly starts_at: string | null
          readonly ends_at: string | null
          readonly comments_enabled: boolean
          readonly collects_demographics: boolean
          readonly revision: number
          readonly created_at: string
          readonly updated_at: string
          readonly finished_at: string | null
          readonly archived_at: string | null
          readonly manual_finish_reason: string | null
        }>({
          text: `select legacy_id, title, description_json, description_html,
                        category_id::text, lifecycle, visibility,
                        ${timeSelect('starts_at')} as starts_at,
                        ${timeSelect('ends_at')} as ends_at,
                        comments_enabled, collects_demographics, revision,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at,
                        ${timeSelect('finished_at')} as finished_at,
                        ${timeSelect('archived_at')} as archived_at,
                        manual_finish_reason
                 from surveys where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      if (!row) return null
      if (row.archived_at !== null) {
        throw new MigrationOperationalError(
          'SURVEY_TARGET_VALUE_INVALID',
          'Imported Survey unexpectedly became archived',
        )
      }
      return {
        kind: expected.kind,
        legacyId: row.legacy_id ?? '',
        title: row.title,
        description: row.description_json,
        descriptionHtml: row.description_html,
        categoryId: row.category_id,
        lifecycle: row.lifecycle as typeof expected.lifecycle,
        visibility: row.visibility,
        startsAt: row.starts_at ? canonicalTimestamp(row.starts_at) : null,
        endsAt: row.ends_at ? canonicalTimestamp(row.ends_at) : null,
        commentsEnabled: row.comments_enabled,
        collectsDemographics: row.collects_demographics,
        revision: row.revision as 0,
        createdAt: canonicalTimestamp(row.created_at),
        updatedAt: canonicalTimestamp(row.updated_at),
        finishedAt: row.finished_at
          ? canonicalTimestamp(row.finished_at)
          : null,
        archivedAt: null,
        manualFinishReason: row.manual_finish_reason,
      }
    }
    case 'survey-document': {
      const row = (
        await client.query({
          text: `select 1 from survey_documents
                 where survey_id = $1 and document_id = $2`,
          values: [expected.surveyId, expected.documentId],
        })
      ).rows[0]
      return row ? expected : null
    }
    case 'survey-attachment': {
      const row = (
        await client.query<{
          readonly survey_id: string
          readonly object_id: string
          readonly title: string | null
          readonly position: number
          readonly created_at: string
          readonly updated_at: string
        }>({
          text: `select survey_id::text, object_id::text, title, position,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at
                 from survey_attachments where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: expected.kind,
            surveyId: row.survey_id,
            objectId: row.object_id,
            title: row.title,
            position: row.position,
            createdAt: canonicalTimestamp(row.created_at),
            updatedAt: canonicalTimestamp(row.updated_at),
          }
        : null
    }
    case 'survey-question': {
      const row = (
        await client.query<{
          readonly survey_id: string
          readonly type: 'single' | 'multiple' | 'text'
          readonly title: string
          readonly position: number
          readonly minimum_selections: number | null
          readonly maximum_selections: number | null
          readonly maximum_length: number | null
        }>({
          text: `select survey_id::text, type, title, position,
                        minimum_selections, maximum_selections, maximum_length
                 from survey_questions where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: expected.kind,
            surveyId: row.survey_id,
            type: row.type,
            title: row.title,
            position: row.position,
            minimumSelections: row.minimum_selections,
            maximumSelections: row.maximum_selections,
            maximumLength: row.maximum_length,
          }
        : null
    }
    case 'survey-variant': {
      const row = (
        await client.query<{
          readonly survey_id: string
          readonly question_id: string
          readonly title: string
          readonly position: number
        }>({
          text: `select survey_id::text, question_id::text, title, position
                 from survey_variants where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: expected.kind,
            surveyId: row.survey_id,
            questionId: row.question_id,
            title: row.title,
            position: row.position,
          }
        : null
    }
    case 'survey-submission': {
      const row = (
        await client.query<{
          readonly survey_id: string
          readonly actor_id: string
          readonly actor_display_name: string
          readonly submitted_at: string
          readonly age_band: typeof expected.ageBand
          readonly gender: typeof expected.gender
          readonly consent_version: string | null
          readonly demographics_captured_at: string | null
        }>({
          text: `select survey_id::text, actor_id::text, actor_display_name,
                        ${timeSelect('submitted_at')} as submitted_at,
                        age_band, gender, consent_version,
                        ${timeSelect('demographics_captured_at')} as demographics_captured_at
                 from survey_submissions where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: expected.kind,
            surveyId: row.survey_id,
            actorId: row.actor_id,
            actorDisplayName: row.actor_display_name,
            submittedAt: canonicalTimestamp(row.submitted_at),
            ageBand: row.age_band,
            gender: row.gender,
            consentVersion: row.consent_version,
            demographicsCapturedAt: row.demographics_captured_at
              ? canonicalTimestamp(row.demographics_captured_at)
              : null,
          }
        : null
    }
    case 'survey-answer': {
      const row = (
        await client.query<{
          readonly survey_id: string
          readonly submission_id: string
          readonly question_id: string
          readonly type: 'single' | 'multiple' | 'text'
          readonly text: string | null
        }>({
          text: `select survey_id::text, submission_id::text, question_id::text,
                        type, text from survey_answers where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: expected.kind,
            surveyId: row.survey_id,
            submissionId: row.submission_id,
            questionId: row.question_id,
            type: row.type,
            text: row.text,
          }
        : null
    }
    case 'survey-answer-variant': {
      const row = (
        await client.query({
          text: `select 1 from survey_answer_variants
                 where answer_id = $1 and question_id = $2 and variant_id = $3`,
          values: [expected.answerId, expected.questionId, expected.variantId],
        })
      ).rows[0]
      return row ? expected : null
    }
    case 'survey-comment': {
      const row = (
        await client.query<{
          readonly survey_id: string
          readonly parent_id: string | null
          readonly actor_id: string
          readonly actor_display_name: string
          readonly message: string
          readonly moderation: 'visible' | 'hidden'
          readonly revision: number
          readonly created_at: string
          readonly updated_at: string
        }>({
          text: `select survey_id::text, parent_id::text, actor_id::text,
                        actor_display_name, message, moderation, revision,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at
                 from survey_comments where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: expected.kind,
            surveyId: row.survey_id,
            parentId: row.parent_id,
            actorId: row.actor_id,
            actorDisplayName: row.actor_display_name,
            message: row.message,
            moderation: row.moderation,
            revision: row.revision as 0,
            createdAt: canonicalTimestamp(row.created_at),
            updatedAt: canonicalTimestamp(row.updated_at),
          }
        : null
    }
    case 'survey-reaction': {
      const row = (
        await client.query<{
          readonly actor_display_name: string
          readonly reaction: 'like' | 'dislike'
          readonly created_at: string
          readonly updated_at: string
        }>({
          text: `select actor_display_name, reaction,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at
                 from survey_comment_reactions
                 where comment_id = $1 and actor_id = $2`,
          values: [expected.commentId, expected.actorId],
        })
      ).rows[0]
      return row
        ? {
            kind: expected.kind,
            commentId: expected.commentId,
            actorId: expected.actorId,
            actorDisplayName: row.actor_display_name,
            reaction: row.reaction,
            createdAt: canonicalTimestamp(row.created_at),
            updatedAt: canonicalTimestamp(row.updated_at),
          }
        : null
    }
  }
}

export const writeSurveyTargetRecord = async (
  client: Client,
  record: MigrationRecord<SurveyMigrationValue>,
  municipalityId: string,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const before = await readSurveyTargetValue(client, record)
  if (before && same(before, record.value)) return 'unchanged'
  const value = record.value
  switch (value.kind) {
    case 'survey-mapping-evidence':
      break
    case 'survey-settings':
      await client.query({
        text: `insert into survey_settings
                 (singleton, about_json, about_html, revision, created_at, updated_at)
               values (true, $1::jsonb, $2, $3, $4, $5)
               on conflict (singleton) do update set
                 about_json = excluded.about_json,
                 about_html = excluded.about_html,
                 revision = excluded.revision,
                 created_at = excluded.created_at,
                 updated_at = excluded.updated_at`,
        values: [
          JSON.stringify(value.about),
          value.aboutHtml,
          value.revision,
          value.createdAt,
          value.updatedAt,
        ],
      })
      break
    case 'survey-category':
      await client.query({
        text: `insert into survey_categories
                 (id, slug, name, color, is_active, revision, created_at, updated_at, archived_at)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
               on conflict (id) do update set
                 slug=excluded.slug, name=excluded.name, color=excluded.color,
                 is_active=excluded.is_active, revision=excluded.revision,
                 created_at=excluded.created_at, updated_at=excluded.updated_at,
                 archived_at=excluded.archived_at`,
        values: [
          record.targetId,
          value.slug,
          value.name,
          value.color,
          value.isActive,
          value.revision,
          value.createdAt,
          value.updatedAt,
          value.archivedAt,
        ],
      })
      break
    case 'survey-stored-object':
      await client.query({
        text: `insert into stored_objects
                 (id, municipality_id, owner_feature, object_key, original_name,
                  media_type, size_bytes, sha256, state, created_at, ready_at,
                  retired_at, deleted_at)
               values ($1,$2,'survey',$3,$4,$5,$6,$7,'ready',$8,$9,null,null)
               on conflict (id) do update set
                 municipality_id=excluded.municipality_id,
                 owner_feature=excluded.owner_feature,
                 object_key=excluded.object_key,
                 original_name=excluded.original_name,
                 media_type=excluded.media_type,
                 size_bytes=excluded.size_bytes,
                 sha256=excluded.sha256,
                 state=excluded.state,
                 created_at=excluded.created_at,
                 ready_at=excluded.ready_at,
                 retired_at=null,
                 deleted_at=null`,
        values: [
          record.targetId,
          municipalityId,
          value.objectKey,
          value.originalName,
          value.mediaType,
          value.sizeBytes,
          value.sha256,
          value.createdAt,
          value.readyAt,
        ],
      })
      break
    case 'survey-survey':
      await client.query({
        text: `insert into surveys
                 (id, legacy_id, title, description_json, description_html,
                  category_id, lifecycle, visibility, starts_at, ends_at,
                  comments_enabled, collects_demographics, revision, created_at,
                  updated_at, finished_at, archived_at, manual_finish_reason)
               values ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,null,$17)
               on conflict (id) do update set
                 legacy_id=excluded.legacy_id, title=excluded.title,
                 description_json=excluded.description_json,
                 description_html=excluded.description_html,
                 category_id=excluded.category_id, lifecycle=excluded.lifecycle,
                 visibility=excluded.visibility, starts_at=excluded.starts_at,
                 ends_at=excluded.ends_at,
                 comments_enabled=excluded.comments_enabled,
                 collects_demographics=excluded.collects_demographics,
                 revision=excluded.revision, created_at=excluded.created_at,
                 updated_at=excluded.updated_at, finished_at=excluded.finished_at,
                 archived_at=null, manual_finish_reason=excluded.manual_finish_reason`,
        values: [
          record.targetId,
          value.legacyId,
          value.title,
          JSON.stringify(value.description),
          value.descriptionHtml,
          value.categoryId,
          value.lifecycle,
          value.visibility,
          value.startsAt,
          value.endsAt,
          value.commentsEnabled,
          value.collectsDemographics,
          value.revision,
          value.createdAt,
          value.updatedAt,
          value.finishedAt,
          value.manualFinishReason,
        ],
      })
      await client.query({
        text: 'delete from survey_lifecycle_intents where survey_id = $1',
        values: [record.targetId],
      })
      if (
        (value.lifecycle === 'scheduled' || value.lifecycle === 'active') &&
        value.startsAt !== null &&
        value.endsAt !== null
      ) {
        await client.query({
          text: `insert into survey_lifecycle_intents
                   (survey_id, boundary, due_at, processed_at, revision, created_at, updated_at)
                 values
                   ($1,'start',$2::timestamptz,null,0,$4::timestamptz,$4::timestamptz),
                   ($1,'finish',$3::timestamptz,null,0,$4::timestamptz,$4::timestamptz)`,
          values: [
            record.targetId,
            value.startsAt,
            value.endsAt,
            value.updatedAt,
          ],
        })
      }
      break
    case 'survey-document':
      await client.query({
        text: `insert into survey_documents (survey_id, document_id)
               values ($1,$2) on conflict (survey_id, document_id) do nothing`,
        values: [value.surveyId, value.documentId],
      })
      break
    case 'survey-attachment':
      await client.query({
        text: `insert into survey_attachments
                 (id, survey_id, object_id, title, position, created_at, updated_at)
               values ($1,$2,$3,$4,$5,$6,$7)
               on conflict (id) do update set
                 survey_id=excluded.survey_id, object_id=excluded.object_id,
                 title=excluded.title, position=excluded.position,
                 created_at=excluded.created_at, updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.surveyId,
          value.objectId,
          value.title,
          value.position,
          value.createdAt,
          value.updatedAt,
        ],
      })
      break
    case 'survey-question':
      await client.query({
        text: `insert into survey_questions
                 (id, survey_id, type, title, position, minimum_selections,
                  maximum_selections, maximum_length)
               values ($1,$2,$3,$4,$5,$6,$7,$8)
               on conflict (id) do update set
                 survey_id=excluded.survey_id, type=excluded.type,
                 title=excluded.title, position=excluded.position,
                 minimum_selections=excluded.minimum_selections,
                 maximum_selections=excluded.maximum_selections,
                 maximum_length=excluded.maximum_length`,
        values: [
          record.targetId,
          value.surveyId,
          value.type,
          value.title,
          value.position,
          value.minimumSelections,
          value.maximumSelections,
          value.maximumLength,
        ],
      })
      break
    case 'survey-variant':
      await client.query({
        text: `insert into survey_variants
                 (id, survey_id, question_id, title, position)
               values ($1,$2,$3,$4,$5)
               on conflict (id) do update set
                 survey_id=excluded.survey_id, question_id=excluded.question_id,
                 title=excluded.title, position=excluded.position`,
        values: [
          record.targetId,
          value.surveyId,
          value.questionId,
          value.title,
          value.position,
        ],
      })
      break
    case 'survey-submission':
      await client.query({
        text: `insert into survey_submissions
                 (id, survey_id, actor_id, actor_display_name, submitted_at,
                  age_band, gender, consent_version, demographics_captured_at)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
               on conflict (id) do update set
                 survey_id=excluded.survey_id, actor_id=excluded.actor_id,
                 actor_display_name=excluded.actor_display_name,
                 submitted_at=excluded.submitted_at, age_band=excluded.age_band,
                 gender=excluded.gender, consent_version=excluded.consent_version,
                 demographics_captured_at=excluded.demographics_captured_at`,
        values: [
          record.targetId,
          value.surveyId,
          value.actorId,
          value.actorDisplayName,
          value.submittedAt,
          value.ageBand,
          value.gender,
          value.consentVersion,
          value.demographicsCapturedAt,
        ],
      })
      break
    case 'survey-answer':
      await client.query({
        text: `insert into survey_answers
                 (id, survey_id, submission_id, question_id, type, text)
               values ($1,$2,$3,$4,$5,$6)
               on conflict (id) do update set
                 survey_id=excluded.survey_id, submission_id=excluded.submission_id,
                 question_id=excluded.question_id, type=excluded.type,
                 text=excluded.text`,
        values: [
          record.targetId,
          value.surveyId,
          value.submissionId,
          value.questionId,
          value.type,
          value.text,
        ],
      })
      break
    case 'survey-answer-variant':
      await client.query({
        text: `insert into survey_answer_variants
                 (answer_id, question_id, variant_id)
               values ($1,$2,$3)
               on conflict (answer_id, variant_id) do update set
                 question_id=excluded.question_id`,
        values: [value.answerId, value.questionId, value.variantId],
      })
      break
    case 'survey-comment':
      await client.query({
        text: `insert into survey_comments
                 (id, survey_id, parent_id, actor_id, actor_display_name,
                  message, moderation, revision, created_at, updated_at)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
               on conflict (id) do update set
                 survey_id=excluded.survey_id, parent_id=excluded.parent_id,
                 actor_id=excluded.actor_id,
                 actor_display_name=excluded.actor_display_name,
                 message=excluded.message, moderation=excluded.moderation,
                 revision=excluded.revision, created_at=excluded.created_at,
                 updated_at=excluded.updated_at`,
        values: [
          record.targetId,
          value.surveyId,
          value.parentId,
          value.actorId,
          value.actorDisplayName,
          value.message,
          value.moderation,
          value.revision,
          value.createdAt,
          value.updatedAt,
        ],
      })
      break
    case 'survey-reaction':
      await client.query({
        text: `insert into survey_comment_reactions
                 (comment_id, actor_id, actor_display_name, reaction,
                  created_at, updated_at)
               values ($1,$2,$3,$4,$5,$6)
               on conflict (comment_id, actor_id) do update set
                 actor_display_name=excluded.actor_display_name,
                 reaction=excluded.reaction, created_at=excluded.created_at,
                 updated_at=excluded.updated_at`,
        values: [
          value.commentId,
          value.actorId,
          value.actorDisplayName,
          value.reaction,
          value.createdAt,
          value.updatedAt,
        ],
      })
      break
  }
  const after = await readSurveyTargetValue(client, record)
  if (!after || !same(after, value)) {
    throw new MigrationOperationalError(
      'SURVEY_TARGET_READBACK_MISMATCH',
      `Survey target ${value.kind} row disagrees immediately after write`,
    )
  }
  return before ? 'updated' : 'inserted'
}
