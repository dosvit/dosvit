import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type {
  PetitionsImportedActor,
  PetitionsMigrationValue,
} from './petitions-model'

const timeSelect = (column: string): string =>
  `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`

const invalid = (message: string): never => {
  throw new MigrationOperationalError('PETITIONS_TARGET_VALUE_INVALID', message)
}

const same = (
  left: PetitionsMigrationValue,
  right: PetitionsMigrationValue,
): boolean =>
  checksumJson(left as unknown as JsonValue) ===
  checksumJson(right as unknown as JsonValue)

const safeInteger = (
  value: string | number | null,
  field: string,
): number | null => {
  if (value === null) return null
  const result = Number(value)
  if (!Number.isSafeInteger(result)) {
    invalid(`Petitions target ${field} is not a safe integer`)
  }
  return result
}

const importedActor = (value: unknown): PetitionsImportedActor => {
  const actor = value as Readonly<Record<string, unknown>>
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    typeof actor.actorId !== 'string' ||
    typeof actor.displayName !== 'string' ||
    (actor.email !== null && typeof actor.email !== 'string') ||
    (actor.phone !== null && typeof actor.phone !== 'string')
  ) {
    invalid('Petitions target actor snapshot is invalid')
  }
  return {
    actorId: actor.actorId as string,
    displayName: actor.displayName as string,
    email: actor.email as string | null,
    phone: actor.phone as string | null,
  }
}

type PetitionValue = Extract<
  PetitionsMigrationValue,
  { readonly kind: 'petition' }
>

const responsible = (input: {
  readonly kind: 'community-structure-unit' | 'enterprise' | null
  readonly reference_id: string | null
  readonly title: string | null
  readonly public_path: string | null
  readonly is_historical: boolean | null
}): PetitionValue['responsible'] => {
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
    invalid('Petitions target responsibility snapshot is incomplete')
  }
  return {
    kind: input.kind as 'community-structure-unit' | 'enterprise',
    referenceId: input.reference_id as string,
    title: input.title as string,
    publicPath: input.public_path,
    isHistorical: input.is_historical as boolean,
  }
}

export type PetitionsTargetIdentity = Pick<
  MigrationRecord<PetitionsMigrationValue>,
  'targetId' | 'identity'
> & {
  readonly expectedValue?: PetitionsMigrationValue | undefined
}

export const readPetitionsTargetValue = async (
  client: Client,
  record: PetitionsTargetIdentity,
): Promise<PetitionsMigrationValue | null> => {
  switch (record.identity.entityType) {
    case 'petition-settings': {
      const row = (
        await client.query<{
          readonly required_signature_count: number
          readonly signature_duration_days: number
          readonly profile_requirements_json: JsonValue
          readonly consent_content_json: JsonValue
          readonly consent_content_html: string
          readonly consent_version: string
          readonly consent_effective_at: string
          readonly revision: number
          readonly created_at: string
          readonly updated_at: string
        }>(`select required_signature_count, signature_duration_days,
                  profile_requirements_json, consent_content_json,
                  consent_content_html, consent_version,
                  ${timeSelect('consent_effective_at')} as consent_effective_at,
                  revision, ${timeSelect('created_at')} as created_at,
                  ${timeSelect('updated_at')} as updated_at
           from petition_settings where singleton = true`)
      ).rows[0]
      if (!row) return null
      const [news, documents] = await Promise.all([
        client.query<{ readonly id: string }>(
          `select news_article_id::text as id from petition_settings_news
           where settings_singleton = true order by position, news_article_id`,
        ),
        client.query<{ readonly id: string }>(
          `select document_id::text as id from petition_settings_documents
           where settings_singleton = true order by position, document_id`,
        ),
      ])
      return {
        kind: 'settings',
        requiredSignatureCount: row.required_signature_count,
        signatureDurationDays: row.signature_duration_days,
        profileRequirements: row.profile_requirements_json,
        consent: {
          content: row.consent_content_json,
          contentHtml: row.consent_content_html,
          version: row.consent_version,
          effectiveAt: row.consent_effective_at,
        },
        relatedNewsIds: news.rows.map(({ id }) => id),
        relatedDocumentIds: documents.rows.map(({ id }) => id),
        revision: row.revision,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }
    }
    case 'petition-state': {
      const row = (
        await client.query<{ readonly number_sequence: number }>(
          'select number_sequence from petition_state where singleton = true',
        )
      ).rows[0]
      return row ? { kind: 'state', numberSequence: row.number_sequence } : null
    }
    case 'petition-help': {
      const row = (
        await client.query<{
          readonly content_json: JsonValue
          readonly content_html: string
          readonly version: string
          readonly effective_at: string
          readonly revision: number
          readonly created_at: string
          readonly updated_at: string
        }>(`select content_json, content_html, version,
                  ${timeSelect('effective_at')} as effective_at, revision,
                  ${timeSelect('created_at')} as created_at,
                  ${timeSelect('updated_at')} as updated_at
           from petition_help where singleton = true`)
      ).rows[0]
      return row
        ? {
            kind: 'help',
            content: row.content_json,
            contentHtml: row.content_html,
            version: row.version,
            effectiveAt: row.effective_at,
            revision: row.revision,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
          }
        : null
    }
    case 'petition-category': {
      const row = (
        await client.query<{
          readonly code: string
          readonly label: string
          readonly color: string
          readonly is_active: boolean
          readonly position: number
          readonly revision: number
          readonly created_at: string
          readonly updated_at: string
        }>({
          text: `select code, label, color, is_active, position, revision,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at
                 from petition_categories where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'category',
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
    case 'petition-reception-point': {
      const row = (
        await client.query<{
          readonly name: string
          readonly address_json: JsonValue
          readonly is_active: boolean
          readonly position: number
          readonly revision: number
          readonly created_at: string
          readonly updated_at: string
        }>({
          text: `select name, address_json, is_active, position, revision,
                        ${timeSelect('created_at')} as created_at,
                        ${timeSelect('updated_at')} as updated_at
                 from petition_reception_points where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'reception-point',
            name: row.name,
            address: row.address_json,
            isActive: row.is_active,
            position: row.position,
            revision: row.revision,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
          }
        : null
    }
    case 'petition-reception-schedule': {
      const row = (
        await client.query<{
          readonly reception_point_id: string
          readonly display_days: string
          readonly display_time: string
          readonly normalized_day: string | null
          readonly starts_at: string | null
          readonly ends_at: string | null
          readonly position: number
        }>({
          text: `select reception_point_id::text, display_days, display_time,
                        normalized_day, starts_at, ends_at, position
                 from petition_reception_schedules where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'reception-schedule',
            receptionPointId: row.reception_point_id,
            displayDays: row.display_days,
            displayTime: row.display_time,
            normalizedDay: row.normalized_day,
            startsAt: row.starts_at,
            endsAt: row.ends_at,
            position: row.position,
          }
        : null
    }
    case 'petition-reception-contact': {
      const row = (
        await client.query<{
          readonly reception_point_id: string
          readonly kind: 'phone' | 'email'
          readonly value: string
          readonly position: number
        }>({
          text: `select reception_point_id::text, kind, value, position
                 from petition_reception_contacts where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'reception-contact',
            receptionPointId: row.reception_point_id,
            contactKind: row.kind,
            value: row.value,
            position: row.position,
          }
        : null
    }
    case 'petition-stored-object': {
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
        row.owner_feature !== 'petitions' ||
        row.state !== 'ready' ||
        !row.ready_at
      ) {
        invalid('Petitions target object is not feature-owned and ready')
      }
      return {
        kind: 'stored-object',
        municipalityId: row.municipality_id,
        ownerFeature: 'petitions',
        objectKey: row.object_key,
        originalName: row.original_name,
        mediaType: row.media_type,
        sizeBytes: safeInteger(
          row.size_bytes,
          'storedObject.sizeBytes',
        ) as number,
        sha256: row.sha256,
        state: 'ready',
        createdAt: row.created_at,
        readyAt: row.ready_at as string,
      }
    }
    case 'petition': {
      const row = (
        await client.query<{
          readonly number: number
          readonly source: 'citizen' | 'admin'
          readonly lifecycle: PetitionValue['lifecycle']
          readonly category_id: string
          readonly title: string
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
          readonly responsible_kind:
            | 'community-structure-unit'
            | 'enterprise'
            | null
          readonly responsible_reference_id: string | null
          readonly responsible_title: string | null
          readonly responsible_public_path: string | null
          readonly responsible_is_historical: boolean | null
          readonly required_signature_count: number
          readonly signature_duration_days: number
          readonly published_at: string | null
          readonly signature_deadline_at: string | null
          readonly answered_at: string | null
          readonly legacy_number: number | null
          readonly legacy_number_backup: number | null
          readonly provenance_petition_id: string | null
          readonly revision: number
          readonly created_at: string
          readonly updated_at: string
        }>({
          text: `select p.number, p.source, p.lifecycle, p.category_id::text,
                        p.title, p.author_actor_id::text,
                        p.author_display_name, p.author_email, p.author_phone,
                        p.submitted_by_actor_id::text,
                        p.submitted_by_display_name, p.submitted_by_email,
                        p.submitted_by_phone, p.body_json, p.body_html,
                        p.body_text, p.response_json, p.response_html,
                        p.response_text, p.responsible_kind,
                        p.responsible_reference_id::text,
                        p.responsible_title, p.responsible_public_path,
                        p.responsible_is_historical,
                        p.required_signature_count, p.signature_duration_days,
                        ${timeSelect('p.published_at')} as published_at,
                        ${timeSelect('p.signature_deadline_at')} as signature_deadline_at,
                        ${timeSelect('p.answered_at')} as answered_at,
                        lp.legacy_number, lp.legacy_number_backup,
                        lp.petition_id::text as provenance_petition_id,
                        p.revision, ${timeSelect('p.created_at')} as created_at,
                        ${timeSelect('p.updated_at')} as updated_at
                 from petitions p left join petition_legacy_provenance lp
                   on lp.petition_id = p.id where p.id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      if (!row) return null
      if (!row.provenance_petition_id) {
        invalid('Petitions target row is missing immutable legacy provenance')
      }
      return {
        kind: 'petition',
        number: row.number,
        source: row.source,
        lifecycle: row.lifecycle,
        categoryId: row.category_id,
        title: row.title,
        author: {
          actorId: row.author_actor_id,
          displayName: row.author_display_name,
          email: row.author_email,
          phone: row.author_phone,
        },
        submittedBy: {
          actorId: row.submitted_by_actor_id,
          displayName: row.submitted_by_display_name,
          email: row.submitted_by_email,
          phone: row.submitted_by_phone,
        },
        body: row.body_json,
        bodyHtml: row.body_html,
        bodyText: row.body_text,
        response: row.response_json,
        responseHtml: row.response_html,
        responseText: row.response_text,
        responsible: responsible({
          kind: row.responsible_kind,
          reference_id: row.responsible_reference_id,
          title: row.responsible_title,
          public_path: row.responsible_public_path,
          is_historical: row.responsible_is_historical,
        }),
        requiredSignatureCount: row.required_signature_count,
        signatureDurationDays: row.signature_duration_days,
        publishedAt: row.published_at,
        signatureDeadlineAt: row.signature_deadline_at,
        answeredAt: row.answered_at,
        legacyNumber: safeInteger(row.legacy_number, 'petition.legacyNumber'),
        legacyNumberBackup: safeInteger(
          row.legacy_number_backup,
          'petition.legacyNumberBackup',
        ),
        revision: row.revision,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }
    }
    case 'petition-file': {
      const row = (
        await client.query<{
          readonly petition_id: string
          readonly object_id: string
          readonly role: Extract<
            PetitionsMigrationValue,
            { kind: 'file' }
          >['role']
          readonly title: string | null
          readonly position: number
          readonly original_name: string
          readonly media_type: string
          readonly byte_size: number
        }>({
          text: `select petition_id::text, object_id::text, role, title,
                        position, original_name, media_type, byte_size
                 from petition_files where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      return row
        ? {
            kind: 'file',
            petitionId: row.petition_id,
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
    case 'petition-vote': {
      if (record.expectedValue?.kind !== 'vote') {
        invalid('Petitions vote mapping lacks its reviewed composite identity')
      }
      const expected = record.expectedValue as Extract<
        PetitionsMigrationValue,
        { readonly kind: 'vote' }
      >
      const row = (
        await client.query<{
          readonly petition_id: string
          readonly actor_snapshot: unknown
          readonly signed_at: string
          readonly consent_version: string | null
          readonly imported: boolean
        }>({
          text: `select petition_id::text, actor_snapshot,
                        ${timeSelect('signed_at')} as signed_at,
                        consent_version, imported from petition_votes
                 where petition_id = $1 and actor_id = $2`,
          values: [expected.petitionId, expected.actor.actorId],
        })
      ).rows[0]
      if (!row) return null
      if (!row.imported || row.consent_version !== null) {
        invalid('Petitions imported vote flags are inconsistent')
      }
      return {
        kind: 'vote',
        petitionId: row.petition_id,
        actor: importedActor(row.actor_snapshot),
        signedAt: row.signed_at,
        consentVersion: null,
        imported: true,
      }
    }
    case 'petition-lifecycle-event': {
      const row = (
        await client.query<{
          readonly petition_id: string
          readonly position: number
          readonly from_lifecycle: PetitionValue['lifecycle'] | null
          readonly to_lifecycle: PetitionValue['lifecycle']
          readonly actor_snapshot: unknown
          readonly reason: string | null
          readonly imported: boolean
          readonly created_at: string
        }>({
          text: `select petition_id::text, position, from_lifecycle,
                        to_lifecycle, actor_snapshot, reason, imported,
                        ${timeSelect('created_at')} as created_at
                 from petition_lifecycle_events where id = $1`,
          values: [record.targetId],
        })
      ).rows[0]
      if (!row) return null
      if (!row.imported) {
        invalid('Petitions imported lifecycle event flag is inconsistent')
      }
      return {
        kind: 'lifecycle-event',
        petitionId: row.petition_id,
        position: row.position,
        fromLifecycle: row.from_lifecycle,
        toLifecycle: row.to_lifecycle,
        actor: importedActor(row.actor_snapshot),
        reason: row.reason,
        imported: true,
        createdAt: row.created_at,
      }
    }
    default:
      throw new MigrationOperationalError(
        'PETITIONS_TARGET_MAPPING_INVALID',
        'Petitions target contains an unsupported migration entity mapping',
      )
  }
}

const responsibilityColumns = (value: PetitionValue) => ({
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

const assertImmutableProvenance = async (
  client: Client,
  targetId: string,
  value: PetitionValue,
): Promise<void> => {
  const existing = (
    await client.query<{
      readonly legacy_number: number | null
      readonly legacy_number_backup: number | null
    }>({
      text: `select legacy_number, legacy_number_backup
             from petition_legacy_provenance where petition_id = $1`,
      values: [targetId],
    })
  ).rows[0]
  if (
    existing &&
    (existing.legacy_number !== value.legacyNumber ||
      existing.legacy_number_backup !== value.legacyNumberBackup)
  ) {
    throw new MigrationOperationalError(
      'PETITIONS_LEGACY_PROVENANCE_CONFLICT',
      'Immutable Petitions legacy number provenance disagrees with the reviewed plan',
    )
  }
}

export const writePetitionsTargetRecord = async (
  client: Client,
  record: MigrationRecord<PetitionsMigrationValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const current = await readPetitionsTargetValue(client, {
    ...record,
    expectedValue: record.value,
  })
  if (current && same(current, record.value)) return 'unchanged'
  const outcome = current ? 'updated' : 'inserted'
  const value = record.value

  switch (value.kind) {
    case 'settings':
      await client.query({
        text: `insert into petition_settings
                 (singleton, required_signature_count, signature_duration_days,
                  profile_requirements_json, consent_content_json,
                  consent_content_html, consent_version, consent_effective_at,
                  revision, created_at, updated_at)
               values (true,$1,$2,$3::jsonb,$4::jsonb,$5,$6,$7::timestamptz,
                       $8,$9::timestamptz,$10::timestamptz)
               on conflict (singleton) do update set
                 required_signature_count = excluded.required_signature_count,
                 signature_duration_days = excluded.signature_duration_days,
                 profile_requirements_json = excluded.profile_requirements_json,
                 consent_content_json = excluded.consent_content_json,
                 consent_content_html = excluded.consent_content_html,
                 consent_version = excluded.consent_version,
                 consent_effective_at = excluded.consent_effective_at,
                 revision = excluded.revision, created_at = excluded.created_at,
                 updated_at = excluded.updated_at`,
        values: [
          value.requiredSignatureCount,
          value.signatureDurationDays,
          JSON.stringify(value.profileRequirements),
          JSON.stringify(value.consent.content),
          value.consent.contentHtml,
          value.consent.version,
          value.consent.effectiveAt,
          value.revision,
          value.createdAt,
          value.updatedAt,
        ],
      })
      await client.query(
        'delete from petition_settings_news where settings_singleton = true',
      )
      await client.query(
        'delete from petition_settings_documents where settings_singleton = true',
      )
      for (const [position, id] of value.relatedNewsIds.entries()) {
        await client.query({
          text: `insert into petition_settings_news
                   (settings_singleton, news_article_id, position)
                 values (true,$1,$2)`,
          values: [id, position],
        })
      }
      for (const [position, id] of value.relatedDocumentIds.entries()) {
        await client.query({
          text: `insert into petition_settings_documents
                   (settings_singleton, document_id, position)
                 values (true,$1,$2)`,
          values: [id, position],
        })
      }
      break
    case 'state':
      await client.query({
        text: `insert into petition_state (singleton, number_sequence)
               values (true,$1) on conflict (singleton) do update set
               number_sequence = excluded.number_sequence`,
        values: [value.numberSequence],
      })
      break
    case 'help':
      await client.query({
        text: `insert into petition_help
                 (singleton, content_json, content_html, version, effective_at,
                  revision, created_at, updated_at)
               values (true,$1::jsonb,$2,$3,$4::timestamptz,$5,
                       $6::timestamptz,$7::timestamptz)
               on conflict (singleton) do update set
                 content_json = excluded.content_json,
                 content_html = excluded.content_html,
                 version = excluded.version,
                 effective_at = excluded.effective_at,
                 revision = excluded.revision, created_at = excluded.created_at,
                 updated_at = excluded.updated_at`,
        values: [
          JSON.stringify(value.content),
          value.contentHtml,
          value.version,
          value.effectiveAt,
          value.revision,
          value.createdAt,
          value.updatedAt,
        ],
      })
      break
    case 'category':
      await client.query({
        text: `insert into petition_categories
                 (id, code, label, color, is_active, position, revision,
                  created_at, updated_at)
               values ($1,$2,$3,$4,$5,$6,$7,$8::timestamptz,$9::timestamptz)
               on conflict (id) do update set code = excluded.code,
                 label = excluded.label, color = excluded.color,
                 is_active = excluded.is_active, position = excluded.position,
                 revision = excluded.revision, created_at = excluded.created_at,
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
    case 'reception-point':
      await client.query({
        text: `insert into petition_reception_points
                 (id, name, address_json, is_active, position, revision,
                  created_at, updated_at)
               values ($1,$2,$3::jsonb,$4,$5,$6,$7::timestamptz,$8::timestamptz)
               on conflict (id) do update set name = excluded.name,
                 address_json = excluded.address_json,
                 is_active = excluded.is_active, position = excluded.position,
                 revision = excluded.revision, created_at = excluded.created_at,
                 updated_at = excluded.updated_at`,
        values: [
          record.targetId,
          value.name,
          JSON.stringify(value.address),
          value.isActive,
          value.position,
          value.revision,
          value.createdAt,
          value.updatedAt,
        ],
      })
      break
    case 'reception-schedule':
      await client.query({
        text: `insert into petition_reception_schedules
                 (id, reception_point_id, display_days, display_time,
                  normalized_day, starts_at, ends_at, position)
               values ($1,$2,$3,$4,$5,$6,$7,$8)
               on conflict (id) do update set
                 reception_point_id = excluded.reception_point_id,
                 display_days = excluded.display_days,
                 display_time = excluded.display_time,
                 normalized_day = excluded.normalized_day,
                 starts_at = excluded.starts_at, ends_at = excluded.ends_at,
                 position = excluded.position`,
        values: [
          record.targetId,
          value.receptionPointId,
          value.displayDays,
          value.displayTime,
          value.normalizedDay,
          value.startsAt,
          value.endsAt,
          value.position,
        ],
      })
      break
    case 'reception-contact':
      await client.query({
        text: `insert into petition_reception_contacts
                 (id, reception_point_id, kind, value, position)
               values ($1,$2,$3,$4,$5) on conflict (id) do update set
                 reception_point_id = excluded.reception_point_id,
                 kind = excluded.kind, value = excluded.value,
                 position = excluded.position`,
        values: [
          record.targetId,
          value.receptionPointId,
          value.contactKind,
          value.value,
          value.position,
        ],
      })
      break
    case 'stored-object':
      await client.query({
        text: `insert into stored_objects
                 (id, municipality_id, owner_feature, object_key,
                  original_name, media_type, size_bytes, sha256, state,
                  created_at, ready_at)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::timestamptz,
                       $11::timestamptz)
               on conflict (id) do update set
                 municipality_id = excluded.municipality_id,
                 owner_feature = excluded.owner_feature,
                 object_key = excluded.object_key,
                 original_name = excluded.original_name,
                 media_type = excluded.media_type,
                 size_bytes = excluded.size_bytes, sha256 = excluded.sha256,
                 state = excluded.state, created_at = excluded.created_at,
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
    case 'petition': {
      await assertImmutableProvenance(client, record.targetId, value)
      const owner = responsibilityColumns(value)
      await client.query({
        text: `insert into petitions
                 (id, number, source, lifecycle, category_id, title,
                  author_actor_id, author_display_name, author_email,
                  author_phone, submitted_by_actor_id,
                  submitted_by_display_name, submitted_by_email,
                  submitted_by_phone, body_json, body_html, body_text,
                  response_json, response_html, response_text,
                  responsible_kind, responsible_reference_id,
                  responsible_community_unit_id, responsible_enterprise_id,
                  responsible_title, responsible_public_path,
                  responsible_is_historical, required_signature_count,
                  signature_duration_days, published_at,
                  signature_deadline_at, answered_at, revision, created_at,
                  updated_at)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,
                       $15::jsonb,$16,$17,$18::jsonb,$19,$20,$21,$22,$23,$24,
                       $25,$26,$27,$28,$29,$30::timestamptz,$31::timestamptz,
                       $32::timestamptz,$33,$34::timestamptz,$35::timestamptz)
               on conflict (id) do update set number = excluded.number,
                 source = excluded.source, lifecycle = excluded.lifecycle,
                 category_id = excluded.category_id, title = excluded.title,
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
                 responsible_kind = excluded.responsible_kind,
                 responsible_reference_id = excluded.responsible_reference_id,
                 responsible_community_unit_id = excluded.responsible_community_unit_id,
                 responsible_enterprise_id = excluded.responsible_enterprise_id,
                 responsible_title = excluded.responsible_title,
                 responsible_public_path = excluded.responsible_public_path,
                 responsible_is_historical = excluded.responsible_is_historical,
                 required_signature_count = excluded.required_signature_count,
                 signature_duration_days = excluded.signature_duration_days,
                 published_at = excluded.published_at,
                 signature_deadline_at = excluded.signature_deadline_at,
                 answered_at = excluded.answered_at, revision = excluded.revision,
                 created_at = excluded.created_at, updated_at = excluded.updated_at`,
        values: [
          record.targetId,
          value.number,
          value.source,
          value.lifecycle,
          value.categoryId,
          value.title,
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
          owner.kind,
          owner.referenceId,
          owner.communityUnitId,
          owner.enterpriseId,
          owner.title,
          owner.publicPath,
          owner.isHistorical,
          value.requiredSignatureCount,
          value.signatureDurationDays,
          value.publishedAt,
          value.signatureDeadlineAt,
          value.answeredAt,
          value.revision,
          value.createdAt,
          value.updatedAt,
        ],
      })
      await client.query({
        text: `insert into petition_legacy_provenance
                 (petition_id, legacy_number, legacy_number_backup)
               values ($1,$2,$3) on conflict (petition_id) do nothing`,
        values: [record.targetId, value.legacyNumber, value.legacyNumberBackup],
      })
      break
    }
    case 'file':
      await client.query({
        text: `insert into petition_files
                 (id, petition_id, object_id, role, title, position,
                  original_name, media_type, byte_size)
               values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
               on conflict (id) do update set petition_id = excluded.petition_id,
                 object_id = excluded.object_id, role = excluded.role,
                 title = excluded.title, position = excluded.position,
                 original_name = excluded.original_name,
                 media_type = excluded.media_type,
                 byte_size = excluded.byte_size`,
        values: [
          record.targetId,
          value.petitionId,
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
    case 'vote':
      await client.query({
        text: `insert into petition_votes
                 (petition_id, actor_id, actor_snapshot, signed_at,
                  consent_version, imported)
               values ($1,$2,$3::jsonb,$4::timestamptz,$5,$6)
               on conflict (petition_id, actor_id) do update set
                 actor_snapshot = excluded.actor_snapshot,
                 signed_at = excluded.signed_at,
                 consent_version = excluded.consent_version,
                 imported = excluded.imported`,
        values: [
          value.petitionId,
          value.actor.actorId,
          JSON.stringify(value.actor),
          value.signedAt,
          value.consentVersion,
          value.imported,
        ],
      })
      break
    case 'lifecycle-event':
      await client.query({
        text: `insert into petition_lifecycle_events
                 (id, petition_id, position, from_lifecycle, to_lifecycle,
                  actor_snapshot, reason, imported, created_at)
               values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9::timestamptz)
               on conflict (id) do update set petition_id = excluded.petition_id,
                 position = excluded.position,
                 from_lifecycle = excluded.from_lifecycle,
                 to_lifecycle = excluded.to_lifecycle,
                 actor_snapshot = excluded.actor_snapshot,
                 reason = excluded.reason, imported = excluded.imported,
                 created_at = excluded.created_at`,
        values: [
          record.targetId,
          value.petitionId,
          value.position,
          value.fromLifecycle,
          value.toLifecycle,
          JSON.stringify(value.actor),
          value.reason,
          value.imported,
          value.createdAt,
        ],
      })
      break
  }
  return outcome
}
