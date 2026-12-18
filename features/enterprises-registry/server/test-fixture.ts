import type {
  EnterpriseDetail,
  EnterpriseDictionaryEntry,
  EnterpriseOwnershipType,
} from '@dosvit/contracts/enterprises-registry'
import {
  deterministicTestObjectSha256,
  normalizeDeterministicTestObjectIdentity,
} from '@dosvit/stored-objects/test-fixture-content'

import { enterprisesRegistryFeatureDefinition } from '../definition'
import type { EnterpriseStoredObjectSeed } from './repository'

const fixtureIdsByMunicipality = {
  '00000000-0000-4000-8000-000000000001': {
    activeSector: '30000000-0000-4000-8000-000000000010',
    historicalSector: '30000000-0000-4000-8000-000000000020',
    activeOwnership: '30000000-0000-4000-8000-000000000030',
    historicalOwnership: '30000000-0000-4000-8000-000000000040',
    activeEnterprise: '30000000-0000-4000-8000-000000000011',
    inactiveEnterprise: '30000000-0000-4000-8000-000000000012',
    schedule: '30000000-0000-4000-8000-000000000013',
    product: '30000000-0000-4000-8000-000000000014',
    service: '30000000-0000-4000-8000-000000000015',
    mainImageObject: '3b100000-0000-4000-8000-000000000001',
    galleryObject: '3b100000-0000-4000-8000-000000000002',
    attachmentObject: '3b100000-0000-4000-8000-000000000003',
    mainImageRelation: '30000000-0000-4000-8000-000000000021',
    galleryRelation: '30000000-0000-4000-8000-000000000022',
    attachmentRelation: '30000000-0000-4000-8000-000000000023',
    documentRelation: '30000000-0000-4000-8000-000000000024',
    relatedDocument: '61000000-0000-4000-8000-000000000101',
    territorialUnit: '30000000-0000-4000-8000-000000000001',
    seedAuditEvent: '30000000-0000-4000-8000-000000000099',
    token: 'hromada',
  },
  '00000000-0000-4000-8000-000000000101': {
    activeSector: '30000000-0000-4000-8000-000000000110',
    historicalSector: '30000000-0000-4000-8000-000000000120',
    activeOwnership: '30000000-0000-4000-8000-000000000130',
    historicalOwnership: '30000000-0000-4000-8000-000000000140',
    activeEnterprise: '30000000-0000-4000-8000-000000000111',
    inactiveEnterprise: '30000000-0000-4000-8000-000000000112',
    schedule: '30000000-0000-4000-8000-000000000113',
    product: '30000000-0000-4000-8000-000000000114',
    service: '30000000-0000-4000-8000-000000000115',
    mainImageObject: '3b200000-0000-4000-8000-000000000001',
    galleryObject: '3b200000-0000-4000-8000-000000000002',
    attachmentObject: '3b200000-0000-4000-8000-000000000003',
    mainImageRelation: '30000000-0000-4000-8000-000000000121',
    galleryRelation: '30000000-0000-4000-8000-000000000122',
    attachmentRelation: '30000000-0000-4000-8000-000000000123',
    documentRelation: '30000000-0000-4000-8000-000000000124',
    relatedDocument: '62000000-0000-4000-8000-000000000101',
    territorialUnit: '30000000-0000-4000-8000-000000000101',
    seedAuditEvent: '30000000-0000-4000-8000-000000000199',
    token: 'veselka',
  },
  '00000000-0000-4000-8000-000000000201': {
    activeSector: '30000000-0000-4000-8000-000000000210',
    historicalSector: '30000000-0000-4000-8000-000000000220',
    activeOwnership: '30000000-0000-4000-8000-000000000230',
    historicalOwnership: '30000000-0000-4000-8000-000000000240',
    activeEnterprise: '30000000-0000-4000-8000-000000000211',
    inactiveEnterprise: '30000000-0000-4000-8000-000000000212',
    schedule: '30000000-0000-4000-8000-000000000213',
    product: '30000000-0000-4000-8000-000000000214',
    service: '30000000-0000-4000-8000-000000000215',
    mainImageObject: '3b300000-0000-4000-8000-000000000001',
    galleryObject: '3b300000-0000-4000-8000-000000000002',
    attachmentObject: '3b300000-0000-4000-8000-000000000003',
    mainImageRelation: '30000000-0000-4000-8000-000000000221',
    galleryRelation: '30000000-0000-4000-8000-000000000222',
    attachmentRelation: '30000000-0000-4000-8000-000000000223',
    documentRelation: '30000000-0000-4000-8000-000000000224',
    relatedDocument: '63000000-0000-4000-8000-000000000101',
    territorialUnit: '30000000-0000-4000-8000-000000000201',
    seedAuditEvent: '30000000-0000-4000-8000-000000000299',
    token: 'obrii',
  },
} as const

export type EnterprisesRegistryTestFixture = {
  readonly municipalityId: string
  readonly sectors: readonly EnterpriseDictionaryEntry[]
  readonly ownershipTypes: readonly EnterpriseOwnershipType[]
  readonly enterprises: readonly EnterpriseDetail[]
  readonly storedObjects: readonly (EnterpriseStoredObjectSeed & {
    readonly objectKey: string
    readonly sha256: string
  })[]
  readonly documentLinks: readonly {
    readonly id: string
    readonly enterpriseId: string
    readonly documentId: string
    readonly sortOrder: number
    readonly createdAt: string
  }[]
  readonly seededAuditEventId: string
}

/**
 * Produces stable, unmistakably fictional registry content for each test
 * municipality. The inactive record deliberately retains inactive dictionary
 * values so seeding also exercises the historical-assignment rule.
 */
export const createEnterprisesRegistryTestFixture = (
  municipalityId: string,
  municipalityName: string,
  seededAt: Date,
): EnterprisesRegistryTestFixture => {
  const ids =
    fixtureIdsByMunicipality[
      municipalityId as keyof typeof fixtureIdsByMunicipality
    ]
  if (!ids) {
    throw new Error(
      `No Enterprises Registry test fixture is defined for ${municipalityId}`,
    )
  }

  const timestamp = seededAt.toISOString()
  const storedObject = (
    id: string,
    originalName: string,
    mediaType: string,
    extension: string,
    sizeBytes: number,
  ) => {
    const identity = normalizeDeterministicTestObjectIdentity({
      objectId: id,
      ownerFeature: enterprisesRegistryFeatureDefinition.key,
      originalName,
      mediaType,
      sizeBytes,
    })
    return {
      id,
      municipalityId,
      ownerFeature: enterprisesRegistryFeatureDefinition.key,
      objectKey: `originals/${municipalityId}/${enterprisesRegistryFeatureDefinition.key}/${id}.${extension}`,
      originalName,
      mediaType,
      sizeBytes: identity.sizeBytes,
      sha256: deterministicTestObjectSha256(identity),
      state: 'ready' as const,
      downloadUrl: `https://objects.example.test/${id}`,
      imageUrl: mediaType.startsWith('image/')
        ? `https://images.example.test/${id}`
        : null,
    }
  }
  const storedObjects = [
    storedObject(
      ids.mainImageObject,
      'головне-зображення-тестового-підприємства.jpg',
      'image/jpeg',
      'jpg',
      6_000,
    ),
    storedObject(
      ids.galleryObject,
      'галерея-тестового-підприємства.png',
      'image/png',
      'png',
      43_000,
    ),
    storedObject(
      ids.attachmentObject,
      'вигадана-довідка-підприємства.pdf',
      'application/pdf',
      'pdf',
      2_048,
    ),
  ]
  const object = (id: string) => {
    const value = storedObjects.find((candidate) => candidate.id === id)
    if (!value) throw new Error(`Missing Enterprises Registry object ${id}`)
    return {
      id: value.id,
      originalName: value.originalName,
      mediaType: value.mediaType,
      sizeBytes: value.sizeBytes,
      downloadUrl: value.downloadUrl,
      imageUrl: value.imageUrl,
    }
  }
  const activeSector: EnterpriseDictionaryEntry = {
    id: ids.activeSector,
    title: 'Тестова інфраструктура',
    color: '#DE2329',
    isActive: true,
    sortOrder: 10,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const historicalSector: EnterpriseDictionaryEntry = {
    id: ids.historicalSector,
    title: 'Архівна вигадана галузь',
    color: '#6B7280',
    isActive: false,
    sortOrder: 20,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const activeOwnership: EnterpriseOwnershipType = {
    id: ids.activeOwnership,
    title: 'Власність вигаданої громади',
    isActive: true,
    sortOrder: 10,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const historicalOwnership: EnterpriseOwnershipType = {
    id: ids.historicalOwnership,
    title: 'Історична тестова форма',
    isActive: false,
    sortOrder: 20,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const publicPath = `${enterprisesRegistryFeatureDefinition.publicPath}/testove-pidpryiemstvo-${ids.token}`

  return {
    municipalityId,
    sectors: [activeSector, historicalSector],
    ownershipTypes: [activeOwnership, historicalOwnership],
    storedObjects,
    documentLinks: [
      {
        id: ids.documentRelation,
        enterpriseId: ids.activeEnterprise,
        documentId: ids.relatedDocument,
        sortOrder: 0,
        createdAt: timestamp,
      },
    ],
    enterprises: [
      {
        id: ids.activeEnterprise,
        slug: `testove-pidpryiemstvo-${ids.token}`,
        title: `Тестове підприємство · ${municipalityName}`,
        status: 'active',
        publicPath,
        sector: activeSector,
        ownershipType: activeOwnership,
        propertyType: 'communal',
        edrpou: '00000000',
        employeeCount: 17,
        managerName: 'Вигадана керівна посада',
        locality: 'Неіснуюче тестове місто',
        territorialUnitId: ids.territorialUnit,
        latitude: 49.001,
        longitude: 31.001,
        description:
          'Повністю вигадане підприємство для повторюваних тестів DOSVIT.',
        phones: ['+380 00 000 20 00'],
        emails: [`enterprise.${ids.token}@example.test`],
        website: `https://enterprise.${ids.token}.example.test`,
        address: {
          territorialUnitId: ids.territorialUnit,
          locality: 'Неіснуюче тестове місто',
          street: 'вул. Макетна',
          building: '17',
          postcode: '00000',
          latitude: 49.001,
          longitude: 31.001,
        },
        schedule: [
          {
            id: ids.schedule,
            label: 'Понеділок — п’ятниця',
            workingHours: '08:00–17:00',
            breakHours: '12:00–13:00',
            sortOrder: 10,
          },
        ],
        offerings: [
          {
            id: ids.product,
            kind: 'product',
            status: 'active',
            title: 'Тестовий продукт',
            description: 'Не є реальною продукцією.',
            sortOrder: 10,
            createdAt: timestamp,
            updatedAt: timestamp,
          },
          {
            id: ids.service,
            kind: 'service',
            status: 'active',
            title: 'Тестова послуга',
            description: 'Не є реальною послугою.',
            sortOrder: 20,
            createdAt: timestamp,
            updatedAt: timestamp,
          },
        ],
        mainImage: {
          id: ids.mainImageRelation,
          object: object(ids.mainImageObject),
          caption: 'Головне тестове зображення',
          sortOrder: 0,
        },
        gallery: [
          {
            id: ids.galleryRelation,
            object: object(ids.galleryObject),
            caption: 'Вигаданий об’єкт у галереї',
            sortOrder: 10,
          },
        ],
        attachments: [
          {
            id: ids.attachmentRelation,
            object: object(ids.attachmentObject),
            caption: 'Довідка для повторюваного тесту',
            sortOrder: 10,
          },
        ],
        relatedDocumentIds: [ids.relatedDocument],
        relatedDocuments: [],
        createdAt: timestamp,
        updatedAt: timestamp,
        publishedAt: timestamp,
        archivedAt: null,
      },
      {
        id: ids.inactiveEnterprise,
        slug: `neaktyvne-pidpryiemstvo-${ids.token}`,
        title: `Неактивне тестове підприємство · ${municipalityName}`,
        status: 'inactive',
        publicPath: `${enterprisesRegistryFeatureDefinition.publicPath}/neaktyvne-pidpryiemstvo-${ids.token}`,
        sector: historicalSector,
        ownershipType: historicalOwnership,
        propertyType: 'private',
        edrpou: null,
        employeeCount: 3,
        managerName: null,
        locality: 'Неіснуюче тестове селище',
        territorialUnitId: ids.territorialUnit,
        latitude: 49.002,
        longitude: 31.002,
        description: 'Не показується в публічному каталозі.',
        phones: [],
        emails: [],
        website: null,
        address: {
          territorialUnitId: ids.territorialUnit,
          locality: 'Неіснуюче тестове селище',
          street: 'вул. Архівна',
          building: '2',
          postcode: null,
          latitude: 49.002,
          longitude: 31.002,
        },
        schedule: [],
        offerings: [],
        mainImage: null,
        gallery: [],
        attachments: [],
        relatedDocumentIds: [],
        relatedDocuments: [],
        createdAt: timestamp,
        updatedAt: timestamp,
        publishedAt: null,
        archivedAt: null,
      },
    ],
    seededAuditEventId: ids.seedAuditEvent,
  }
}
