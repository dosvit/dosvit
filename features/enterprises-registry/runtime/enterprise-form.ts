import type {
  EnterpriseDetail,
  EnterpriseWrite,
} from '@dosvit/contracts/enterprises-registry'

export const createEmptyEnterprise = (): EnterpriseWrite => ({
  slug: '',
  title: '',
  sectorId: '',
  ownershipTypeId: '',
  propertyType: 'communal',
  edrpou: null,
  employeeCount: null,
  managerName: null,
  description: null,
  phones: [],
  emails: [],
  website: null,
  address: {
    territorialUnitId: '',
    locality: '',
    street: '',
    building: '',
    postcode: null,
    latitude: 0,
    longitude: 0,
  },
  schedule: [],
  offerings: [],
  mainImage: null,
  gallery: [],
  attachments: [],
  relatedDocumentIds: [],
})

export const enterpriseDetailToWrite = (
  enterprise: EnterpriseDetail,
): EnterpriseWrite => ({
  slug: enterprise.slug,
  title: enterprise.title,
  sectorId: enterprise.sector.id,
  ownershipTypeId: enterprise.ownershipType.id,
  propertyType: enterprise.propertyType,
  edrpou: enterprise.edrpou,
  employeeCount: enterprise.employeeCount,
  managerName: enterprise.managerName,
  description: enterprise.description,
  phones: [...enterprise.phones],
  emails: [...enterprise.emails],
  website: enterprise.website,
  address: { ...enterprise.address },
  schedule: enterprise.schedule.map((entry) => ({ ...entry })),
  offerings: enterprise.offerings.map((offering) => ({
    id: offering.id,
    kind: offering.kind,
    status: offering.status,
    title: offering.title,
    description: offering.description,
    sortOrder: offering.sortOrder,
  })),
  mainImage: enterprise.mainImage
    ? {
        id: enterprise.mainImage.id,
        objectId: enterprise.mainImage.object.id,
        caption: enterprise.mainImage.caption,
        sortOrder: enterprise.mainImage.sortOrder,
      }
    : null,
  gallery: enterprise.gallery.map((asset) => ({
    id: asset.id,
    objectId: asset.object.id,
    caption: asset.caption,
    sortOrder: asset.sortOrder,
  })),
  attachments: enterprise.attachments.map((asset) => ({
    id: asset.id,
    objectId: asset.object.id,
    caption: asset.caption,
    sortOrder: asset.sortOrder,
  })),
  relatedDocumentIds: [...enterprise.relatedDocumentIds],
})
