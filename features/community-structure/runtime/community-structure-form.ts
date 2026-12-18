import type {
  CommunityStructureAdminDetail,
  CommunityStructureUnitWrite,
} from '@dosvit/contracts/community-structure'

const emptyCommon = () => ({
  slug: '',
  status: 'inactive' as const,
  displayInStructure: true,
  sortOrder: 0,
  parentId: null,
  phones: [],
  emails: [],
  websites: [],
  address: null,
  addressData: null,
  schedule: [],
  photoObjectId: null,
  files: [],
  reports: [],
  relatedDocumentIds: [],
})

export const createEmptyPerson = (): CommunityStructureUnitWrite => ({
  ...emptyCommon(),
  kind: 'person',
  familyName: '',
  givenName: '',
  patronymic: null,
  position: '',
  officeStatus: 'current',
  departedOn: null,
  displayAfterDeparture: false,
  education: null,
  birthDate: null,
  showBirthDate: false,
  activities: [],
  authorities: [],
  electedTerms: [],
})

export const createEmptyDepartment = (): CommunityStructureUnitWrite => ({
  ...emptyCommon(),
  kind: 'department',
  title: '',
  description: null,
  staffLabel: null,
  edrpou: null,
  managerId: null,
})

export const detailToWrite = (
  unit: CommunityStructureAdminDetail,
): CommunityStructureUnitWrite => {
  const common = {
    slug: unit.slug,
    status: unit.status,
    displayInStructure: unit.displayInStructure,
    sortOrder: unit.sortOrder,
    parentId: unit.parent?.id ?? null,
    phones: [...unit.phones],
    emails: [...unit.emails],
    websites: [...unit.websites],
    address: unit.address,
    addressData: unit.addressData ? { ...unit.addressData } : null,
    schedule: unit.schedule.map((entry) => ({ ...entry })),
    photoObjectId: unit.photo?.id ?? null,
    files: unit.files.map((file) => ({
      id: file.id,
      objectId: file.object.id,
      title: file.title,
      sortOrder: file.sortOrder,
    })),
    reports: unit.reports.map((report) => ({
      id: report.id,
      objectId: report.object.id,
      title: report.title,
      sortOrder: report.sortOrder,
    })),
    relatedDocumentIds: [...unit.relatedDocumentIds],
  }
  if (unit.kind === 'department') {
    return {
      ...common,
      kind: 'department',
      title: unit.title,
      description: unit.description,
      staffLabel: unit.staffLabel,
      edrpou: unit.edrpou,
      managerId: unit.manager?.id ?? null,
    }
  }
  return {
    ...common,
    kind: 'person',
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
    electedTerms: unit.electedTerms.map(
      ({ isCurrent: _isCurrent, ...term }) => ({
        ...term,
        districtAddresses: [...term.districtAddresses],
      }),
    ),
  }
}

export const copyCommonFields = (
  target: CommunityStructureUnitWrite,
  source: CommunityStructureUnitWrite,
): CommunityStructureUnitWrite => ({
  ...target,
  slug: source.slug,
  status: source.status,
  displayInStructure: source.displayInStructure,
  sortOrder: source.sortOrder,
  parentId: source.parentId,
  phones: [...source.phones],
  emails: [...source.emails],
  websites: [...source.websites],
  address: source.address,
  addressData: source.addressData ? { ...source.addressData } : null,
  schedule: source.schedule.map((entry) => ({ ...entry })),
  photoObjectId: source.photoObjectId,
  files: source.files.map((file) => ({ ...file })),
  reports: source.reports.map((report) => ({ ...report })),
  relatedDocumentIds: [...source.relatedDocumentIds],
})
