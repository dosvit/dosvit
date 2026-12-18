import { createHash } from 'node:crypto'

import { checksumJson } from '../../canonical-json'
import type { EnterprisesRegistryTransformDecisions } from '../../enterprises-registry/enterprises-registry-decisions'
import {
  createEnterprisesRegistryManifest,
  type EnterprisesRegistryManifestInput,
} from '../../enterprises-registry/enterprises-registry-migration'
import {
  createEnterprisesRegistrySourceCounts,
  type EnterprisesRegistrySourceExport,
  enterprisesRegistryExpectedBusinessTables,
  enterprisesRegistryServingSchemaFingerprint,
  enterprisesRegistryServingSchemaInventory,
  parseEnterprisesRegistrySourceExport,
} from '../../enterprises-registry/enterprises-registry-source'
import {
  enterprisesRegistryServingCommit,
  enterprisesRegistryServingDatamodelBlobs,
  enterprisesRegistryServingDatamodelTree,
  enterprisesRegistryServingRootTree,
  enterprisesRegistryServingVersion,
} from '../../enterprises-registry/enterprises-registry-version'
import type { JsonValue } from '../../migration-model'

const municipalityId = '00000000-0000-4000-8000-000000000801'
const territorialUnitId = '80000000-0000-4000-8000-000000000001'
const documentId = '80000000-0000-4000-8000-000000000002'
const capturedAt = '2026-04-20T12:00:00.000Z'

const pngBytes = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  ),
)
const pdfBytes = new TextEncoder().encode(
  '%PDF-1.4\n% Fictional Enterprises Registry fixture\n%%EOF\n',
)
const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex')

const fixtureObjects = {
  'fictional/enterprise-main.png': pngBytes,
  'fictional/enterprise-gallery.png': pngBytes,
  'fictional/enterprise-attachment.pdf': pdfBytes,
} as const

const objectEvidence = (
  objectKey: keyof typeof fixtureObjects,
  mediaType: string,
  imageVerified: boolean,
) => ({
  storageArea: 'fictional-enterprises-registry',
  objectKey,
  byteSize: fixtureObjects[objectKey].byteLength,
  sha256: sha256(fixtureObjects[objectKey]),
  mediaType,
  imageVerified,
})

const records: EnterprisesRegistrySourceExport['records'] = {
  branches: [
    {
      id: 'branch-active',
      color: '#1D4ED8',
      display: 'ACTIVE',
      createdAt: '2024-01-01T08:00:00.000Z',
      updatedAt: '2024-02-01T08:00:00.000Z',
    },
    {
      id: 'branch-historical',
      color: '#64748B',
      display: 'INACTIVE',
      createdAt: '2024-01-02T08:00:00.000Z',
      updatedAt: '2024-02-02T08:00:00.000Z',
    },
  ],
  branchTranslations: [
    {
      id: 'branch-active-uk',
      ownerId: 'branch-active',
      lang: 'uk',
      title: 'Вигадана інфраструктура',
      createdAt: '2024-01-01T08:00:00.000Z',
      updatedAt: '2024-02-01T08:00:00.000Z',
    },
    {
      id: 'branch-historical-uk',
      ownerId: 'branch-historical',
      lang: 'uk',
      title: 'Історична тестова галузь',
      createdAt: '2024-01-02T08:00:00.000Z',
      updatedAt: '2024-02-02T08:00:00.000Z',
    },
  ],
  ownershipTypes: [
    {
      id: 'ownership-active',
      display: 'ACTIVE',
      createdAt: '2024-01-03T08:00:00.000Z',
      updatedAt: '2024-02-03T08:00:00.000Z',
    },
    {
      id: 'ownership-historical',
      display: 'INACTIVE',
      createdAt: '2024-01-04T08:00:00.000Z',
      updatedAt: '2024-02-04T08:00:00.000Z',
    },
  ],
  ownershipTypeTranslations: [
    {
      id: 'ownership-active-uk',
      ownerId: 'ownership-active',
      lang: 'uk',
      title: 'Власність вигаданої громади',
      createdAt: '2024-01-03T08:00:00.000Z',
      updatedAt: '2024-02-03T08:00:00.000Z',
    },
    {
      id: 'ownership-historical-uk',
      ownerId: 'ownership-historical',
      lang: 'uk',
      title: 'Історична тестова власність',
      createdAt: '2024-01-04T08:00:00.000Z',
      updatedAt: '2024-02-04T08:00:00.000Z',
    },
  ],
  addresses: [
    {
      id: 'address-active',
      latitude: '49.123456',
      longitude: '31.123456',
      postcode: '00001',
      country: 'Україна',
      countryCode: 'ua',
      city: 'Неіснуюче тестове місто',
      state: 'Тестова область',
      district: null,
      street: 'вул. Макетна',
      building: '17',
      apartment: null,
      createdAt: '2024-01-05T08:00:00.000Z',
      updatedAt: '2024-02-05T08:00:00.000Z',
    },
    {
      id: 'address-inactive',
      latitude: '49.223456',
      longitude: '31.223456',
      postcode: null,
      country: 'Україна',
      countryCode: 'ua',
      city: 'Неіснуюче тестове селище',
      state: 'Тестова область',
      district: null,
      street: 'вул. Архівна',
      building: '2',
      apartment: null,
      createdAt: '2024-01-06T08:00:00.000Z',
      updatedAt: '2024-02-06T08:00:00.000Z',
    },
  ],
  enterprises: [
    {
      id: 'enterprise-active',
      slug: 'vyhadane-pidpryiemstvo',
      status: 'ACTIVE',
      branchId: 'branch-active',
      employees: 17,
      phones: ['+380 00 000 20 00'],
      emails: ['registry@example.test'],
      site: 'https://registry.example.test',
      edrpou: '00000000',
      propertyType: 'COMMUNAL',
      ownTypeId: 'ownership-active',
      cityId: 'legacy-city-801',
      addressId: 'address-active',
      photoFileId: 'file-main',
      documentTempIds: ['legacy-document-801'],
      createdAt: '2024-01-07T08:00:00.000Z',
      updatedAt: '2024-03-07T08:00:00.000Z',
    },
    {
      id: 'enterprise-inactive',
      slug: 'neaktyvne-vyhadane-pidpryiemstvo',
      status: 'INACTIVE',
      branchId: 'branch-historical',
      employees: 3,
      phones: [],
      emails: [],
      site: null,
      edrpou: null,
      propertyType: 'PRIVATE',
      ownTypeId: 'ownership-historical',
      cityId: 'legacy-city-801',
      addressId: 'address-inactive',
      photoFileId: null,
      documentTempIds: [],
      createdAt: '2024-01-08T08:00:00.000Z',
      updatedAt: '2024-03-08T08:00:00.000Z',
    },
  ],
  enterpriseTranslations: [
    {
      id: 'enterprise-active-uk',
      enterpriseId: 'enterprise-active',
      lang: 'uk',
      title: 'Повністю вигадане підприємство',
      manager: 'Вигадана керівниця',
      description: '<p>Тільки тестові дані.</p>',
      createdAt: '2024-01-07T08:00:00.000Z',
      updatedAt: '2024-03-07T08:00:00.000Z',
    },
    {
      id: 'enterprise-inactive-uk',
      enterpriseId: 'enterprise-inactive',
      lang: 'uk',
      title: 'Неактивне вигадане підприємство',
      manager: null,
      description: '',
      createdAt: '2024-01-08T08:00:00.000Z',
      updatedAt: '2024-03-08T08:00:00.000Z',
    },
  ],
  schedules: [
    {
      id: 'schedule-active',
      enterpriseId: 'enterprise-active',
      dayOfWeek: 'MONDAY',
      workingDays: 'Понеділок — п’ятниця',
      workingTime: ['08:00–17:00', '12:00–13:00'],
      createdAt: '2024-01-09T08:00:00.000Z',
      updatedAt: '2024-02-09T08:00:00.000Z',
    },
  ],
  products: [
    {
      id: 'product-active',
      enterpriseId: 'enterprise-active',
      type: 'PRODUCT',
      status: 'ACTIVE',
      createdAt: '2024-01-10T08:00:00.000Z',
      updatedAt: '2024-02-10T08:00:00.000Z',
    },
    {
      id: 'service-active',
      enterpriseId: 'enterprise-active',
      type: 'SERVICE',
      status: 'ACTIVE',
      createdAt: '2024-01-11T08:00:00.000Z',
      updatedAt: '2024-02-11T08:00:00.000Z',
    },
  ],
  productTranslations: [
    {
      id: 'product-active-uk',
      productId: 'product-active',
      lang: 'uk',
      title: 'Тестовий продукт',
      description: 'Не є реальною продукцією.',
      createdAt: '2024-01-10T08:00:00.000Z',
      updatedAt: '2024-02-10T08:00:00.000Z',
    },
    {
      id: 'service-active-uk',
      productId: 'service-active',
      lang: 'uk',
      title: 'Тестова послуга',
      description: 'Не є реальною послугою.',
      createdAt: '2024-01-11T08:00:00.000Z',
      updatedAt: '2024-02-11T08:00:00.000Z',
    },
  ],
  files: [
    {
      id: 'file-main',
      path: '/fictional/enterprise-main.png',
      filename: 'enterprise-main.png',
      mimetype: 'image/png',
      encoding: '7bit',
      legacySize: pngBytes.byteLength,
      sourceObject: objectEvidence(
        'fictional/enterprise-main.png',
        'image/png',
        true,
      ),
      createdAt: '2024-01-12T08:00:00.000Z',
      updatedAt: '2024-02-12T08:00:00.000Z',
    },
    {
      id: 'file-gallery',
      path: '/fictional/enterprise-gallery.png',
      filename: 'enterprise-gallery.png',
      mimetype: 'image/png',
      encoding: '7bit',
      legacySize: pngBytes.byteLength,
      sourceObject: objectEvidence(
        'fictional/enterprise-gallery.png',
        'image/png',
        true,
      ),
      createdAt: '2024-01-13T08:00:00.000Z',
      updatedAt: '2024-02-13T08:00:00.000Z',
    },
    {
      id: 'file-attachment',
      path: '/fictional/enterprise-attachment.pdf',
      filename: 'enterprise-attachment.pdf',
      mimetype: 'application/pdf',
      encoding: '7bit',
      legacySize: pdfBytes.byteLength,
      sourceObject: objectEvidence(
        'fictional/enterprise-attachment.pdf',
        'application/pdf',
        false,
      ),
      createdAt: '2024-01-14T08:00:00.000Z',
      updatedAt: '2024-02-14T08:00:00.000Z',
    },
  ],
  attachments: [
    {
      id: 'attachment-active',
      enterpriseId: 'enterprise-active',
      fileId: 'file-attachment',
      createdAt: '2024-01-14T08:00:00.000Z',
      updatedAt: '2024-02-14T08:00:00.000Z',
    },
  ],
  galleryItems: [
    {
      id: 'gallery-active',
      enterpriseId: 'enterprise-active',
      fileId: 'file-gallery',
      createdAt: '2024-01-13T08:00:00.000Z',
      updatedAt: '2024-02-13T08:00:00.000Z',
    },
  ],
  galleryTranslations: [
    {
      id: 'gallery-active-uk',
      galleryItemId: 'gallery-active',
      lang: 'uk',
      description: 'Вигадане зображення',
      createdAt: '2024-01-13T08:00:00.000Z',
      updatedAt: '2024-02-13T08:00:00.000Z',
    },
  ],
  documentMirrors: [
    {
      id: 'mirror-document-801',
      documentId: 'legacy-document-801',
      createdAt: '2024-01-15T08:00:00.000Z',
      updatedAt: '2024-02-15T08:00:00.000Z',
    },
  ],
  documentEdges: [
    {
      enterpriseId: 'enterprise-active',
      documentMirrorId: 'mirror-document-801',
    },
  ],
}

const objectInventory = records.files
  .filter(({ sourceObject }) => sourceObject !== null)
  .map(({ id, sourceObject }) => ({ id, sourceObject }))

export const createFictionalEnterprisesRegistryFixture = (
  featureAssignment: 'active' | 'inactive' = 'active',
) => {
  const sourceObject: EnterprisesRegistrySourceExport = {
    manifest: {
      format: 'dosvit-enterprises-registry-export/v1',
      snapshotKind: 'full',
      municipalityId,
      featureAssignment,
      coreAssignment: {
        assignmentId: featureAssignment === 'active' ? 11801 : 11802,
        applicationVersionId: 1197,
        slug: 'enterprises-registry',
        status: featureAssignment,
        favorite: true,
        migrateFromAssignmentId: 11701,
        createdAt: '2021-09-24T13:00:00.000Z',
        updatedAt: '2021-09-24T14:00:00.000Z',
      },
      sourceDatabase: `fictional-enterprises-registry-${featureAssignment}`,
      sourceVersion: enterprisesRegistryServingVersion,
      sourceCommit: enterprisesRegistryServingCommit,
      sourceRootTree: enterprisesRegistryServingRootTree,
      capturedAt,
      sourceTimezone: 'Europe/Kyiv',
      timestampPolicy: 'mysql-local-converted-to-offset-instants',
      datamodelTreeFingerprint: enterprisesRegistryServingDatamodelTree,
      datamodelBlobFingerprints: enterprisesRegistryServingDatamodelBlobs,
      schemaInventoryFingerprint: enterprisesRegistryServingSchemaFingerprint,
      businessTableNames: [...enterprisesRegistryExpectedBusinessTables],
      unexpectedBusinessTables: [],
      abandonedPrefixedTables: [],
      v2ResidueTables: [],
      relationAnomalies: [],
      scalarListAnomalies: [],
      snapshotAnomalies: [],
      sourceCounts: createEnterprisesRegistrySourceCounts(records),
      recordsChecksum: checksumJson(records as unknown as JsonValue),
      objectsChecksum: checksumJson(objectInventory as unknown as JsonValue),
    },
    schemaInventory: enterprisesRegistryServingSchemaInventory,
    records,
  }
  const rawExport = JSON.stringify(sourceObject)
  const source = parseEnterprisesRegistrySourceExport(rawExport)
  const decisions: EnterprisesRegistryTransformDecisions = {
    format: 'dosvit-enterprises-registry-decisions/v1',
    municipalityId,
    sourceDatabase: sourceObject.manifest.sourceDatabase,
    sourceVersion: enterprisesRegistryServingVersion,
    sourceExportChecksum: source.rawChecksum,
    review: {
      reviewId: `fictional-enterprises-registry-${featureAssignment}-review`,
      reviewedAt: capturedAt,
      reviewer: 'fictional-test-reviewer',
    },
    territorialUnitMappings: [
      { legacyId: 'legacy-city-801', targetId: territorialUnitId },
    ],
    documentMappings: [
      { legacyId: 'legacy-document-801', targetId: documentId },
    ],
  }
  const manifestInput: EnterprisesRegistryManifestInput = {
    municipalityId,
    municipalityKey: 'fictional-enterprises-registry',
    sourceDatabase: sourceObject.manifest.sourceDatabase,
    sourceVersion: enterprisesRegistryServingVersion,
    exportChecksum: source.rawChecksum,
    batchSize: 4,
  }
  return {
    rawExport,
    source,
    decisions,
    manifest: createEnterprisesRegistryManifest(manifestInput),
    objectBytes: new Map<string, Uint8Array>(
      Object.entries(fixtureObjects).map(([key, bytes]) => [
        key,
        bytes.slice(),
      ]),
    ),
    ids: { municipalityId, territorialUnitId, documentId },
  }
}
