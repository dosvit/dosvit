import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type { DocumentReference } from '@dosvit/contracts/documents'
import type { EnterpriseReference } from '@dosvit/contracts/enterprises-registry'
import type { NewsArticleCard } from '@dosvit/contracts/news'
import type {
  PetitionActiveCategory,
  PetitionAdminDetail,
  PetitionCategory,
  PetitionMineDetail,
  PetitionMineSummary,
  PetitionPublicDetail,
  PetitionResponsible,
  PetitionSettings,
  PetitionSummary,
} from '@dosvit/contracts/petitions'
import type {
  PetitionFileLinkRecord,
  PetitionRecord,
  PetitionResponsibleRecord,
  PetitionSettingsRecord,
} from './model'
import { isPublicPetitionLifecycle } from './petition-policy'

export type PetitionProjectionData = {
  readonly categories: readonly PetitionCategory[]
  readonly communityStructureUnits: readonly CommunityStructureUnitReference[]
  readonly enterprises: readonly EnterpriseReference[]
}

const categoryReference = (category: PetitionCategory) => ({
  id: category.id,
  code: category.code,
  label: category.label,
  color: category.color,
  isActive: category.isActive,
})

export const projectActivePetitionCategory = (
  category: PetitionCategory,
): PetitionActiveCategory | null =>
  category.isActive
    ? {
        id: category.id,
        code: category.code,
        label: category.label,
        color: category.color,
        isActive: true,
      }
    : null

const responsibleProjection = (
  responsible: PetitionResponsibleRecord | null,
  data: PetitionProjectionData,
): PetitionResponsible | null => {
  if (!responsible) return null
  if (responsible.kind === 'community-structure-unit') {
    const unit = data.communityStructureUnits.find(
      ({ id }) => id === responsible.referenceId,
    )
    return {
      kind: responsible.kind,
      unit: unit ? structuredClone(unit) : null,
      title: responsible.title,
      publicPath: responsible.publicPath,
      isHistorical: responsible.isHistorical || !unit,
    }
  }
  const enterprise = data.enterprises.find(
    ({ id }) => id === responsible.referenceId,
  )
  return {
    kind: responsible.kind,
    enterprise: enterprise ? structuredClone(enterprise) : null,
    title: responsible.title,
    publicPath: responsible.publicPath,
    isHistorical: responsible.isHistorical || !enterprise,
  }
}

const mediaProjection = (files: readonly PetitionFileLinkRecord[]) => {
  const projected = (file: PetitionFileLinkRecord) => ({
    relationId: file.relationId,
    role: file.role,
    title: file.title,
    position: file.position,
    originalName: file.originalName,
    mediaType: file.mediaType,
    byteSize: file.byteSize,
  })
  const byRole = (role: PetitionFileLinkRecord['role']) =>
    files
      .filter((file) => file.role === role)
      .sort((left, right) => left.position - right.position)
      .map(projected)
  return {
    cover: byRole('cover')[0] ?? null,
    gallery: byRole('gallery'),
    documents: byRole('document'),
    response: byRole('response'),
  }
}

const adminMediaProjection = (files: readonly PetitionFileLinkRecord[]) => {
  const projected = (file: PetitionFileLinkRecord) => ({
    relationId: file.relationId,
    objectId: file.objectId,
    role: file.role,
    title: file.title,
    position: file.position,
    originalName: file.originalName,
    mediaType: file.mediaType,
    byteSize: file.byteSize,
  })
  const byRole = (role: PetitionFileLinkRecord['role']) =>
    files
      .filter((file) => file.role === role)
      .sort((left, right) => left.position - right.position)
      .map(projected)
  return {
    cover: byRole('cover')[0] ?? null,
    gallery: byRole('gallery'),
    documents: byRole('document'),
    response: byRole('response'),
  }
}

const publicHistory = (record: PetitionRecord) =>
  record.history.map(({ id, from, to, createdAt }) => ({
    id,
    from,
    to,
    createdAt,
  }))

export const projectPetitionSummary = (
  record: PetitionRecord,
  data: PetitionProjectionData,
): PetitionSummary | null => {
  if (!isPublicPetitionLifecycle(record.lifecycle)) return null
  if (record.publishedAt === null || record.signatureDeadlineAt === null) {
    return null
  }
  const category = data.categories.find(({ id }) => id === record.categoryId)
  if (!category) return null
  return {
    id: record.id,
    number: record.number,
    title: record.title,
    lifecycle: record.lifecycle,
    category: categoryReference(category),
    responsible: responsibleProjection(record.responsible, data),
    signatureCount: record.votes.length,
    requiredSignatureCount: record.requiredSignatureCount,
    publishedAt: record.publishedAt,
    signatureDeadlineAt: record.signatureDeadlineAt,
    answeredAt: record.answeredAt,
    bodyExcerpt: record.bodyText.slice(0, 500),
    publicPath: `/petitions/show/${record.id}`,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

export const projectPetitionMineSummary = (
  record: PetitionRecord,
  data: PetitionProjectionData,
): PetitionMineSummary => {
  const category = data.categories.find(({ id }) => id === record.categoryId)
  if (!category) throw new Error(`Petition ${record.id} has no category.`)
  const published =
    isPublicPetitionLifecycle(record.lifecycle) &&
    record.publishedAt !== null &&
    record.signatureDeadlineAt !== null
  return {
    id: record.id,
    number: record.number,
    title: record.title,
    lifecycle: record.lifecycle,
    category: categoryReference(category),
    responsible: responsibleProjection(record.responsible, data),
    signatureCount: record.votes.length,
    requiredSignatureCount: record.requiredSignatureCount,
    publishedAt: published ? record.publishedAt : null,
    signatureDeadlineAt: published ? record.signatureDeadlineAt : null,
    answeredAt: record.answeredAt,
    bodyExcerpt: record.bodyText.slice(0, 500),
    publicPath: published ? `/petitions/show/${record.id}` : null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

export const projectPetitionMine = (
  record: PetitionRecord,
  data: PetitionProjectionData,
): PetitionMineDetail => {
  const category = data.categories.find(({ id }) => id === record.categoryId)
  if (!category) throw new Error(`Petition ${record.id} has no category.`)
  return {
    id: record.id,
    number: record.number,
    title: record.title,
    lifecycle: record.lifecycle,
    category: categoryReference(category),
    responsible: responsibleProjection(record.responsible, data),
    signatureCount: record.votes.length,
    requiredSignatureCount: record.requiredSignatureCount,
    signatureDurationDays: record.signatureDurationDays,
    publishedAt: record.publishedAt,
    signatureDeadlineAt: record.signatureDeadlineAt,
    answeredAt: record.answeredAt,
    bodyHtml: record.bodyHtml,
    responseHtml: record.responseHtml,
    media: mediaProjection(record.files),
    history: publicHistory(record),
    source: record.source,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    revision: record.revision,
  }
}

export const projectPetitionAdmin = (
  record: PetitionRecord,
  data: PetitionProjectionData,
): PetitionAdminDetail => ({
  ...projectPetitionMine(record, data),
  media: adminMediaProjection(record.files),
  author: structuredClone(record.author),
  submittedBy: structuredClone(record.submittedBy),
  body: structuredClone(record.body),
  response: structuredClone(record.response),
  history: record.history.map((event) => structuredClone(event)),
})

export const projectPetitionPublic = (
  record: PetitionRecord,
  candidates: readonly PetitionRecord[],
  data: PetitionProjectionData,
): PetitionPublicDetail | null => {
  const summary = projectPetitionSummary(record, data)
  if (!summary) return null
  const similar = candidates
    .filter(
      (candidate) =>
        candidate.id !== record.id &&
        candidate.categoryId === record.categoryId,
    )
    .map((candidate) => projectPetitionSummary(candidate, data))
    .filter((candidate): candidate is PetitionSummary => candidate !== null)
    .sort(
      (left, right) =>
        Date.parse(right.publishedAt) - Date.parse(left.publishedAt),
    )
    .slice(0, 12)
  return {
    ...summary,
    bodyHtml: record.bodyHtml,
    responseHtml: record.responseHtml,
    media: mediaProjection(record.files),
    history: publicHistory(record),
    similar,
  }
}

export const projectPetitionSettings = (
  settings: PetitionSettingsRecord,
  news: readonly NewsArticleCard[],
  documents: readonly DocumentReference[],
): PetitionSettings => ({
  requiredSignatureCount: settings.requiredSignatureCount,
  signatureDurationDays: settings.signatureDurationDays,
  profileRequirements: structuredClone(settings.profileRequirements),
  consent: structuredClone(settings.consent),
  relatedNews: settings.relatedNewsIds.flatMap((id) => {
    const item = news.find((candidate) => candidate.id === id)
    return item ? [structuredClone(item)] : []
  }),
  relatedDocuments: settings.relatedDocumentIds.flatMap((id) => {
    const item = documents.find((candidate) => candidate.id === id)
    return item ? [structuredClone(item)] : []
  }),
  moderationReminderHours: settings.moderationReminderHours,
  responseReminderHours: settings.responseReminderHours,
  revision: settings.revision,
  createdAt: settings.createdAt,
  updatedAt: settings.updatedAt,
})
