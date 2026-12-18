import { describe, expect, it } from 'vitest'

import {
  enterpriseAddressSchema,
  enterprisePropertyTypeSchema,
  enterpriseWriteSchema,
} from './enterprises-registry'

const address = {
  territorialUnitId: '90000000-0000-4000-8000-000000000001',
  locality: 'Вигадане',
  street: 'Тестова',
  building: '1',
  postcode: null,
  latitude: 49.1,
  longitude: 31.2,
}

describe('Enterprises Registry contract schemas', () => {
  it('keeps fixed property classification separate from ownership data', () => {
    expect(enterprisePropertyTypeSchema.options).toEqual([
      'communal',
      'municipal',
      'private',
      'cooperative',
    ])
  })

  it('requires a platform territorial-unit UUID and complete coordinates', () => {
    expect(enterpriseAddressSchema.parse(address)).toEqual(address)
    expect(
      enterpriseAddressSchema.safeParse({
        ...address,
        territorialUnitId: 'legacy-city-17',
      }).success,
    ).toBe(false)
    expect(
      enterpriseAddressSchema.safeParse({ ...address, latitude: 91 }).success,
    ).toBe(false)
  })

  it('accepts an eight-digit EDRPOU and rejects legacy-shaped values', () => {
    const enterprise = {
      slug: 'vyhadane-pidpryiemstvo',
      title: 'Вигадане підприємство',
      sectorId: '90000000-0000-4000-8000-000000000002',
      ownershipTypeId: '90000000-0000-4000-8000-000000000003',
      propertyType: 'communal',
      edrpou: '00000000',
      employeeCount: 12,
      managerName: null,
      description: null,
      phones: [],
      emails: [],
      website: null,
      address,
      schedule: [],
      offerings: [],
      mainImage: null,
      gallery: [],
      attachments: [],
      relatedDocumentIds: [],
    } as const

    expect(enterpriseWriteSchema.parse(enterprise).edrpou).toBe('00000000')
    expect(
      enterpriseWriteSchema.safeParse({ ...enterprise, edrpou: '1234' })
        .success,
    ).toBe(false)
  })

  it('keeps stored objects unique across image, gallery, and attachment roles', () => {
    const objectId = '90000000-0000-4000-8000-000000000010'
    const enterprise = {
      slug: 'vyhadane-pidpryiemstvo',
      title: 'Вигадане підприємство',
      sectorId: '90000000-0000-4000-8000-000000000002',
      ownershipTypeId: '90000000-0000-4000-8000-000000000003',
      propertyType: 'communal',
      edrpou: null,
      employeeCount: null,
      managerName: null,
      description: null,
      phones: [],
      emails: [],
      website: null,
      address,
      schedule: [],
      offerings: [],
      mainImage: { objectId, caption: null, sortOrder: 0 },
      gallery: [{ objectId, caption: null, sortOrder: 10 }],
      attachments: [],
      relatedDocumentIds: [],
    } as const

    expect(enterpriseWriteSchema.safeParse(enterprise).success).toBe(false)
  })
})
