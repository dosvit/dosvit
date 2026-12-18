import type { GeocodingSuggestion } from '@dosvit/contracts/geocoding'
import {
  emptyInvestmentProjectDocument,
  type InvestmentProjectAddressWrite,
  type InvestmentProjectAdminDetail,
  type InvestmentProjectCreate,
  type InvestmentProjectGalleryItemWrite,
} from '@dosvit/contracts/invest-projects'

type InvestmentProjectAddressText = Pick<
  InvestmentProjectAddressWrite,
  | 'postcode'
  | 'country'
  | 'city'
  | 'region'
  | 'district'
  | 'street'
  | 'building'
  | 'apartment'
>

export const isMappableInvestmentProjectCoordinate = (
  latitude: number | null,
  longitude: number | null,
): boolean =>
  latitude !== null &&
  longitude !== null &&
  Number.isFinite(latitude) &&
  Number.isFinite(longitude) &&
  latitude >= -90 &&
  latitude <= 90 &&
  longitude >= -180 &&
  longitude <= 180 &&
  (latitude !== 0 || longitude !== 0)

export const formatInvestmentProjectAddress = (
  address: InvestmentProjectAddressText,
): string => {
  const street = [address.street, address.building].filter(Boolean).join(' ')
  const locality = [address.postcode, address.city].filter(Boolean).join(' ')
  const country =
    address.country && address.country !== 'Україна' ? address.country : null
  return [
    locality,
    street,
    address.apartment,
    address.district,
    address.region,
    country,
  ]
    .filter((part): part is string => Boolean(part))
    .join(', ')
}

export const applyInvestmentProjectAddressSuggestion = (
  address: InvestmentProjectAddressWrite,
  suggestion: GeocodingSuggestion,
): void => {
  address.postcode = suggestion.postcode
  address.country = suggestion.country
  address.countryCode = suggestion.countryCode
  address.city = suggestion.locality
  address.territorialUnitId = null
  address.region = suggestion.region
  address.district = suggestion.district
  address.street = suggestion.street
  address.building = suggestion.building
  address.apartment = null
  address.latitude = suggestion.latitude
  address.longitude = suggestion.longitude
}

export const moveInvestmentProjectGalleryItem = (
  items: readonly InvestmentProjectGalleryItemWrite[],
  index: number,
  direction: -1 | 1,
): InvestmentProjectGalleryItemWrite[] => {
  const destination = index + direction
  if (index < 0 || index >= items.length || destination < 0) return [...items]
  if (destination >= items.length) return [...items]

  const ordered = items.map((item) => ({ ...item }))
  const [moved] = ordered.splice(index, 1)
  if (!moved) return ordered
  ordered.splice(destination, 0, moved)
  return ordered.map((item, position) => ({ ...item, position: position * 10 }))
}

export const createEmptyInvestmentProject = (
  today: string,
): InvestmentProjectCreate => ({
  slug: '',
  projectNumber: null,
  title: '',
  introduction: null,
  description: structuredClone(emptyInvestmentProjectDocument),
  keySteps: null,
  categoryId: '',
  fundingSourceId: null,
  budgetAmount: '0',
  profitabilityPercent: 0,
  paybackMonths: 0,
  author: null,
  creationOn: today,
  implementationOn: null,
  completionOn: null,
  coverObjectId: null,
  tagIds: [],
  addresses: [],
  galleryItems: [],
  documents: [],
})

export const investmentProjectDetailToDraft = (
  project: InvestmentProjectAdminDetail,
): InvestmentProjectCreate => ({
  slug: project.slug,
  projectNumber: project.projectNumber,
  title: project.title,
  introduction: project.introduction,
  description: structuredClone(project.description),
  keySteps:
    project.keySteps === null ? null : structuredClone(project.keySteps),
  categoryId: project.category.id,
  fundingSourceId: project.fundingSource?.id ?? null,
  budgetAmount: project.budgetAmount,
  profitabilityPercent: project.profitabilityPercent,
  paybackMonths: project.paybackMonths,
  author: project.author,
  creationOn: project.creationOn ?? '',
  implementationOn: project.implementationOn,
  completionOn: project.completionOn,
  coverObjectId: project.cover?.id ?? null,
  tagIds: project.tags.map((tag) => tag.id),
  addresses: project.addresses.map((address) => ({ ...address })),
  galleryItems: project.galleryItems.map((item) => ({
    id: item.id,
    objectId: item.object.id,
    caption: item.caption,
    position: item.position,
  })),
  documents: project.documents.map((item) => ({
    id: item.id,
    objectId: item.object.id,
    title: item.title,
    position: item.position,
  })),
})
