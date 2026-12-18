import {
  emptyJobDocument,
  type JobOrganizationReference,
  type JobOrganizationReferenceWrite,
  type JobVacancyAdminDetail,
  type JobVacancyCreate,
  type JobVacancyUpdate,
} from '@dosvit/contracts/jobs'

export const JOB_PDF_MAX_BYTES = 10 * 1024 * 1024

export type JobPdfValidation =
  | { readonly valid: true }
  | { readonly valid: false; readonly message: string }

export const jobDocumentHasVisibleText = (value: unknown): boolean => {
  if (typeof value !== 'object' || value === null) return false
  if (
    'text' in value &&
    typeof value.text === 'string' &&
    value.text.trim().length > 0
  ) {
    return true
  }
  return (
    'content' in value &&
    Array.isArray(value.content) &&
    value.content.some(jobDocumentHasVisibleText)
  )
}

export const validateJobPdf = (file: File): JobPdfValidation => {
  const isPdf =
    file.type === 'application/pdf' ||
    (file.type === '' && file.name.toLocaleLowerCase('uk-UA').endsWith('.pdf'))
  if (!isPdf) {
    return { valid: false, message: 'Оберіть PDF-файл.' }
  }
  if (file.size <= 0) {
    return { valid: false, message: 'Файл порожній.' }
  }
  if (file.size > JOB_PDF_MAX_BYTES) {
    return { valid: false, message: 'Розмір PDF не може перевищувати 10 МБ.' }
  }
  return { valid: true }
}

const writableOrganization = (
  organization: JobOrganizationReference,
): JobOrganizationReferenceWrite =>
  organization.kind === 'community-structure-unit'
    ? { kind: organization.kind, id: organization.unit.id }
    : { kind: organization.kind, id: organization.enterprise.id }

export const createEmptyJobVacancy = (
  categoryId = '',
  ownerId = '',
): JobVacancyCreate => ({
  title: '',
  categoryId,
  owner: { kind: 'community-structure-unit', id: ownerId },
  contact: null,
  territorialUnitId: null,
  education: null,
  experience: structuredClone(emptyJobDocument),
  languageProficiency: null,
  appointmentType: 'indefinite',
  appointmentNote: null,
  legislationKnowledge: structuredClone(emptyJobDocument),
  additionalRequirements: [],
  responsibilities: [{ text: '', position: 0 }],
  employmentType: 'full-time',
  civilServiceCategory: 'other',
  salaryAmount: '1',
  salaryNote: null,
  requiredDocuments: [],
  applicationsCloseAt: null,
  competitionAt: null,
  competitionAddress: null,
  competitionResultObjectId: null,
})

export const jobVacancyToUpdate = (
  vacancy: JobVacancyAdminDetail,
): JobVacancyUpdate => ({
  id: vacancy.id,
  expectedRevision: vacancy.revision,
  title: vacancy.title,
  categoryId: vacancy.category.id,
  owner: writableOrganization(vacancy.owner),
  contact: vacancy.contact ? writableOrganization(vacancy.contact) : null,
  territorialUnitId: vacancy.territorialUnit?.id ?? null,
  education: vacancy.education,
  experience: structuredClone(vacancy.experience),
  languageProficiency: vacancy.languageProficiency,
  appointmentType: vacancy.appointmentType,
  appointmentNote: vacancy.appointmentNote,
  legislationKnowledge: structuredClone(vacancy.legislationKnowledge),
  additionalRequirements: structuredClone(vacancy.additionalRequirements),
  responsibilities: structuredClone(vacancy.responsibilities),
  employmentType: vacancy.employmentType,
  civilServiceCategory: vacancy.civilServiceCategory,
  salaryAmount: vacancy.salaryAmount,
  salaryNote: vacancy.salaryNote,
  requiredDocuments: structuredClone(vacancy.requiredDocuments),
  applicationsCloseAt: vacancy.applicationsCloseAt,
  competitionAt: vacancy.competitionAt,
  competitionAddress: structuredClone(vacancy.competitionAddress),
})

export const reorderJobRows = <
  Row extends {
    readonly id?: string | undefined
    text: string
    position: number
  },
>(
  rows: readonly Row[],
): Row[] => rows.map((row, index) => ({ ...row, position: index * 10 }))
