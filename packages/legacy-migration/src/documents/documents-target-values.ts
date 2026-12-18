import type { Client, QueryResultRow } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type { DocumentsMigrationValue } from './documents-model'

const canonicalTimestamp = (value: Date | string): string => {
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'DOCUMENTS_TARGET_TIMESTAMP_INVALID',
      'Documents target contains an invalid timestamp',
    )
  }
  return parsed.toISOString()
}

const readSingle = async <Row extends QueryResultRow>(
  client: Client,
  text: string,
  values: readonly unknown[],
): Promise<Row | null> =>
  (await client.query<Row>({ text, values: [...values] })).rows[0] ?? null

export const readDocumentsTargetValue = async (
  client: Client,
  targetId: string,
  expected: DocumentsMigrationValue,
): Promise<DocumentsMigrationValue | null> => {
  if (expected.kind === 'type') {
    const row = await readSingle<{
      title: string
      color: string | null
      sort_order: number
      is_active: boolean
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select title, color, sort_order, is_active, created_at, updated_at
       from document_types where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'type',
          title: row.title,
          color: row.color,
          sortOrder: row.sort_order,
          isActive: row.is_active,
          createdAt: canonicalTimestamp(row.created_at),
          updatedAt: canonicalTimestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'business-status') {
    const row = await readSingle<{
      title: string
      color: string | null
      is_active: boolean
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select title, color, is_active, created_at, updated_at
       from document_statuses where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'business-status',
          title: row.title,
          color: row.color,
          isActive: row.is_active,
          createdAt: canonicalTimestamp(row.created_at),
          updatedAt: canonicalTimestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'category') {
    const row = await readSingle<{
      title: string
      sort_order: number
      is_active: boolean
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select title, sort_order, is_active, created_at, updated_at
       from document_categories where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'category',
          title: row.title,
          sortOrder: row.sort_order,
          isActive: row.is_active,
          createdAt: canonicalTimestamp(row.created_at),
          updatedAt: canonicalTimestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'tag') {
    const row = await readSingle<{
      title: string
      color: string | null
      is_active: boolean
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select title, color, is_active, created_at, updated_at
       from document_tags where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'tag',
          title: row.title,
          color: row.color,
          isActive: row.is_active,
          createdAt: canonicalTimestamp(row.created_at),
          updatedAt: canonicalTimestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'keyword') {
    const row = await readSingle<{
      title: string
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select title, created_at, updated_at
       from document_keywords where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'keyword',
          title: row.title,
          createdAt: canonicalTimestamp(row.created_at),
          updatedAt: canonicalTimestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'convocation') {
    const row = await readSingle<{
      title: string
      sort_order: number | null
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select title, sort_order, created_at, updated_at
       from document_convocations where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'convocation',
          title: row.title,
          sortOrder: row.sort_order,
          createdAt: canonicalTimestamp(row.created_at),
          updatedAt: canonicalTimestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'session') {
    const row = await readSingle<{
      convocation_id: string | null
      title: string
      sort_order: number | null
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select convocation_id::text, title, sort_order, created_at, updated_at
       from document_sessions where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'session',
          convocationId: row.convocation_id,
          title: row.title,
          sortOrder: row.sort_order,
          createdAt: canonicalTimestamp(row.created_at),
          updatedAt: canonicalTimestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'stored-object') {
    const row = await readSingle<{
      municipality_id: string
      owner_feature: string
      object_key: string
      original_name: string
      media_type: string
      size_bytes: string
      sha256: string
      state: string
      created_at: Date | string
      ready_at: Date | string | null
    }>(
      client,
      `select municipality_id::text, owner_feature, object_key, original_name,
              media_type, size_bytes::text, sha256, state, created_at, ready_at
       from stored_objects where id = $1`,
      [targetId],
    )
    if (!row) return null
    const sizeBytes = Number(row.size_bytes)
    if (
      row.owner_feature !== 'documents' ||
      row.state !== 'ready' ||
      row.ready_at === null ||
      !Number.isSafeInteger(sizeBytes) ||
      sizeBytes < 0
    ) {
      throw new MigrationOperationalError(
        'DOCUMENTS_TARGET_OBJECT_METADATA_INVALID',
        'Documents target object has invalid owner, lifecycle, or size metadata',
      )
    }
    return {
      kind: 'stored-object',
      municipalityId: row.municipality_id,
      ownerFeature: 'documents',
      objectKey: row.object_key,
      originalName: row.original_name,
      mediaType: row.media_type,
      sizeBytes,
      sha256: row.sha256,
      state: 'ready',
      createdAt: canonicalTimestamp(row.created_at),
      readyAt: canonicalTimestamp(row.ready_at),
    }
  }
  if (expected.kind === 'document') {
    const row = await readSingle<{
      number: string | null
      title: string
      state: 'draft' | 'published'
      type_id: string
      business_status_id: string
      category_id: string | null
      session_id: string | null
      convocation_id: string | null
      responsible_unit_id: string | null
      publication_date: string
      accepted_on: string | null
      expires_on: string | null
      created_at: Date | string
      updated_at: Date | string
      archived_at: Date | string | null
    }>(
      client,
      `select number, title, state, type_id::text, business_status_id::text,
              category_id::text, session_id::text, convocation_id::text,
              responsible_unit_id::text, publication_date::text,
              accepted_on::text, expires_on::text, created_at, updated_at,
              archived_at
       from documents where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'document',
          number: row.number,
          title: row.title,
          state: row.state,
          typeId: row.type_id,
          businessStatusId: row.business_status_id,
          categoryId: row.category_id,
          sessionId: row.session_id,
          convocationId: row.convocation_id,
          responsibleUnitId: row.responsible_unit_id,
          publicationDate: row.publication_date,
          acceptedOn: row.accepted_on,
          expiresOn: row.expires_on,
          createdAt: canonicalTimestamp(row.created_at),
          updatedAt: canonicalTimestamp(row.updated_at),
          archivedAt:
            row.archived_at === null
              ? null
              : canonicalTimestamp(row.archived_at),
        }
      : null
  }
  if (expected.kind === 'document-tag') {
    const row = await readSingle<{ document_id: string; tag_id: string }>(
      client,
      `select document_id::text, tag_id::text from document_tag_links
       where document_id = $1 and tag_id = $2`,
      [expected.documentId, expected.tagId],
    )
    return row
      ? {
          kind: 'document-tag',
          documentId: row.document_id,
          tagId: row.tag_id,
        }
      : null
  }
  if (expected.kind === 'document-keyword') {
    const row = await readSingle<{ document_id: string; keyword_id: string }>(
      client,
      `select document_id::text, keyword_id::text from document_keyword_links
       where document_id = $1 and keyword_id = $2`,
      [expected.documentId, expected.keywordId],
    )
    return row
      ? {
          kind: 'document-keyword',
          documentId: row.document_id,
          keywordId: row.keyword_id,
        }
      : null
  }
  if (expected.kind === 'document-relation') {
    const row = await readSingle<{
      source_document_id: string
      target_document_id: string
    }>(
      client,
      `select source_document_id::text, target_document_id::text
       from document_relations
       where source_document_id = $1 and target_document_id = $2`,
      [expected.sourceDocumentId, expected.targetDocumentId],
    )
    return row
      ? {
          kind: 'document-relation',
          sourceDocumentId: row.source_document_id,
          targetDocumentId: row.target_document_id,
        }
      : null
  }
  if (expected.kind === 'document-attachment') {
    const row = await readSingle<{
      document_id: string
      stored_object_id: string | null
      role: 'main' | 'attachment'
      title: string | null
      sort_order: number
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select document_id::text, stored_object_id::text, role, title,
              sort_order, created_at, updated_at
       from document_attachments where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'document-attachment',
          documentId: row.document_id,
          storedObjectId: row.stored_object_id,
          role: row.role,
          title: row.title,
          sortOrder: row.sort_order,
          createdAt: canonicalTimestamp(row.created_at),
          updatedAt: canonicalTimestamp(row.updated_at),
        }
      : null
  }
  if (expected.kind === 'archive') {
    const row = await readSingle<{
      slug: string
      title: string
      year: number | null
      state: 'draft' | 'published'
      sort_order: number
      created_at: Date | string
      updated_at: Date | string
      archived_at: Date | string | null
    }>(
      client,
      `select slug, title, year, state, sort_order, created_at, updated_at,
              archived_at from document_archives where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'archive',
          slug: row.slug,
          title: row.title,
          year: row.year,
          state: row.state,
          sortOrder: row.sort_order,
          createdAt: canonicalTimestamp(row.created_at),
          updatedAt: canonicalTimestamp(row.updated_at),
          archivedAt:
            row.archived_at === null
              ? null
              : canonicalTimestamp(row.archived_at),
        }
      : null
  }
  if (expected.kind === 'archive-directory') {
    const row = await readSingle<{
      archive_id: string
      parent_id: string | null
      sort_order: number
      created_at: Date | string
      updated_at: Date | string
    }>(
      client,
      `select archive_id::text, parent_id::text, sort_order, created_at,
              updated_at from document_archive_directories where id = $1`,
      [targetId],
    )
    return row
      ? {
          kind: 'archive-directory',
          archiveId: row.archive_id,
          parentId: row.parent_id,
          sortOrder: row.sort_order,
          createdAt: canonicalTimestamp(row.created_at),
          updatedAt: canonicalTimestamp(row.updated_at),
        }
      : null
  }
  const row = await readSingle<{
    archive_id: string
    directory_id: string | null
    stored_object_id: string | null
    sort_order: number
    created_at: Date | string
    updated_at: Date | string
  }>(
    client,
    `select archive_id::text, directory_id::text, stored_object_id::text,
            sort_order, created_at, updated_at
     from document_archive_files where id = $1`,
    [targetId],
  )
  return row
    ? {
        kind: 'archive-file',
        archiveId: row.archive_id,
        directoryId: row.directory_id,
        storedObjectId: row.stored_object_id,
        sortOrder: row.sort_order,
        createdAt: canonicalTimestamp(row.created_at),
        updatedAt: canonicalTimestamp(row.updated_at),
      }
    : null
}

const sameValue = (
  left: DocumentsMigrationValue,
  right: DocumentsMigrationValue,
): boolean =>
  checksumJson(left as unknown as JsonValue) ===
  checksumJson(right as unknown as JsonValue)

export const writeDocumentsTargetRecord = async (
  client: Client,
  record: MigrationRecord<DocumentsMigrationValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const existing = await readDocumentsTargetValue(
    client,
    record.targetId,
    record.value,
  )
  if (existing && sameValue(existing, record.value)) return 'unchanged'
  const value = record.value
  if (value.kind === 'stored-object' && existing) {
    throw new MigrationOperationalError(
      'DOCUMENTS_TARGET_OBJECT_METADATA_CONFLICT',
      'Existing immutable Documents object metadata disagrees with the plan',
    )
  }
  if (value.kind === 'type') {
    await client.query({
      text: `insert into document_types
               (id, title, color, sort_order, is_active, created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz)
             on conflict (id) do update set
               title = excluded.title, color = excluded.color,
               sort_order = excluded.sort_order, is_active = excluded.is_active,
               created_at = excluded.created_at, updated_at = excluded.updated_at`,
      values: [
        record.targetId,
        value.title,
        value.color,
        value.sortOrder,
        value.isActive,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'business-status') {
    await client.query({
      text: `insert into document_statuses
               (id, title, color, is_active, created_at, updated_at)
             values ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz)
             on conflict (id) do update set
               title = excluded.title, color = excluded.color,
               is_active = excluded.is_active, created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [
        record.targetId,
        value.title,
        value.color,
        value.isActive,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'category') {
    await client.query({
      text: `insert into document_categories
               (id, title, sort_order, is_active, created_at, updated_at)
             values ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz)
             on conflict (id) do update set
               title = excluded.title, sort_order = excluded.sort_order,
               is_active = excluded.is_active, created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [
        record.targetId,
        value.title,
        value.sortOrder,
        value.isActive,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'tag') {
    await client.query({
      text: `insert into document_tags
               (id, title, color, is_active, created_at, updated_at)
             values ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz)
             on conflict (id) do update set
               title = excluded.title, color = excluded.color,
               is_active = excluded.is_active, created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [
        record.targetId,
        value.title,
        value.color,
        value.isActive,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'keyword') {
    await client.query({
      text: `insert into document_keywords
               (id, title, created_at, updated_at)
             values ($1, $2, $3::timestamptz, $4::timestamptz)
             on conflict (id) do update set
               title = excluded.title, created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [record.targetId, value.title, value.createdAt, value.updatedAt],
    })
  } else if (value.kind === 'convocation') {
    await client.query({
      text: `insert into document_convocations
               (id, title, sort_order, created_at, updated_at)
             values ($1, $2, $3, $4::timestamptz, $5::timestamptz)
             on conflict (id) do update set
               title = excluded.title, sort_order = excluded.sort_order,
               created_at = excluded.created_at, updated_at = excluded.updated_at`,
      values: [
        record.targetId,
        value.title,
        value.sortOrder,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'session') {
    await client.query({
      text: `insert into document_sessions
               (id, convocation_id, title, sort_order, created_at, updated_at)
             values ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz)
             on conflict (id) do update set
               convocation_id = excluded.convocation_id, title = excluded.title,
               sort_order = excluded.sort_order, created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [
        record.targetId,
        value.convocationId,
        value.title,
        value.sortOrder,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'stored-object') {
    await client.query({
      text: `insert into stored_objects
               (id, municipality_id, owner_feature, object_key, original_name,
                media_type, size_bytes, sha256, state, created_at, ready_at,
                retired_at, deleted_at)
             values ($1, $2, 'documents', $3, $4, $5, $6, $7, 'ready',
                     $8::timestamptz, $9::timestamptz, null, null)`,
      values: [
        record.targetId,
        value.municipalityId,
        value.objectKey,
        value.originalName,
        value.mediaType,
        value.sizeBytes,
        value.sha256,
        value.createdAt,
        value.readyAt,
      ],
    })
  } else if (value.kind === 'document') {
    await client.query({
      text: `insert into documents
               (id, number, title, state, type_id, business_status_id,
                category_id, session_id, convocation_id, responsible_unit_id,
                publication_date, accepted_on, expires_on, created_at,
                updated_at, archived_at)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
                     $11::date, $12::date, $13::date, $14::timestamptz,
                     $15::timestamptz, null)
             on conflict (id) do update set
               number = excluded.number, title = excluded.title,
               state = excluded.state, type_id = excluded.type_id,
               business_status_id = excluded.business_status_id,
               category_id = excluded.category_id,
               session_id = excluded.session_id,
               convocation_id = excluded.convocation_id,
               responsible_unit_id = excluded.responsible_unit_id,
               publication_date = excluded.publication_date,
               accepted_on = excluded.accepted_on, expires_on = excluded.expires_on,
               created_at = excluded.created_at, updated_at = excluded.updated_at,
               archived_at = null`,
      values: [
        record.targetId,
        value.number,
        value.title,
        value.state,
        value.typeId,
        value.businessStatusId,
        value.categoryId,
        value.sessionId,
        value.convocationId,
        value.responsibleUnitId,
        value.publicationDate,
        value.acceptedOn,
        value.expiresOn,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'document-tag') {
    await client.query({
      text: `insert into document_tag_links (document_id, tag_id)
             values ($1, $2) on conflict (document_id, tag_id) do nothing`,
      values: [value.documentId, value.tagId],
    })
  } else if (value.kind === 'document-keyword') {
    await client.query({
      text: `insert into document_keyword_links (document_id, keyword_id)
             values ($1, $2) on conflict (document_id, keyword_id) do nothing`,
      values: [value.documentId, value.keywordId],
    })
  } else if (value.kind === 'document-relation') {
    await client.query({
      text: `insert into document_relations
               (source_document_id, target_document_id)
             values ($1, $2)
             on conflict (source_document_id, target_document_id) do nothing`,
      values: [value.sourceDocumentId, value.targetDocumentId],
    })
  } else if (value.kind === 'document-attachment') {
    await client.query({
      text: `insert into document_attachments
               (id, document_id, stored_object_id, role, title, sort_order,
                created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6, $7::timestamptz,
                     $8::timestamptz)
             on conflict (id) do update set
               document_id = excluded.document_id,
               stored_object_id = excluded.stored_object_id,
               role = excluded.role, title = excluded.title,
               sort_order = excluded.sort_order, created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [
        record.targetId,
        value.documentId,
        value.storedObjectId,
        value.role,
        value.title,
        value.sortOrder,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'archive') {
    await client.query({
      text: `insert into document_archives
               (id, slug, title, year, state, sort_order, created_at,
                updated_at, archived_at)
             values ($1, $2, $3, $4, $5, $6, $7::timestamptz,
                     $8::timestamptz, null)
             on conflict (id) do update set
               slug = excluded.slug, title = excluded.title, year = excluded.year,
               state = excluded.state, sort_order = excluded.sort_order,
               created_at = excluded.created_at, updated_at = excluded.updated_at,
               archived_at = null`,
      values: [
        record.targetId,
        value.slug,
        value.title,
        value.year,
        value.state,
        value.sortOrder,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else if (value.kind === 'archive-directory') {
    await client.query({
      text: `insert into document_archive_directories
               (id, archive_id, parent_id, sort_order, created_at, updated_at)
             values ($1, $2, $3, $4, $5::timestamptz, $6::timestamptz)
             on conflict (id) do update set
               archive_id = excluded.archive_id, parent_id = excluded.parent_id,
               sort_order = excluded.sort_order, created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [
        record.targetId,
        value.archiveId,
        value.parentId,
        value.sortOrder,
        value.createdAt,
        value.updatedAt,
      ],
    })
  } else {
    await client.query({
      text: `insert into document_archive_files
               (id, archive_id, directory_id, stored_object_id, sort_order,
                created_at, updated_at)
             values ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz)
             on conflict (id) do update set
               archive_id = excluded.archive_id,
               directory_id = excluded.directory_id,
               stored_object_id = excluded.stored_object_id,
               sort_order = excluded.sort_order, created_at = excluded.created_at,
               updated_at = excluded.updated_at`,
      values: [
        record.targetId,
        value.archiveId,
        value.directoryId,
        value.storedObjectId,
        value.sortOrder,
        value.createdAt,
        value.updatedAt,
      ],
    })
  }
  return existing ? 'updated' : 'inserted'
}
