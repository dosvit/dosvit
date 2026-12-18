import type {
  InvestmentProjectAdminDetail,
  InvestmentProjectAdminListInput,
  InvestmentProjectAdminListItem,
  InvestmentProjectDateOnly,
  InvestmentProjectFacetInput,
  InvestmentProjectMarker,
  InvestmentProjectPublicCard,
  InvestmentProjectPublicDetail,
  InvestmentProjectPublicListInput,
} from '@dosvit/contracts/invest-projects'

import { calculateInvestmentProjectProgress } from './progress'
import type { InvestmentProjectRecord } from './repository'

type ProjectFilters =
  | InvestmentProjectPublicListInput
  | InvestmentProjectFacetInput
  | InvestmentProjectAdminListInput

export type InvestmentProjectFilterDimension =
  | 'budget'
  | 'category'
  | 'territorial-unit'
  | 'funding-source'
  | 'progress'
  | 'tag'

const normalizeSearch = (value: string | undefined): string | null => {
  const normalized = value?.trim().toLocaleLowerCase('uk-UA')
  return normalized && normalized.length > 0 ? normalized : null
}

const matchesDateRange = (
  value: string | null,
  range:
    | {
        readonly from?: string | undefined
        readonly to?: string | undefined
      }
    | undefined,
): boolean => {
  if (!range?.from && !range?.to) {
    return true
  }
  return (
    value !== null &&
    (!range.from || value >= range.from) &&
    (!range.to || value <= range.to)
  )
}

export const matchesInvestmentProjectFilters = (
  project: InvestmentProjectRecord,
  filters: ProjectFilters,
  today: InvestmentProjectDateOnly,
  omittedDimension?: InvestmentProjectFilterDimension,
): boolean => {
  const search = normalizeSearch(filters.q)
  const searchable = `${project.title} ${project.projectNumber ?? ''}`
    .trim()
    .toLocaleLowerCase('uk-UA')
  const amount = BigInt(project.budgetAmount)
  const progress = calculateInvestmentProjectProgress(project, today)

  return (
    (!search || searchable.includes(search)) &&
    (omittedDimension === 'budget' ||
      ((!filters.budget?.min || amount >= BigInt(filters.budget.min)) &&
        (!filters.budget?.max || amount <= BigInt(filters.budget.max)))) &&
    (omittedDimension === 'category' ||
      filters.categoryIds.length === 0 ||
      filters.categoryIds.includes(project.category.id)) &&
    (omittedDimension === 'territorial-unit' ||
      filters.territorialUnitIds.length === 0 ||
      project.addresses.some(
        (address) =>
          address.territorialUnitId !== null &&
          filters.territorialUnitIds.includes(address.territorialUnitId),
      )) &&
    (omittedDimension === 'funding-source' ||
      filters.fundingSourceIds.length === 0 ||
      (project.fundingSource !== null &&
        filters.fundingSourceIds.includes(project.fundingSource.id))) &&
    (omittedDimension === 'progress' ||
      filters.progress.length === 0 ||
      filters.progress.includes(progress)) &&
    (omittedDimension === 'tag' ||
      filters.tagIds.length === 0 ||
      project.tags.some((tag) => filters.tagIds.includes(tag.id))) &&
    matchesDateRange(project.creationOn, filters.creation) &&
    matchesDateRange(project.implementationOn, filters.implementation) &&
    matchesDateRange(project.completionOn, filters.completion)
  )
}

const compareNullableDateDescending = (
  left: string | null,
  right: string | null,
): number => {
  if (left === null) {
    return right === null ? 0 : 1
  }
  if (right === null) {
    return -1
  }
  return right.localeCompare(left)
}

const compareBigInt = (left: string, right: string): number => {
  const leftValue = BigInt(left)
  const rightValue = BigInt(right)
  if (leftValue === rightValue) {
    return 0
  }
  return leftValue < rightValue ? -1 : 1
}

const ukrainianCollator = new Intl.Collator('uk-UA', {
  sensitivity: 'base',
  numeric: true,
})

export const compareInvestmentProjectsPublic = (
  left: InvestmentProjectRecord,
  right: InvestmentProjectRecord,
): number =>
  compareNullableDateDescending(left.creationOn, right.creationOn) ||
  right.createdAt.localeCompare(left.createdAt) ||
  right.id.localeCompare(left.id)

export const compareInvestmentProjectsAdmin = (
  sort: InvestmentProjectAdminListInput['sort'],
  left: InvestmentProjectRecord,
  right: InvestmentProjectRecord,
): number => {
  let result: number
  switch (sort) {
    case 'creation_desc':
      result = compareNullableDateDescending(left.creationOn, right.creationOn)
      break
    case 'created_desc':
      result = right.createdAt.localeCompare(left.createdAt)
      break
    case 'title_asc':
      result = ukrainianCollator.compare(left.title, right.title)
      break
    case 'budget_asc':
      result = compareBigInt(left.budgetAmount, right.budgetAmount)
      break
    case 'budget_desc':
      result = compareBigInt(right.budgetAmount, left.budgetAmount)
      break
  }
  return (
    result ||
    right.updatedAt.localeCompare(left.updatedAt) ||
    right.id.localeCompare(left.id)
  )
}

export const toInvestmentProjectAdminDetail = (
  project: InvestmentProjectRecord,
  today: InvestmentProjectDateOnly,
): InvestmentProjectAdminDetail => ({
  ...structuredClone(project),
  progress: calculateInvestmentProjectProgress(project, today),
})

export const toInvestmentProjectAdminListItem = (
  project: InvestmentProjectRecord,
  today: InvestmentProjectDateOnly,
): InvestmentProjectAdminListItem => {
  const detail = toInvestmentProjectAdminDetail(project, today)
  return {
    id: detail.id,
    slug: detail.slug,
    projectNumber: detail.projectNumber,
    title: detail.title,
    lifecycle: detail.lifecycle,
    progress: detail.progress,
    budgetAmount: detail.budgetAmount,
    creationOn: detail.creationOn,
    implementationOn: detail.implementationOn,
    completionOn: detail.completionOn,
    cover: detail.cover,
    category: detail.category,
    fundingSource: detail.fundingSource,
    tags: detail.tags,
    revision: detail.revision,
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
  }
}

const toMarkers = (
  project: InvestmentProjectRecord,
): InvestmentProjectMarker[] =>
  project.addresses
    .filter(
      (
        address,
      ): address is typeof address & {
        readonly latitude: number
        readonly longitude: number
      } => address.latitude !== null && address.longitude !== null,
    )
    .map((address) => ({
      addressId: address.id,
      position: address.position,
      city: address.city,
      territorialUnitId: address.territorialUnitId,
      latitude: address.latitude,
      longitude: address.longitude,
    }))

export const toInvestmentProjectPublicCard = (
  project: InvestmentProjectRecord,
  today: InvestmentProjectDateOnly,
): InvestmentProjectPublicCard => ({
  id: project.id,
  slug: project.slug,
  projectNumber: project.projectNumber,
  title: project.title,
  introduction: project.introduction,
  budgetAmount: project.budgetAmount,
  progress: calculateInvestmentProjectProgress(project, today),
  creationOn: project.creationOn,
  category: structuredClone(project.category),
  fundingSource: structuredClone(project.fundingSource),
  tags: structuredClone(project.tags),
  cover: structuredClone(project.cover),
  markers: toMarkers(project),
})

export const toInvestmentProjectPublicDetail = (
  project: InvestmentProjectRecord,
  today: InvestmentProjectDateOnly,
): InvestmentProjectPublicDetail => ({
  ...toInvestmentProjectPublicCard(project, today),
  implementationOn: project.implementationOn,
  completionOn: project.completionOn,
  profitabilityPercent: project.profitabilityPercent,
  paybackMonths: project.paybackMonths,
  author: project.author,
  descriptionHtml: project.descriptionHtml,
  keyStepsHtml: project.keyStepsHtml,
  addresses: structuredClone(project.addresses),
  galleryItems: structuredClone(project.galleryItems),
  documents: structuredClone(project.documents),
})
