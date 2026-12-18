import type {
  CommunityStructureAdminDetail,
  CommunityStructureAdminItem,
  CommunityStructureDictionary,
  CommunityStructureElectedTerm,
  CommunityStructureElectedTermWrite,
  CommunityStructurePublicDetail,
  CommunityStructureStoredObject,
  CommunityStructureUnitFile,
  CommunityStructureUnitReference,
  CommunityStructureUnitWrite,
} from '@dosvit/contracts/community-structure'

type PersonWrite = Extract<CommunityStructureUnitWrite, { kind: 'person' }>
type DepartmentWrite = Extract<
  CommunityStructureUnitWrite,
  { kind: 'department' }
>

export type StoredElectedTerm = Omit<
  CommunityStructureElectedTermWrite,
  'id'
> & {
  readonly id: string
}

export type StoredCommunityStructureUnitFile = CommunityStructureUnitFile

export type CommunityStructureDictionaryMaps = {
  readonly parties: ReadonlyMap<string, CommunityStructureDictionary>
  readonly commissions: ReadonlyMap<string, CommunityStructureDictionary>
}

type StoredMetadata = {
  readonly id: string
  readonly photo: CommunityStructureStoredObject | null
  readonly files: readonly StoredCommunityStructureUnitFile[]
  readonly reports: readonly StoredCommunityStructureUnitFile[]
  readonly relatedDocumentIds: readonly string[]
  readonly createdAt: string
  readonly updatedAt: string
}

type StoredWriteOwnedFields =
  | 'photoObjectId'
  | 'files'
  | 'reports'
  | 'relatedDocumentIds'

export type StoredPerson = Omit<
  PersonWrite,
  'electedTerms' | StoredWriteOwnedFields
> &
  StoredMetadata & {
    readonly electedTerms: readonly StoredElectedTerm[]
  }

export type StoredDepartment = Omit<DepartmentWrite, StoredWriteOwnedFields> &
  StoredMetadata
export type StoredCommunityStructureUnit = StoredPerson | StoredDepartment

export const communityStructureUnitLabel = (
  unit: StoredCommunityStructureUnit,
): string =>
  unit.kind === 'department'
    ? unit.title
    : [unit.familyName, unit.givenName, unit.patronymic]
        .filter(Boolean)
        .join(' ')

export const communityStructureUnitPosition = (
  unit: StoredCommunityStructureUnit,
): string | null => (unit.kind === 'person' ? unit.position : null)

export const isElectedTermCurrent = (
  term: StoredElectedTerm,
  now: Date,
): boolean => {
  const today = now.toISOString().slice(0, 10)
  const alreadyStarted = term.startsOn === null || term.startsOn <= today
  const hasNotEnded = term.endsOn === null || term.endsOn >= today
  return term.officeStatus === 'current' && alreadyStarted && hasNotEnded
}

export const isElectedTermEnded = (
  term: StoredElectedTerm,
  now: Date,
): boolean => {
  const today = now.toISOString().slice(0, 10)
  return (
    term.officeStatus === 'former' ||
    (term.endsOn !== null && term.endsOn < today)
  )
}

export const hasElectedTermStarted = (
  term: StoredElectedTerm,
  now: Date,
): boolean => {
  const today = now.toISOString().slice(0, 10)
  return term.startsOn === null || term.startsOn <= today
}

export const toElectedTerm = (
  term: StoredElectedTerm,
  now: Date,
  dictionaries: CommunityStructureDictionaryMaps,
): CommunityStructureElectedTerm => ({
  ...term,
  districtAddresses: [...term.districtAddresses],
  party: term.partyId ? (dictionaries.parties.get(term.partyId) ?? null) : null,
  commission: term.commissionId
    ? (dictionaries.commissions.get(term.commissionId) ?? null)
    : null,
  isCurrent: isElectedTermCurrent(term, now),
})

export const toUnitReference = (
  unit: StoredCommunityStructureUnit,
): CommunityStructureUnitReference => ({
  id: unit.id,
  slug: unit.slug,
  kind: unit.kind,
  label: communityStructureUnitLabel(unit),
  position: communityStructureUnitPosition(unit),
})

const copyStoredObject = (
  object: CommunityStructureStoredObject,
): CommunityStructureStoredObject => ({
  id: object.id,
  originalName: object.originalName,
  mediaType: object.mediaType,
  sizeBytes: object.sizeBytes,
  downloadUrl: object.downloadUrl,
  imageUrl: object.imageUrl,
})

const copyUnitFile = (
  file: StoredCommunityStructureUnitFile,
): StoredCommunityStructureUnitFile => ({
  id: file.id,
  object: copyStoredObject(file.object),
  title: file.title,
  sortOrder: file.sortOrder,
})

const copyCommon = (
  unit: StoredCommunityStructureUnit,
  unitsById: ReadonlyMap<string, StoredCommunityStructureUnit>,
) => ({
  id: unit.id,
  slug: unit.slug,
  status: unit.status,
  displayInStructure: unit.displayInStructure,
  sortOrder: unit.sortOrder,
  parent: unit.parentId ? (unitsById.get(unit.parentId) ?? null) : null,
  phones: [...unit.phones],
  emails: [...unit.emails],
  websites: [...unit.websites],
  address: unit.address,
  addressData: unit.addressData ? { ...unit.addressData } : null,
  schedule: unit.schedule.map((entry) => ({ ...entry })),
  photo: unit.photo ? copyStoredObject(unit.photo) : null,
  files: unit.files.map(copyUnitFile),
  reports: unit.reports.map(copyUnitFile),
  relatedDocumentIds: [...unit.relatedDocumentIds],
  relatedDocuments: [],
  createdAt: unit.createdAt,
  updatedAt: unit.updatedAt,
})

export const toAdminDetail = (
  unit: StoredCommunityStructureUnit,
  unitsById: ReadonlyMap<string, StoredCommunityStructureUnit>,
  now: Date,
  dictionaries: CommunityStructureDictionaryMaps,
): CommunityStructureAdminDetail => {
  const common = copyCommon(unit, unitsById)
  const parent = common.parent ? toUnitReference(common.parent) : null

  if (unit.kind === 'department') {
    const manager = unit.managerId
      ? (unitsById.get(unit.managerId) ?? null)
      : null
    return {
      ...common,
      parent,
      kind: 'department',
      label: unit.title,
      title: unit.title,
      description: unit.description,
      staffLabel: unit.staffLabel,
      edrpou: unit.edrpou,
      manager: manager ? toUnitReference(manager) : null,
    }
  }

  return {
    ...common,
    parent,
    kind: 'person',
    label: communityStructureUnitLabel(unit),
    familyName: unit.familyName,
    givenName: unit.givenName,
    patronymic: unit.patronymic,
    position: unit.position,
    officeStatus: unit.officeStatus,
    departedOn: unit.departedOn,
    displayAfterDeparture: unit.displayAfterDeparture,
    education: unit.education,
    birthDate: unit.birthDate,
    showBirthDate: unit.showBirthDate,
    activities: unit.activities.map((activity) => ({ ...activity })),
    authorities: [...unit.authorities],
    electedTerms: unit.electedTerms.map((term) =>
      toElectedTerm(term, now, dictionaries),
    ),
  }
}

export const toAdminItem = (
  unit: StoredCommunityStructureUnit,
  unitsById: ReadonlyMap<string, StoredCommunityStructureUnit>,
): CommunityStructureAdminItem => {
  const parent = unit.parentId ? (unitsById.get(unit.parentId) ?? null) : null
  return {
    id: unit.id,
    slug: unit.slug,
    kind: unit.kind,
    status: unit.status,
    displayInStructure: unit.displayInStructure,
    sortOrder: unit.sortOrder,
    label: communityStructureUnitLabel(unit),
    position: communityStructureUnitPosition(unit),
    parent: parent ? toUnitReference(parent) : null,
    updatedAt: unit.updatedAt,
  }
}

export const toPublicDetail = (
  unit: StoredCommunityStructureUnit,
  unitsById: ReadonlyMap<string, StoredCommunityStructureUnit>,
  now: Date,
  dictionaries: CommunityStructureDictionaryMaps,
): CommunityStructurePublicDetail => {
  const parent = unit.parentId ? (unitsById.get(unit.parentId) ?? null) : null
  const common = {
    id: unit.id,
    slug: unit.slug,
    label: communityStructureUnitLabel(unit),
    position: communityStructureUnitPosition(unit),
    parent: parent ? toUnitReference(parent) : null,
    phones: [...unit.phones],
    emails: [...unit.emails],
    websites: [...unit.websites],
    address: unit.address,
    addressData: unit.addressData ? { ...unit.addressData } : null,
    schedule: unit.schedule.map((entry) => ({ ...entry })),
    photo: unit.photo ? copyStoredObject(unit.photo) : null,
    files: unit.files.map(copyUnitFile),
    reports: unit.reports.map(copyUnitFile),
    relatedDocuments: [],
  }

  if (unit.kind === 'person') {
    const visibleTerms = unit.electedTerms.filter(
      (term) =>
        isElectedTermCurrent(term, now) ||
        (term.displayAfterEnd &&
          hasElectedTermStarted(term, now) &&
          isElectedTermEnded(term, now)),
    )
    return {
      ...common,
      kind: 'person',
      familyName: unit.familyName,
      givenName: unit.givenName,
      patronymic: unit.patronymic,
      officeStatus: unit.officeStatus,
      departedOn: unit.departedOn,
      education: unit.education,
      birthDate: unit.showBirthDate ? unit.birthDate : null,
      activities: unit.activities.map((activity) => ({ ...activity })),
      authorities: [...unit.authorities],
      electedTerms: visibleTerms.map((term) =>
        toElectedTerm(term, now, dictionaries),
      ),
    }
  }

  const manager = unit.managerId
    ? (unitsById.get(unit.managerId) ?? null)
    : null
  const children = [...unitsById.values()]
    .filter(
      (candidate) =>
        candidate.parentId === unit.id &&
        candidate.status === 'active' &&
        candidate.displayInStructure,
    )
    .sort(compareStoredUnits)
    .map(toUnitReference)

  return {
    ...common,
    kind: 'department',
    title: unit.title,
    description: unit.description,
    staffLabel: unit.staffLabel,
    edrpou: unit.edrpou,
    manager: manager?.status === 'active' ? toUnitReference(manager) : null,
    children,
  }
}

export const compareStoredUnits = (
  left: StoredCommunityStructureUnit,
  right: StoredCommunityStructureUnit,
): number =>
  left.sortOrder - right.sortOrder ||
  communityStructureUnitLabel(left).localeCompare(
    communityStructureUnitLabel(right),
    'uk-UA',
  )
