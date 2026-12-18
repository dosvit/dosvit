import type { EnterpriseDetail } from '@dosvit/contracts/enterprises-registry'
import { describe, expect, it } from 'vitest'

import { enterpriseDetailToWrite } from './enterprise-form'

const timestamp = '2026-01-01T00:00:00.000Z'
const detail: EnterpriseDetail = {
  id: '30000000-0000-4000-8000-000000000011',
  slug: 'testove-pidpryiemstvo',
  title: 'Тестове підприємство',
  status: 'active',
  publicPath: '/enterprises-registry/testove-pidpryiemstvo',
  sector: {
    id: '30000000-0000-4000-8000-000000000010',
    title: 'Тестова галузь',
    color: '#DE2329',
    isActive: true,
    sortOrder: 10,
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  ownershipType: {
    id: '30000000-0000-4000-8000-000000000030',
    title: 'Власність громади',
    isActive: true,
    sortOrder: 10,
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  propertyType: 'communal',
  edrpou: '00000000',
  employeeCount: 10,
  managerName: null,
  locality: 'Вигадане',
  territorialUnitId: '30000000-0000-4000-8000-000000000001',
  latitude: 49,
  longitude: 31,
  updatedAt: timestamp,
  description: null,
  phones: [],
  emails: [],
  website: null,
  address: {
    territorialUnitId: '30000000-0000-4000-8000-000000000001',
    locality: 'Вигадане',
    street: 'Тестова',
    building: '1',
    postcode: null,
    latitude: 49,
    longitude: 31,
  },
  schedule: [
    {
      id: '30000000-0000-4000-8000-000000000013',
      label: 'Будні',
      workingHours: '08:00–17:00',
      breakHours: null,
      sortOrder: 10,
    },
  ],
  offerings: [
    {
      id: '30000000-0000-4000-8000-000000000014',
      kind: 'service',
      status: 'active',
      title: 'Тестова послуга',
      description: null,
      sortOrder: 10,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ],
  mainImage: {
    id: '30000000-0000-4000-8000-000000000021',
    object: {
      id: '3b100000-0000-4000-8000-000000000001',
      originalName: 'тестове-фото.jpg',
      mediaType: 'image/jpeg',
      sizeBytes: 2_048,
      downloadUrl: 'https://objects.example.test/main',
      imageUrl: 'https://images.example.test/main',
    },
    caption: 'Тестове фото',
    sortOrder: 0,
  },
  gallery: [],
  attachments: [],
  relatedDocumentIds: ['61000000-0000-4000-8000-000000000101'],
  relatedDocuments: [],
  createdAt: timestamp,
  publishedAt: timestamp,
  archivedAt: null,
}

describe('enterprise admin form projection', () => {
  it('preserves subordinate IDs across an edit round-trip', () => {
    const write = enterpriseDetailToWrite(detail)

    expect(write.schedule).toEqual([
      expect.objectContaining({ id: detail.schedule[0]?.id }),
    ])
    expect(write.offerings).toEqual([
      expect.objectContaining({ id: detail.offerings[0]?.id }),
    ])
    expect(write.mainImage).toEqual({
      id: detail.mainImage?.id,
      objectId: detail.mainImage?.object.id,
      caption: detail.mainImage?.caption,
      sortOrder: 0,
    })
    expect(write.relatedDocumentIds).toEqual(detail.relatedDocumentIds)

    const schedule = write.schedule[0]
    const offering = write.offerings[0]
    if (!schedule || !offering) {
      throw new Error('Projected subordinate rows are missing')
    }
    schedule.label = 'Оновлені будні'
    offering.title = 'Оновлена тестова послуга'
    expect(detail.schedule[0]?.label).toBe('Будні')
    expect(detail.offerings[0]?.title).toBe('Тестова послуга')
  })
})
