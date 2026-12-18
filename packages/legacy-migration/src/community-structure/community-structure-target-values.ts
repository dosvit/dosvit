import type { Client } from 'pg'

import { checksumJson } from '../canonical-json'
import { MigrationOperationalError } from '../migration-error'
import type { JsonValue, MigrationRecord } from '../migration-model'
import type { CommunityStructureMigrationValue } from './community-structure-model'

type UnitValue = Extract<
  CommunityStructureMigrationValue,
  { readonly kind: 'community-structure-unit' }
>
type HierarchyValue = Extract<
  CommunityStructureMigrationValue,
  { readonly kind: 'community-structure-hierarchy' }
>
type TermValue = Extract<
  CommunityStructureMigrationValue,
  { readonly kind: 'community-structure-elected-term' }
>
type StoredObjectValue = Extract<
  CommunityStructureMigrationValue,
  { readonly kind: 'community-structure-stored-object' }
>
type UnitFileValue = Extract<
  CommunityStructureMigrationValue,
  {
    readonly kind:
      | 'community-structure-unit-file'
      | 'community-structure-unit-report'
  }
>
type UnitDocumentValue = Extract<
  CommunityStructureMigrationValue,
  { readonly kind: 'community-structure-unit-document' }
>

export type CommunityStructureTargetUnitValue = UnitValue & {
  readonly parentId: string | null
  readonly managerId: string | null
}

type UnitRow = {
  readonly id: string
  readonly slug: string
  readonly kind: 'person' | 'department'
  readonly status: 'active' | 'inactive'
  readonly display_in_structure: boolean
  readonly sort_order: number
  readonly parent_id: string | null
  readonly manager_id: string | null
  readonly photo_object_id: string | null
  readonly title: string | null
  readonly description: string | null
  readonly staff_label: string | null
  readonly edrpou: string | null
  readonly family_name: string | null
  readonly given_name: string | null
  readonly patronymic: string | null
  readonly position: string | null
  readonly office_status: 'current' | 'former' | null
  readonly departed_on: string | null
  readonly display_after_departure: boolean
  readonly education: string | null
  readonly birth_date: string | null
  readonly show_birth_date: boolean
  readonly activities: UnitValue extends { activities: infer Value }
    ? Value
    : never
  readonly authorities: readonly string[]
  readonly phones: readonly string[]
  readonly emails: readonly string[]
  readonly websites: readonly string[]
  readonly address: string | null
  readonly address_data: UnitValue['addressData']
  readonly schedule: UnitValue['schedule']
  readonly created_at: Date | string
  readonly updated_at: Date | string
}

type TermRow = {
  readonly id: string
  readonly person_id: string
  readonly role: TermValue['role']
  readonly title: string
  readonly office_status: TermValue['officeStatus']
  readonly starts_on: string | null
  readonly ends_on: string | null
  readonly display_after_end: boolean
  readonly convocation: string | null
  readonly district_number: number | null
  readonly district_addresses: readonly string[]
  readonly party_name: string | null
  readonly commission_name: string | null
  readonly created_at: Date | string
  readonly updated_at: Date | string
}

const timestamp = (value: Date | string): string => {
  if (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u.test(value)
  )
    return value
  const parsed = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(parsed.valueOf())) {
    throw new MigrationOperationalError(
      'COMMUNITY_STRUCTURE_TARGET_TIMESTAMP_INVALID',
      'Community Structure target contains an invalid timestamp',
    )
  }
  return parsed.toISOString()
}

const unitFromRow = (row: UnitRow): CommunityStructureTargetUnitValue => {
  const common = {
    kind: 'community-structure-unit' as const,
    legacyUnitId: '',
    slug: row.slug,
    status: row.status,
    displayInStructure: row.display_in_structure,
    sortOrder: row.sort_order,
    phones: [...row.phones],
    emails: [...row.emails],
    websites: [...row.websites],
    address: row.address,
    addressData: row.address_data,
    schedule: [...row.schedule],
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
    parentId: row.parent_id,
    managerId: row.manager_id,
    photoObjectId: row.photo_object_id,
  }
  if (row.kind === 'department') {
    if (row.title === null) {
      throw new MigrationOperationalError(
        'COMMUNITY_STRUCTURE_TARGET_SHAPE_INVALID',
        'Target department has no title',
      )
    }
    return {
      ...common,
      unitKind: 'department',
      title: row.title,
      description: row.description,
      staffLabel: row.staff_label,
      edrpou: row.edrpou,
    }
  }
  if (
    row.family_name === null ||
    row.given_name === null ||
    row.position === null ||
    row.office_status === null
  ) {
    throw new MigrationOperationalError(
      'COMMUNITY_STRUCTURE_TARGET_SHAPE_INVALID',
      'Target person is missing required person fields',
    )
  }
  return {
    ...common,
    unitKind: 'person',
    familyName: row.family_name,
    givenName: row.given_name,
    patronymic: row.patronymic,
    position: row.position,
    officeStatus: row.office_status,
    departedOn: row.departed_on,
    displayAfterDeparture: row.display_after_departure,
    education: row.education,
    birthDate: row.birth_date,
    showBirthDate: row.show_birth_date,
    activities: (row.activities ?? []) as Extract<
      UnitValue,
      { unitKind: 'person' }
    >['activities'],
    authorities: [...row.authorities],
  }
}

const unitSelect = `select id::text, slug, kind, status, display_in_structure,
  sort_order, parent_id::text, manager_id::text, photo_object_id::text,
  title, description,
  staff_label, edrpou, family_name, given_name, patronymic, position,
  office_status, departed_on::text, display_after_departure, education,
  birth_date::text, show_birth_date, activities, authorities, phones,
  emails, websites, address, address_data, schedule,
  to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at,
  to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as updated_at
  from community_structure_units`

export const readCommunityStructureTargetUnit = async (
  client: Client,
  targetId: string,
): Promise<CommunityStructureTargetUnitValue | null> => {
  const row = (
    await client.query<UnitRow>({
      text: `${unitSelect} where id = $1`,
      values: [targetId],
    })
  ).rows[0]
  return row ? unitFromRow(row) : null
}

export const readAllCommunityStructureTargetUnits = async (
  client: Client,
): Promise<
  readonly {
    readonly targetId: string
    readonly value: CommunityStructureTargetUnitValue
  }[]
> =>
  (await client.query<UnitRow>(`${unitSelect} order by id`)).rows.map(
    (row) => ({ targetId: row.id, value: unitFromRow(row) }),
  )

const termFromRow = (row: TermRow): TermValue => ({
  kind: 'community-structure-elected-term',
  legacyPersonId: '',
  personId: row.person_id,
  role: row.role,
  title: row.title,
  officeStatus: row.office_status,
  startsOn: row.starts_on,
  endsOn: row.ends_on,
  displayAfterEnd: row.display_after_end,
  convocation: row.convocation,
  districtNumber: row.district_number,
  districtAddresses: [...row.district_addresses],
  partyName: row.party_name,
  commissionName: row.commission_name,
  createdAt: timestamp(row.created_at),
  updatedAt: timestamp(row.updated_at),
})

const termSelect = `select term.id::text, term.person_id::text, term.role, term.title,
  term.office_status, term.starts_on::text, term.ends_on::text,
  term.display_after_end, term.convocation, term.district_number,
  term.district_addresses,
  party.title as party_name, commission.title as commission_name,
  to_char(term.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at,
  to_char(term.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as updated_at
  from community_structure_elected_terms term
  left join community_structure_parties party on party.id = term.party_id
  left join community_structure_commissions commission on commission.id = term.commission_id`

export const readCommunityStructureTargetTerm = async (
  client: Client,
  targetId: string,
): Promise<TermValue | null> => {
  const row = (
    await client.query<TermRow>({
      text: `${termSelect} where term.id = $1`,
      values: [targetId],
    })
  ).rows[0]
  return row ? termFromRow(row) : null
}

export const readAllCommunityStructureTargetTerms = async (
  client: Client,
): Promise<
  readonly { readonly targetId: string; readonly value: TermValue }[]
> =>
  (await client.query<TermRow>(`${termSelect} order by term.id`)).rows.map(
    (row) => ({ targetId: row.id, value: termFromRow(row) }),
  )

const unitValues = (value: UnitValue): readonly unknown[] => {
  const person = value.unitKind === 'person' ? value : null
  const department = value.unitKind === 'department' ? value : null
  return [
    value.slug,
    value.unitKind,
    value.status,
    value.displayInStructure,
    value.sortOrder,
    value.photoObjectId,
    department?.title ?? null,
    department?.description ?? null,
    department?.staffLabel ?? null,
    department?.edrpou ?? null,
    person?.familyName ?? null,
    person?.givenName ?? null,
    person?.patronymic ?? null,
    person?.position ?? null,
    person?.officeStatus ?? null,
    person?.departedOn ?? null,
    person?.displayAfterDeparture ?? false,
    person?.education ?? null,
    person?.birthDate ?? null,
    person?.showBirthDate ?? false,
    JSON.stringify(person?.activities ?? []),
    JSON.stringify(person?.authorities ?? []),
    JSON.stringify(value.phones),
    JSON.stringify(value.emails),
    JSON.stringify(value.websites),
    value.address,
    value.addressData === null ? null : JSON.stringify(value.addressData),
    JSON.stringify(value.schedule),
    value.createdAt,
    value.updatedAt,
  ]
}

const writeUnit = async (
  client: Client,
  record: MigrationRecord<UnitValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const current = await readCommunityStructureTargetUnit(
    client,
    record.targetId,
  )
  const expected: CommunityStructureTargetUnitValue = {
    ...record.value,
    parentId: null,
    managerId: null,
  }
  if (current) {
    const comparable = { ...current, legacyUnitId: record.value.legacyUnitId }
    if (
      checksumJson(comparable as unknown as JsonValue) ===
      checksumJson(expected as unknown as JsonValue)
    )
      return 'unchanged'
  }
  await client.query({
    text: `insert into community_structure_units
      (id, slug, kind, status, display_in_structure, sort_order,
       parent_id, manager_id, photo_object_id, title, description, staff_label, edrpou,
       family_name, given_name, patronymic, position, office_status,
       departed_on, display_after_departure, education, birth_date,
       show_birth_date, activities, authorities, phones, emails, websites,
       address, address_data, schedule, created_at, updated_at)
      values ($1, $2, $3, $4, $5, $6, null, null, $7, $8, $9, $10, $11,
       $12, $13, $14, $15, $16, $17::date, $18, $19, $20::date, $21,
       $22::jsonb, $23::jsonb, $24::jsonb, $25::jsonb, $26::jsonb,
       $27, $28::jsonb, $29::jsonb, $30::timestamptz, $31::timestamptz)
      on conflict (id) do update set
       slug=excluded.slug, kind=excluded.kind, status=excluded.status,
       display_in_structure=excluded.display_in_structure,
       sort_order=excluded.sort_order, parent_id=null, manager_id=null,
       photo_object_id=excluded.photo_object_id,
       title=excluded.title, description=excluded.description,
       staff_label=excluded.staff_label, edrpou=excluded.edrpou,
       family_name=excluded.family_name, given_name=excluded.given_name,
       patronymic=excluded.patronymic, position=excluded.position,
       office_status=excluded.office_status, departed_on=excluded.departed_on,
       display_after_departure=excluded.display_after_departure,
       education=excluded.education, birth_date=excluded.birth_date,
       show_birth_date=excluded.show_birth_date,
       activities=excluded.activities, authorities=excluded.authorities,
       phones=excluded.phones, emails=excluded.emails,
       websites=excluded.websites, address=excluded.address,
       address_data=excluded.address_data, schedule=excluded.schedule,
       created_at=excluded.created_at, updated_at=excluded.updated_at`,
    values: [record.targetId, ...unitValues(record.value)],
  })
  return current ? 'updated' : 'inserted'
}

const writeHierarchy = async (
  client: Client,
  value: HierarchyValue,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const current = await readCommunityStructureTargetUnit(client, value.unitId)
  if (!current) {
    throw new MigrationOperationalError(
      'COMMUNITY_STRUCTURE_HIERARCHY_UNIT_MISSING',
      'Community Structure hierarchy phase references a missing target unit',
    )
  }
  if (
    current.parentId === value.parentId &&
    current.managerId === value.managerId
  )
    return 'unchanged'
  const result = await client.query({
    text: `update community_structure_units
           set parent_id = $2, manager_id = $3
           where id = $1`,
    values: [value.unitId, value.parentId, value.managerId],
  })
  if (result.rowCount !== 1) {
    throw new MigrationOperationalError(
      'COMMUNITY_STRUCTURE_HIERARCHY_WRITE_FAILED',
      'Community Structure hierarchy update did not affect exactly one unit',
    )
  }
  return 'updated'
}

const writeTerm = async (
  client: Client,
  record: MigrationRecord<TermValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const current = await readCommunityStructureTargetTerm(
    client,
    record.targetId,
  )
  if (current) {
    const comparable = {
      ...current,
      legacyPersonId: record.value.legacyPersonId,
    }
    if (
      checksumJson(comparable as unknown as JsonValue) ===
      checksumJson(record.value as unknown as JsonValue)
    )
      return 'unchanged'
  }
  const value = record.value
  const ensureDictionaryId = async (
    table: 'community_structure_parties' | 'community_structure_commissions',
    title: string | null,
  ): Promise<string | null> => {
    if (title === null) return null
    await client.query({
      text: `insert into ${table} (id, title, created_at, updated_at)
             values (gen_random_uuid(), btrim($1), $2::timestamptz, $2::timestamptz)
             on conflict do nothing`,
      values: [title, value.createdAt],
    })
    const row = (
      await client.query<{ readonly id: string }>({
        text: `select id::text from ${table}
               where lower(title) = lower(btrim($1))`,
        values: [title],
      })
    ).rows[0]
    if (!row) {
      throw new MigrationOperationalError(
        'COMMUNITY_STRUCTURE_DICTIONARY_WRITE_FAILED',
        'Community Structure dictionary value could not be resolved',
      )
    }
    return row.id
  }
  const [partyId, commissionId] = await Promise.all([
    ensureDictionaryId('community_structure_parties', value.partyName),
    ensureDictionaryId('community_structure_commissions', value.commissionName),
  ])
  await client.query({
    text: `insert into community_structure_elected_terms
      (id, person_id, role, title, office_status, starts_on, ends_on,
       display_after_end, convocation, district_number, district_addresses,
       party_id, commission_id, created_at, updated_at)
      values ($1, $2, $3, $4, $5, $6::date, $7::date, $8, $9, $10,
       $11::jsonb, $12, $13, $14::timestamptz, $15::timestamptz)
      on conflict (id) do update set
       person_id=excluded.person_id, role=excluded.role, title=excluded.title,
       office_status=excluded.office_status, starts_on=excluded.starts_on,
       ends_on=excluded.ends_on, display_after_end=excluded.display_after_end,
       convocation=excluded.convocation, district_number=excluded.district_number,
       district_addresses=excluded.district_addresses,
       party_id=excluded.party_id, commission_id=excluded.commission_id,
       created_at=excluded.created_at, updated_at=excluded.updated_at`,
    values: [
      record.targetId,
      value.personId,
      value.role,
      value.title,
      value.officeStatus,
      value.startsOn,
      value.endsOn,
      value.displayAfterEnd,
      value.convocation,
      value.districtNumber,
      JSON.stringify(value.districtAddresses),
      partyId,
      commissionId,
      value.createdAt,
      value.updatedAt,
    ],
  })
  return current ? 'updated' : 'inserted'
}

const readStoredObject = async (
  client: Client,
  record: MigrationRecord<StoredObjectValue>,
): Promise<StoredObjectValue | null> => {
  const row = (
    await client.query<{
      readonly owner_feature: string
      readonly object_key: string
      readonly original_name: string
      readonly media_type: string
      readonly size_bytes: string | number
      readonly sha256: string
      readonly state: string
      readonly created_at: Date | string
      readonly ready_at: Date | string | null
    }>({
      text: `select owner_feature, object_key, original_name, media_type,
                    size_bytes, sha256, state,
                    to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at,
                    to_char(ready_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as ready_at
             from stored_objects where id = $1`,
      values: [record.targetId],
    })
  ).rows[0]
  if (!row) return null
  if (
    row.owner_feature !== 'community-structure' ||
    row.state !== 'ready' ||
    row.ready_at === null
  ) {
    throw new MigrationOperationalError(
      'COMMUNITY_STRUCTURE_TARGET_OBJECT_INVALID',
      'Community Structure target object is not feature-owned and ready',
    )
  }
  return {
    kind: 'community-structure-stored-object',
    sourceKind: record.value.sourceKind,
    originalName: row.original_name,
    mediaType: row.media_type,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    objectKey: row.object_key,
    createdAt: timestamp(row.created_at),
    readyAt: timestamp(row.ready_at),
  }
}

const readUnitFile = async (
  client: Client,
  record: MigrationRecord<UnitFileValue>,
): Promise<UnitFileValue | null> => {
  const table =
    record.value.kind === 'community-structure-unit-file'
      ? 'community_structure_unit_files'
      : 'community_structure_unit_reports'
  const row = (
    await client.query<{
      readonly unit_id: string
      readonly object_id: string
      readonly title: string | null
      readonly sort_order: number
      readonly created_at: Date | string
      readonly updated_at: Date | string
    }>({
      text: `select unit_id::text, object_id::text, title, sort_order,
                    to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at,
                    to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as updated_at
             from ${table} where id = $1`,
      values: [record.targetId],
    })
  ).rows[0]
  return row
    ? {
        kind: record.value.kind,
        unitId: row.unit_id,
        objectId: row.object_id,
        title: row.title,
        sortOrder: row.sort_order,
        createdAt: timestamp(row.created_at),
        updatedAt: timestamp(row.updated_at),
      }
    : null
}

const readUnitDocument = async (
  client: Client,
  value: UnitDocumentValue,
): Promise<UnitDocumentValue | null> => {
  const row = (
    await client.query<{ readonly sort_order: number }>({
      text: `select sort_order from community_structure_unit_documents
             where unit_id = $1 and document_id = $2`,
      values: [value.unitId, value.documentId],
    })
  ).rows[0]
  return row ? { ...value, sortOrder: row.sort_order } : null
}

export const readCommunityStructureTargetValue = async (
  client: Client,
  record: MigrationRecord<CommunityStructureMigrationValue>,
): Promise<CommunityStructureMigrationValue | null> => {
  switch (record.value.kind) {
    case 'community-structure-stored-object':
      return readStoredObject(
        client,
        record as MigrationRecord<StoredObjectValue>,
      )
    case 'community-structure-unit': {
      const value = await readCommunityStructureTargetUnit(
        client,
        record.targetId,
      )
      if (!value) return null
      const { parentId: _parentId, managerId: _managerId, ...unitValue } = value
      return { ...unitValue, legacyUnitId: record.value.legacyUnitId }
    }
    case 'community-structure-hierarchy': {
      const unit = await readCommunityStructureTargetUnit(
        client,
        record.value.unitId,
      )
      return unit &&
        unit.parentId === record.value.parentId &&
        unit.managerId === record.value.managerId
        ? record.value
        : null
    }
    case 'community-structure-elected-term': {
      const value = await readCommunityStructureTargetTerm(
        client,
        record.targetId,
      )
      return value
        ? { ...value, legacyPersonId: record.value.legacyPersonId }
        : null
    }
    case 'community-structure-unit-file':
    case 'community-structure-unit-report':
      return readUnitFile(client, record as MigrationRecord<UnitFileValue>)
    case 'community-structure-unit-document':
      return readUnitDocument(client, record.value)
  }
}

const writeStoredObject = async (
  client: Client,
  record: MigrationRecord<StoredObjectValue>,
  municipalityId: string,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const current = await readStoredObject(client, record)
  if (
    current &&
    checksumJson(current as unknown as JsonValue) ===
      checksumJson(record.value as unknown as JsonValue)
  ) {
    return 'unchanged'
  }
  await client.query({
    text: `insert into stored_objects
      (id, municipality_id, owner_feature, object_key, original_name,
       media_type, size_bytes, sha256, state, created_at, ready_at,
       retired_at, deleted_at)
      values ($1, $2, 'community-structure', $3, $4, $5, $6, $7,
       'ready', $8::timestamptz, $9::timestamptz, null, null)
      on conflict (id) do update set
       municipality_id=excluded.municipality_id,
       owner_feature=excluded.owner_feature, object_key=excluded.object_key,
       original_name=excluded.original_name, media_type=excluded.media_type,
       size_bytes=excluded.size_bytes, sha256=excluded.sha256,
       state=excluded.state, created_at=excluded.created_at,
       ready_at=excluded.ready_at, retired_at=null, deleted_at=null`,
    values: [
      record.targetId,
      municipalityId,
      record.value.objectKey,
      record.value.originalName,
      record.value.mediaType,
      record.value.sizeBytes,
      record.value.sha256,
      record.value.createdAt,
      record.value.readyAt,
    ],
  })
  return current ? 'updated' : 'inserted'
}

const writeUnitFile = async (
  client: Client,
  record: MigrationRecord<UnitFileValue>,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const current = await readUnitFile(client, record)
  if (
    current &&
    checksumJson(current as unknown as JsonValue) ===
      checksumJson(record.value as unknown as JsonValue)
  ) {
    return 'unchanged'
  }
  const table =
    record.value.kind === 'community-structure-unit-file'
      ? 'community_structure_unit_files'
      : 'community_structure_unit_reports'
  const value = record.value
  await client.query({
    text: `insert into ${table}
      (id, unit_id, object_id, title, sort_order, created_at, updated_at)
      values ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz)
      on conflict (id) do update set unit_id=excluded.unit_id,
       object_id=excluded.object_id, title=excluded.title,
       sort_order=excluded.sort_order, created_at=excluded.created_at,
       updated_at=excluded.updated_at`,
    values: [
      record.targetId,
      value.unitId,
      value.objectId,
      value.title,
      value.sortOrder,
      value.createdAt,
      value.updatedAt,
    ],
  })
  return current ? 'updated' : 'inserted'
}

const writeUnitDocument = async (
  client: Client,
  value: UnitDocumentValue,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  const current = await readUnitDocument(client, value)
  if (current?.sortOrder === value.sortOrder) return 'unchanged'
  await client.query({
    text: `insert into community_structure_unit_documents
      (unit_id, document_id, sort_order) values ($1, $2, $3)
      on conflict (unit_id, document_id) do update set
       sort_order=excluded.sort_order`,
    values: [value.unitId, value.documentId, value.sortOrder],
  })
  return current ? 'updated' : 'inserted'
}

export const writeCommunityStructureTargetRecord = async (
  client: Client,
  record: MigrationRecord<CommunityStructureMigrationValue>,
  municipalityId: string,
): Promise<'inserted' | 'updated' | 'unchanged'> => {
  if (record.value.kind === 'community-structure-stored-object')
    return writeStoredObject(
      client,
      record as MigrationRecord<StoredObjectValue>,
      municipalityId,
    )
  if (record.value.kind === 'community-structure-unit')
    return writeUnit(client, record as MigrationRecord<UnitValue>)
  if (record.value.kind === 'community-structure-hierarchy')
    return writeHierarchy(client, record.value)
  if (record.value.kind === 'community-structure-elected-term')
    return writeTerm(client, record as MigrationRecord<TermValue>)
  if (
    record.value.kind === 'community-structure-unit-file' ||
    record.value.kind === 'community-structure-unit-report'
  )
    return writeUnitFile(client, record as MigrationRecord<UnitFileValue>)
  return writeUnitDocument(client, record.value as UnitDocumentValue)
}
