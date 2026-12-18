import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type { PublicDiscussionsMigrationValue } from './public-discussions-model'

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
      'PUBLIC_DISCUSSIONS_TARGET_TIMESTAMP_INVALID',
      'Public Discussions target contains an invalid timestamp',
    )
  }
  return parsed
    .toISOString()
    .replace(/\.\d{3}Z$/u, (fraction) => fraction.replace('Z', '000Z'))
}

const timeSelect = (column: string): string =>
  `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`

const same = (
  left: PublicDiscussionsMigrationValue,
  right: PublicDiscussionsMigrationValue,
): boolean =>
  checksumJson(left as unknown as JsonValue) ===
  checksumJson(right as unknown as JsonValue)

type DictionaryValue = Extract<
  PublicDiscussionsMigrationValue,
  {
    readonly kind:
      | 'public-discussion-category'
      | 'public-discussion-type'
      | 'public-discussion-tag'
  }
>

const dictionaryTable = (kind: DictionaryValue['kind']): string => {
  switch (kind) {
    case 'public-discussion-category':
      return 'public_discussion_categories'
    case 'public-discussion-type':
      return 'public_discussion_types'
    case 'public-discussion-tag':
      return 'public_discussion_tags'
  }
}

const referenceFromColumns = (input: {
  readonly kind: 'community-structure-unit' | 'enterprise'
  readonly communityId: string | null
  readonly enterpriseId: string | null
}): {
  readonly kind: 'community-structure-unit' | 'enterprise'
  readonly id: string
} => {
  if (input.kind === 'community-structure-unit' && input.communityId) {
    return { kind: input.kind, id: input.communityId }
  }
  if (input.kind === 'enterprise' && input.enterpriseId) {
    return { kind: input.kind, id: input.enterpriseId }
  }
  throw new MigrationOperationalError(
    'PUBLIC_DISCUSSIONS_TARGET_REFERENCE_INVALID',
    'Public Discussions target reference columns violate their discriminator',
  )
}

export const readPublicDiscussionsTargetValue = async (
  client: Client,
  record: MigrationRecord<PublicDiscussionsMigrationValue>,
): Promise<PublicDiscussionsMigrationValue | null> => {
  const expected = record.value
  switch (expected.kind) {
    case 'public-discussion-mapping-evidence':
      return expected
    case 'public-discussions-settings': {
      const row = (
        await client.query<{
          readonly about_json: JsonValue
          readonly about_html: string
          readonly source_html_sha256: string | null
          readonly revision: number
          readonly created_at: string
          readonly updated_at: string
        }>({
          text: `select about_json, about_html, source_html_sha256, revision,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at
                 from public_discussions_settings where key = 'default'`,
        })
      ).rows[0]
      return row
        ? {
            kind: expected.kind,
            about: row.about_json,
            aboutHtml: row.about_html,
            sourceHtmlSha256: row.source_html_sha256 ?? '',
            revision: row.revision,
            createdAt: canonicalTimestamp(row.created_at),
            updatedAt: canonicalTimestamp(row.updated_at),
          }
        : null
    }
    case 'public-discussion-category':
    case 'public-discussion-type':
    case 'public-discussion-tag': {
      const row = (
        await client.query<{
          readonly name: string
          readonly color: string | null
          readonly is_active: boolean
          readonly revision: number
          readonly created_at: string
          readonly updated_at: string
        }>({
          text: `select name, color, is_active, revision,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at
                 from ${dictionaryTable(expected.kind)} where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: expected.kind,
            name: row.name,
            color: row.color,
            isActive: row.is_active,
            revision: row.revision,
            createdAt: canonicalTimestamp(row.created_at),
            updatedAt: canonicalTimestamp(row.updated_at),
          }
        : null
    }
    case 'public-discussion-stored-object': {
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
        row.owner_feature !== 'public-discussions' ||
        row.state !== 'ready' ||
        row.ready_at === null
      ) {
        throw new MigrationOperationalError(
          'PUBLIC_DISCUSSIONS_TARGET_OBJECT_INVALID',
          'Public Discussions target object is not feature-owned and ready',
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
    case 'public-discussion-content-object': {
      const row = (
        await client.query<{
          readonly owner_kind: typeof expected.ownerKind
          readonly owner_id: string
          readonly object_id: string
          readonly position: number
        }>({
          text: `select owner_kind, owner_id, object_id::text, position
                 from public_discussion_content_objects
                 where owner_kind = $1 and owner_id = $2 and position = $3`,
          values: [expected.ownerKind, expected.ownerId, expected.position],
        })
      ).rows[0]
      return row
        ? {
            kind: expected.kind,
            ownerKind: row.owner_kind,
            ownerId: row.owner_id,
            objectId: row.object_id,
            position: row.position,
          }
        : null
    }
    case 'public-discussion-act': {
      const row = (
        await client.query<{
          readonly legacy_id: string
          readonly title: string
          readonly lifecycle: typeof expected.lifecycle
          readonly visibility: typeof expected.visibility
          readonly intro_json: JsonValue
          readonly intro_html: string
          readonly source_html_sha256: string | null
          readonly category_id: string
          readonly type_id: string
          readonly author_kind: 'community-structure-unit' | 'enterprise'
          readonly author_community_unit_id: string | null
          readonly author_enterprise_id: string | null
          readonly initiator_kind: 'community-structure-unit' | 'enterprise'
          readonly initiator_community_unit_id: string | null
          readonly initiator_enterprise_id: string | null
          readonly opens_at: string
          readonly closes_at: string
          readonly revision: number
          readonly created_at: string
          readonly updated_at: string
          readonly archived_at: string | null
          readonly closed_at: string | null
          readonly close_reason: string | null
        }>({
          text: `select legacy_id, title, lifecycle, visibility, intro_json,
                        intro_html, source_html_sha256, category_id::text,
                        type_id::text, author_kind,
                        author_community_unit_id::text,
                        author_enterprise_id::text, initiator_kind,
                        initiator_community_unit_id::text,
                        initiator_enterprise_id::text,
                        ${timeSelect('opens_at')} as opens_at,
                        ${timeSelect('closes_at')} as closes_at, revision,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at,
                        ${timeSelect('archived_at')} as archived_at,
                        ${timeSelect('closed_at')} as closed_at, close_reason
                 from public_discussion_acts where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      if (!row) return null
      return {
        kind: expected.kind,
        legacyId: row.legacy_id,
        title: row.title,
        lifecycle: row.lifecycle,
        visibility: row.visibility,
        intro: row.intro_json,
        introHtml: row.intro_html,
        sourceHtmlSha256: row.source_html_sha256 ?? '',
        categoryId: row.category_id,
        typeId: row.type_id,
        author: referenceFromColumns({
          kind: row.author_kind,
          communityId: row.author_community_unit_id,
          enterpriseId: row.author_enterprise_id,
        }),
        initiator: referenceFromColumns({
          kind: row.initiator_kind,
          communityId: row.initiator_community_unit_id,
          enterpriseId: row.initiator_enterprise_id,
        }),
        opensAt: canonicalTimestamp(row.opens_at),
        closesAt: canonicalTimestamp(row.closes_at),
        revision: row.revision,
        createdAt: canonicalTimestamp(row.created_at),
        updatedAt: canonicalTimestamp(row.updated_at),
        archivedAt:
          row.archived_at === null ? null : canonicalTimestamp(row.archived_at),
        closedAt:
          row.closed_at === null ? null : canonicalTimestamp(row.closed_at),
        closeReason: row.close_reason,
      }
    }
    case 'public-discussion-act-tag': {
      const row = (
        await client.query({
          text: `select 1 from public_discussion_act_tags
                 where act_id = $1 and tag_id = $2`,
          values: [expected.actId, expected.tagId],
        })
      ).rows[0]
      return row ? expected : null
    }
    case 'public-discussion-act-document': {
      const row = (
        await client.query<{ readonly position: number }>({
          text: `select position from public_discussion_act_documents
                 where act_id = $1 and document_id = $2`,
          values: [expected.actId, expected.documentId],
        })
      ).rows[0]
      return row ? { ...expected, position: row.position } : null
    }
    case 'public-discussion-section': {
      const row = (
        await client.query<{
          readonly act_id: string
          readonly anchor_key: string
          readonly title: string | null
          readonly content_json: JsonValue
          readonly content_html: string
          readonly source_html_sha256: string | null
          readonly position: number
        }>({
          text: `select act_id::text, anchor_key, title, content_json,
                        content_html, source_html_sha256, position
                 from public_discussion_sections where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: expected.kind,
            actId: row.act_id,
            anchorKey: row.anchor_key,
            title: row.title,
            content: row.content_json,
            contentHtml: row.content_html,
            sourceHtmlSha256: row.source_html_sha256 ?? '',
            position: row.position,
          }
        : null
    }
    case 'public-discussion-comment': {
      const row = (
        await client.query<{
          readonly act_id: string | null
          readonly section_id: string | null
          readonly parent_id: string | null
          readonly actor_id: string
          readonly actor_display_name: string
          readonly message: string
          readonly moderation: 'visible' | 'hidden'
          readonly created_at: string
          readonly updated_at: string
        }>({
          text: `select act_id::text, section_id::text, parent_id::text,
                        actor_id::text, actor_display_name, message, moderation,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at
                 from public_discussion_comments where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      if (!row) return null
      const target = row.act_id
        ? ({ kind: 'act' as const, id: row.act_id } as const)
        : row.section_id
          ? ({ kind: 'section' as const, id: row.section_id } as const)
          : null
      if (!target) {
        throw new MigrationOperationalError(
          'PUBLIC_DISCUSSIONS_TARGET_COMMENT_INVALID',
          'Public Discussions target comment has no target',
        )
      }
      return {
        kind: expected.kind,
        target,
        parentId: row.parent_id,
        actor: {
          ...expected.actor,
          id: row.actor_id,
          displayName: row.actor_display_name,
        },
        message: row.message,
        moderation: row.moderation,
        createdAt: canonicalTimestamp(row.created_at),
        updatedAt: canonicalTimestamp(row.updated_at),
      }
    }
    case 'public-discussion-act-reaction':
    case 'public-discussion-section-reaction':
    case 'public-discussion-comment-reaction': {
      const table =
        expected.kind === 'public-discussion-act-reaction'
          ? 'public_discussion_act_reactions'
          : expected.kind === 'public-discussion-section-reaction'
            ? 'public_discussion_section_reactions'
            : 'public_discussion_comment_reactions'
      const targetColumn =
        expected.kind === 'public-discussion-act-reaction'
          ? 'act_id'
          : expected.kind === 'public-discussion-section-reaction'
            ? 'section_id'
            : 'comment_id'
      const row = (
        await client.query<{
          readonly actor_id: string
          readonly reaction: 'like' | 'dislike'
          readonly created_at: string
          readonly updated_at: string
        }>({
          text: `select actor_id::text, reaction,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at
                 from ${table} where ${targetColumn} = $1 and actor_id = $2`,
          values: [expected.targetId, expected.actor.id],
        })
      ).rows[0]
      return row
        ? {
            kind: expected.kind,
            targetId: expected.targetId,
            actor: { ...expected.actor, id: row.actor_id },
            reaction: row.reaction,
            createdAt: canonicalTimestamp(row.created_at),
            updatedAt: canonicalTimestamp(row.updated_at),
          }
        : null
    }
    case 'public-discussion-consultation': {
      const row = (
        await client.query<{
          readonly legacy_id: string
          readonly title: string
          readonly description_json: JsonValue
          readonly description_html: string
          readonly source_html_sha256: string | null
          readonly starts_at: string
          readonly visibility: 'public' | 'hidden'
          readonly initiator_kind:
            | 'community-structure-unit'
            | 'enterprise'
            | null
          readonly initiator_community_unit_id: string | null
          readonly initiator_enterprise_id: string | null
          readonly address_json: Extract<
            PublicDiscussionsMigrationValue,
            { readonly kind: 'public-discussion-consultation' }
          >['address']
          readonly address_note: string | null
          readonly revision: number
          readonly created_at: string
          readonly updated_at: string
          readonly archived_at: string | null
        }>({
          text: `select legacy_id, title, description_json, description_html,
                        source_html_sha256,
                        ${timeSelect('starts_at')} as starts_at, visibility,
                        initiator_kind, initiator_community_unit_id::text,
                        initiator_enterprise_id::text, address_json,
                        address_note, revision,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at,
                        ${timeSelect('archived_at')} as archived_at
                 from public_discussion_consultations where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      if (!row) return null
      return {
        kind: expected.kind,
        legacyId: row.legacy_id,
        title: row.title,
        description: row.description_json,
        descriptionHtml: row.description_html,
        sourceHtmlSha256: row.source_html_sha256 ?? '',
        startsAt: canonicalTimestamp(row.starts_at),
        visibility: row.visibility,
        initiator: row.initiator_kind
          ? referenceFromColumns({
              kind: row.initiator_kind,
              communityId: row.initiator_community_unit_id,
              enterpriseId: row.initiator_enterprise_id,
            })
          : null,
        address: row.address_json,
        addressNote: row.address_note,
        revision: row.revision,
        createdAt: canonicalTimestamp(row.created_at),
        updatedAt: canonicalTimestamp(row.updated_at),
        archivedAt:
          row.archived_at === null ? null : canonicalTimestamp(row.archived_at),
      }
    }
    case 'public-discussion-consultation-act': {
      const row = (
        await client.query<{ readonly position: number }>({
          text: `select position from public_discussion_consultation_acts
                 where consultation_id = $1 and act_id = $2`,
          values: [expected.consultationId, expected.actId],
        })
      ).rows[0]
      return row ? { ...expected, position: row.position } : null
    }
  }
}

const assertInsertedValue = async (
  client: Client,
  record: MigrationRecord<PublicDiscussionsMigrationValue>,
): Promise<'inserted'> => {
  const actual = await readPublicDiscussionsTargetValue(client, record)
  if (!actual || !same(actual, record.value)) {
    throw new MigrationOperationalError(
      'PUBLIC_DISCUSSIONS_TARGET_VALUE_MISMATCH',
      'Inserted Public Discussions target value disagrees with the immutable plan',
    )
  }
  return 'inserted'
}

const referenceColumns = (reference: {
  readonly kind: 'community-structure-unit' | 'enterprise'
  readonly id: string
}): readonly [string, string | null, string | null] =>
  reference.kind === 'community-structure-unit'
    ? [reference.kind, reference.id, null]
    : [reference.kind, null, reference.id]

export const writePublicDiscussionsTargetRecord = async (
  client: Client,
  record: MigrationRecord<PublicDiscussionsMigrationValue>,
  municipalityId: string,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const before = await readPublicDiscussionsTargetValue(client, record)
  if (before) {
    if (same(before, record.value)) return 'unchanged'
    throw new MigrationOperationalError(
      'PUBLIC_DISCUSSIONS_TARGET_VALUE_CONFLICT',
      'Existing Public Discussions target row disagrees with the immutable plan',
    )
  }
  const value = record.value
  switch (value.kind) {
    case 'public-discussion-mapping-evidence':
      return 'unchanged'
    case 'public-discussions-settings':
      await client.query({
        text: `insert into public_discussions_settings
                 (key, about_json, about_html, source_html_sha256, revision,
                  created_at, updated_at)
               values ('default',$1::jsonb,$2,$3,0,$4::timestamptz,$5::timestamptz)`,
        values: [
          JSON.stringify(value.about),
          value.aboutHtml,
          value.sourceHtmlSha256,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return assertInsertedValue(client, record)
    case 'public-discussion-category':
    case 'public-discussion-type':
    case 'public-discussion-tag':
      await client.query({
        text: `insert into ${dictionaryTable(value.kind)}
                 (id, name, color, is_active, revision, created_at, updated_at)
               values ($1,$2,$3,$4,0,$5::timestamptz,$6::timestamptz)`,
        values: [
          record.targetId,
          value.name,
          value.color,
          value.isActive,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return assertInsertedValue(client, record)
    case 'public-discussion-stored-object':
      await client.query({
        text: `insert into stored_objects
                 (id, municipality_id, owner_feature, object_key,
                  original_name, media_type, size_bytes, sha256, state,
                  created_at, ready_at, retired_at, deleted_at)
               values ($1,$2,'public-discussions',$3,$4,$5,$6,$7,'ready',
                       $8::timestamptz,$9::timestamptz,null,null)`,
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
      return assertInsertedValue(client, record)
    case 'public-discussion-content-object':
      await client.query({
        text: `insert into public_discussion_content_objects
                 (owner_kind, owner_id, object_id, position)
               values ($1,$2,$3,$4)`,
        values: [
          value.ownerKind,
          value.ownerId,
          value.objectId,
          value.position,
        ],
      })
      return assertInsertedValue(client, record)
    case 'public-discussion-act': {
      const [authorKind, authorCommunityId, authorEnterpriseId] =
        referenceColumns(value.author)
      const [initiatorKind, initiatorCommunityId, initiatorEnterpriseId] =
        referenceColumns(value.initiator)
      await client.query({
        text: `insert into public_discussion_acts
          (id, legacy_id, title, lifecycle, visibility, intro_json, intro_html,
           source_html_sha256, category_id, type_id, author_kind,
           author_community_unit_id, author_enterprise_id, initiator_kind,
           initiator_community_unit_id, initiator_enterprise_id, opens_at,
           closes_at, revision, created_at, updated_at, archived_at, closed_at,
           close_reason)
          values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14,
                  $15,$16,$17::timestamptz,$18::timestamptz,0,
                  $19::timestamptz,$20::timestamptz,$21::timestamptz,
                  $22::timestamptz,$23)`,
        values: [
          record.targetId,
          value.legacyId,
          value.title,
          value.lifecycle,
          value.visibility,
          JSON.stringify(value.intro),
          value.introHtml,
          value.sourceHtmlSha256,
          value.categoryId,
          value.typeId,
          authorKind,
          authorCommunityId,
          authorEnterpriseId,
          initiatorKind,
          initiatorCommunityId,
          initiatorEnterpriseId,
          value.opensAt,
          value.closesAt,
          value.createdAt,
          value.updatedAt,
          value.archivedAt,
          value.closedAt,
          value.closeReason,
        ],
      })
      if (value.lifecycle === 'scheduled' || value.lifecycle === 'open') {
        await client.query({
          text: `insert into public_discussion_act_lifecycle_intents
                   (act_id, boundary, due_at, processed_at, revision, created_at, updated_at)
                 values
                   ($1,'open',$2::timestamptz,null,0,$4::timestamptz,$4::timestamptz),
                   ($1,'close',$3::timestamptz,null,0,$4::timestamptz,$4::timestamptz)`,
          values: [
            record.targetId,
            value.opensAt,
            value.closesAt,
            value.updatedAt,
          ],
        })
      }
      return assertInsertedValue(client, record)
    }
    case 'public-discussion-act-tag':
      await client.query({
        text: `insert into public_discussion_act_tags (act_id, tag_id)
               values ($1,$2)`,
        values: [value.actId, value.tagId],
      })
      return assertInsertedValue(client, record)
    case 'public-discussion-act-document':
      await client.query({
        text: `insert into public_discussion_act_documents
                 (act_id, document_id, position) values ($1,$2,$3)`,
        values: [value.actId, value.documentId, value.position],
      })
      return assertInsertedValue(client, record)
    case 'public-discussion-section':
      await client.query({
        text: `insert into public_discussion_sections
                 (id, act_id, anchor_key, title, content_json, content_html,
                  source_html_sha256, position)
               values ($1,$2,$3,$4,$5::jsonb,$6,$7,$8)`,
        values: [
          record.targetId,
          value.actId,
          value.anchorKey,
          value.title,
          JSON.stringify(value.content),
          value.contentHtml,
          value.sourceHtmlSha256,
          value.position,
        ],
      })
      return assertInsertedValue(client, record)
    case 'public-discussion-comment':
      await client.query({
        text: `insert into public_discussion_comments
                 (id, act_id, section_id, parent_id, actor_id,
                  actor_display_name, message, moderation, created_at,
                  updated_at)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9::timestamptz,
                       $10::timestamptz)`,
        values: [
          record.targetId,
          value.target.kind === 'act' ? value.target.id : null,
          value.target.kind === 'section' ? value.target.id : null,
          value.parentId,
          value.actor.id,
          value.actor.displayName,
          value.message,
          value.moderation,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return assertInsertedValue(client, record)
    case 'public-discussion-act-reaction':
    case 'public-discussion-section-reaction':
    case 'public-discussion-comment-reaction': {
      const table =
        value.kind === 'public-discussion-act-reaction'
          ? 'public_discussion_act_reactions'
          : value.kind === 'public-discussion-section-reaction'
            ? 'public_discussion_section_reactions'
            : 'public_discussion_comment_reactions'
      const column =
        value.kind === 'public-discussion-act-reaction'
          ? 'act_id'
          : value.kind === 'public-discussion-section-reaction'
            ? 'section_id'
            : 'comment_id'
      await client.query({
        text: `insert into ${table}
                 (${column}, actor_id, reaction, created_at, updated_at)
               values ($1,$2,$3,$4::timestamptz,$5::timestamptz)`,
        values: [
          value.targetId,
          value.actor.id,
          value.reaction,
          value.createdAt,
          value.updatedAt,
        ],
      })
      return assertInsertedValue(client, record)
    }
    case 'public-discussion-consultation': {
      const [initiatorKind, initiatorCommunityId, initiatorEnterpriseId] =
        value.initiator
          ? referenceColumns(value.initiator)
          : ([null, null, null] as const)
      await client.query({
        text: `insert into public_discussion_consultations
          (id, legacy_id, title, description_json, description_html,
           source_html_sha256, starts_at, visibility, initiator_kind,
           initiator_community_unit_id, initiator_enterprise_id, address_json,
           address_note, revision, created_at, updated_at, archived_at)
          values ($1,$2,$3,$4::jsonb,$5,$6,$7::timestamptz,$8,$9,$10,$11,
                  $12::jsonb,$13,0,$14::timestamptz,$15::timestamptz,
                  $16::timestamptz)`,
        values: [
          record.targetId,
          value.legacyId,
          value.title,
          JSON.stringify(value.description),
          value.descriptionHtml,
          value.sourceHtmlSha256,
          value.startsAt,
          value.visibility,
          initiatorKind,
          initiatorCommunityId,
          initiatorEnterpriseId,
          JSON.stringify(value.address),
          value.addressNote,
          value.createdAt,
          value.updatedAt,
          value.archivedAt,
        ],
      })
      if (value.archivedAt === null) {
        await client.query({
          text: `insert into public_discussion_consultation_lifecycle_intents
                   (consultation_id, due_at, processed_at, revision, created_at, updated_at)
                 values ($1,$2::timestamptz,null,0,$3::timestamptz,$3::timestamptz)`,
          values: [record.targetId, value.startsAt, value.updatedAt],
        })
      }
      return assertInsertedValue(client, record)
    }
    case 'public-discussion-consultation-act':
      await client.query({
        text: `insert into public_discussion_consultation_acts
                 (consultation_id, act_id, position) values ($1,$2,$3)`,
        values: [value.consultationId, value.actId, value.position],
      })
      return assertInsertedValue(client, record)
  }
}
