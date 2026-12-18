import type { AppealsTransformDecisions } from '../../src/appeals/appeals-decisions'
import {
  appealsServingSchemaFingerprint,
  appealsServingTableNames,
} from '../../src/appeals/appeals-schema-inventory'
import type { AppealsSourceRecords } from '../../src/appeals/appeals-source'
import {
  checksumAppealsSourceObjects,
  checksumAppealsSourceRecords,
  expectedAppealsSourceCounts,
} from '../../src/appeals/appeals-source'
import type { AppealsSourceExport } from '../../src/appeals/appeals-source-schema'
import type { AppealsSourceVersion } from '../../src/appeals/appeals-version'

const timestamp = (day: number, hour = 0): string =>
  `2024-02-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00.000Z`

const baseSettings = (suffix: string, documentsTag: string | null) => ({
  settings: [
    {
      id: `settings-${suffix}`,
      documentsTag,
      restrictionsId: `restrictions-${suffix}`,
      createdAt: timestamp(1),
      updatedAt: timestamp(1),
    },
  ],
  restrictions: [
    {
      id: `restrictions-${suffix}`,
      settingsId: `settings-${suffix}`,
      addressRequirementsId: `address-requirements-${suffix}`,
      userDataRestrictionsId: `user-data-restrictions-${suffix}`,
      createdAt: timestamp(1),
      updatedAt: timestamp(1),
    },
  ],
  addressRequirements: [
    {
      id: `address-requirements-${suffix}`,
      appealsRestrictionsId: `restrictions-${suffix}`,
      appliesTo: suffix === '24' ? ('NONE' as const) : ('ANY' as const),
      lat: false,
      lon: false,
      postcode: false,
      country: false,
      countryCode: false,
      city: true,
      state: false,
      district: false,
      street: true,
      building: true,
      apartment: false,
      createdAt: timestamp(1),
      updatedAt: timestamp(1),
    },
  ],
  userDataRestrictions: [
    {
      id: `user-data-restrictions-${suffix}`,
      appealsRestrictionsId: `restrictions-${suffix}`,
      birth: false,
      phone: true,
      email: true,
      createdAt: timestamp(1),
      updatedAt: timestamp(1),
    },
  ],
})

const policy = (name: string) => ({
  contentHtml: `<p>Fictional Appeals ${name} policy.</p>`,
  version: 'fictional-v1',
  effectiveAt: timestamp(1),
})

const decisionsBase = (version: AppealsSourceVersion, suffix: string) => ({
  format: 'dosvit-appeals-decisions/v1' as const,
  sourceVersion: version,
  selectedSettingsId: `settings-${suffix}`,
  rules: policy(`${suffix} rules`),
  terms: policy(`${suffix} terms`),
  profilePolicy: {
    requireSocialStatus: false,
    requirePreferentialCategory: false,
  },
  reminderAfterHours: 48,
  attachmentOrderPolicy: 'created-at-then-id' as const,
  numberSequence: Number(suffix) * 100,
  workflowRevision: 1,
  unknownHistoryActor: {
    targetActorId: `f0000000-0000-4000-8000-0000000000${suffix}`,
    displayName: 'Fictional imported-history actor',
  },
})

const beta20Records: AppealsSourceRecords = {
  ...baseSettings('20', 'documents-tag-20'),
  topics: [
    {
      id: 'topic-20',
      name: 'fictional-topic-20',
      color: '#336699',
      createdAt: timestamp(2),
      updatedAt: timestamp(2),
    },
  ],
  topicTranslations: [
    {
      id: 'topic-translation-20',
      topicId: 'topic-20',
      lang: 'uk',
      label: 'Вигаданий благоустрій',
      createdAt: timestamp(2),
      updatedAt: timestamp(2),
    },
  ],
  statuses: [
    {
      id: 'status-submitted-20',
      name: 'on-moderation',
      color: '#666666',
      isHidden: true,
      isDefault: true,
      createdAt: timestamp(2),
      updatedAt: timestamp(2),
    },
    {
      id: 'status-done-20',
      name: 'done',
      color: '#228844',
      isHidden: null,
      isDefault: false,
      createdAt: timestamp(3),
      updatedAt: timestamp(3),
    },
  ],
  statusTranslations: [
    {
      id: 'status-translation-submitted-20',
      statusId: 'status-submitted-20',
      lang: 'uk',
      label: 'На модерації',
      createdAt: timestamp(2),
      updatedAt: timestamp(2),
    },
    {
      id: 'status-translation-done-20',
      statusId: 'status-done-20',
      lang: 'uk',
      label: 'Виконано',
      createdAt: timestamp(3),
      updatedAt: timestamp(3),
    },
  ],
  users: [
    {
      entityId: 'user-entity-20',
      externalId: 'user-external-20',
      createdAt: timestamp(4),
      updatedAt: timestamp(4),
    },
  ],
  actorMappings: [
    {
      userEntityId: 'user-entity-20',
      externalId: 'user-external-20',
      targetActorId: '20000000-0000-4000-8000-000000000001',
      displayName: 'Fictional Citizen Twenty',
      email: 'citizen20@fictional.test',
      phone: '+380000000020',
    },
  ],
  appeals: [
    {
      id: 'appeal-20',
      userEntityId: 'user-entity-20',
      userTemp: 'user-external-20',
      source: 'CLIENT',
      type: 'PROPOSAL',
      public: true,
      no: 'FICT-20-0001',
      topicId: 'topic-20',
      statusId: 'status-done-20',
      responsibleType: 'EnterprisesRegistryEnterprise',
      responsible: 'responsible-20',
      responseBody: '<p>Fictional beta20 response.</p>',
      body: '<p>Fictional beta20 Appeal body.</p>',
      addressId: 'address-20',
      photoFileId: 'file-cover-20',
      galleryAttachmentIds: [
        'attachment-gallery-b-20',
        'attachment-gallery-a-20',
      ],
      attachmentIds: [],
      videoAttachmentIds: [],
      createdAt: timestamp(10),
      updatedAt: timestamp(12),
    },
  ],
  addresses: [
    {
      id: 'address-20',
      lat: 47.444606,
      lon: 31.545425,
      postcode: '00020',
      country: 'Fictionland',
      countryCode: 'UA',
      city: 'Fictional City Twenty',
      cityId: null,
      state: 'Fictional Region',
      district: null,
      street: 'Imaginary Street',
      building: '20',
      apartment: null,
      createdAt: timestamp(10),
      updatedAt: timestamp(10),
    },
  ],
  histories: [
    {
      id: 'history-submitted-20',
      appealId: 'appeal-20',
      statusId: 'status-submitted-20',
      createdAt: timestamp(10),
      updatedAt: timestamp(10),
    },
    {
      id: 'history-done-20',
      appealId: 'appeal-20',
      statusId: 'status-done-20',
      createdAt: timestamp(12),
      updatedAt: timestamp(12),
    },
  ],
  files: [
    {
      id: 'file-cover-20',
      path: '/fictional/appeals/20/cover.jpg',
      filename: 'fictional-cover-20.jpg',
      mimetype: 'image/jpeg',
      encoding: '7bit',
      legacySize: 39,
      sourceObject: {
        storageArea: 'fictional-appeals-beta20',
        objectKey: 'cover.jpg',
        byteSize: 39,
        sha256:
          '616c52f8741f72565dc8df31740ea88f86d29d317fdb51427bd96b90c27bbfd2',
      },
      createdAt: timestamp(8),
      updatedAt: timestamp(8),
    },
    {
      id: 'file-gallery-a-20',
      path: '/fictional/appeals/20/gallery-a.png',
      filename: 'fictional-gallery-a-20.png',
      mimetype: 'image/png',
      encoding: '7bit',
      legacySize: 43,
      sourceObject: {
        storageArea: 'fictional-appeals-beta20',
        objectKey: 'gallery-a.png',
        byteSize: 43,
        sha256:
          'e7c7e1be11578afa129c31169b2aeca4789527a61dc0fb1110a46431bc790797',
      },
      createdAt: timestamp(8, 1),
      updatedAt: timestamp(8, 1),
    },
    {
      id: 'file-gallery-b-20',
      path: '/fictional/appeals/20/gallery-b.jpg',
      filename: 'fictional-gallery-b-20.jpg',
      mimetype: 'image/jpeg',
      encoding: '7bit',
      legacySize: 43,
      sourceObject: {
        storageArea: 'fictional-appeals-beta20',
        objectKey: 'gallery-b.jpg',
        byteSize: 43,
        sha256:
          'bb5ae6438c385e0fb86b723c6dea742e0c26d2d8266219b911c14add8f2824ea',
      },
      createdAt: timestamp(8, 2),
      updatedAt: timestamp(8, 2),
    },
  ],
  attachments: [
    {
      id: 'attachment-gallery-a-20',
      title: 'Fictional gallery A',
      fileId: 'file-gallery-a-20',
      createdAt: timestamp(9, 1),
      updatedAt: timestamp(9, 1),
    },
    {
      id: 'attachment-gallery-b-20',
      title: 'Fictional gallery B',
      fileId: 'file-gallery-b-20',
      createdAt: timestamp(9, 2),
      updatedAt: timestamp(9, 2),
    },
  ],
  responsibilityMappings: [
    {
      legacyId: 'responsible-20',
      legacyType: 'EnterprisesRegistryEnterprise',
      kind: 'enterprise',
      targetId: '20000000-0000-4000-8000-000000000020',
      title: 'Fictional Enterprise Twenty',
      publicPath: '/fictional-enterprises/twenty',
      isHistorical: true,
    },
  ],
  relatedDocumentMappings: [
    {
      legacyTagId: 'documents-tag-20',
      targetId: '20000000-0000-4000-8000-000000000099',
    },
  ],
}

const beta21Records: AppealsSourceRecords = {
  ...baseSettings('21', 'documents-tag-21'),
  topics: [
    {
      id: 'topic-21',
      name: 'fictional-topic-21',
      color: null,
      createdAt: timestamp(2),
      updatedAt: timestamp(2),
    },
  ],
  topicTranslations: [
    {
      id: 'topic-translation-21',
      topicId: 'topic-21',
      lang: 'uk',
      label: 'Вигаданий транспорт',
      createdAt: timestamp(2),
      updatedAt: timestamp(2),
    },
  ],
  statuses: [
    {
      id: 'status-submitted-21',
      name: 'on-moderation',
      color: '#777777',
      isHidden: true,
      isDefault: true,
      createdAt: timestamp(2),
      updatedAt: timestamp(2),
    },
    {
      id: 'status-resolved-21',
      name: 'done',
      color: '#227744',
      isHidden: null,
      isDefault: false,
      createdAt: timestamp(3),
      updatedAt: timestamp(3),
    },
  ],
  statusTranslations: [
    {
      id: 'status-translation-submitted-21',
      statusId: 'status-submitted-21',
      lang: 'uk',
      label: 'Зареєстровано',
      createdAt: timestamp(2),
      updatedAt: timestamp(2),
    },
    {
      id: 'status-translation-resolved-21',
      statusId: 'status-resolved-21',
      lang: 'uk',
      label: 'Вирішено',
      createdAt: timestamp(3),
      updatedAt: timestamp(3),
    },
  ],
  users: [
    {
      entityId: 'user-entity-21',
      externalId: 'user-external-21',
      createdAt: timestamp(4),
      updatedAt: timestamp(4),
    },
    {
      entityId: 'admin-entity-21',
      externalId: 'admin-external-21',
      createdAt: timestamp(4),
      updatedAt: timestamp(4),
    },
  ],
  actorMappings: [
    {
      userEntityId: 'user-entity-21',
      externalId: 'user-external-21',
      targetActorId: '21000000-0000-4000-8000-000000000001',
      displayName: 'Fictional Citizen Twenty One',
      email: 'citizen21@fictional.test',
      phone: null,
    },
    {
      userEntityId: 'admin-entity-21',
      externalId: 'admin-external-21',
      targetActorId: '21000000-0000-4000-8000-000000000002',
      displayName: 'Fictional Manager Twenty One',
      email: 'manager21@fictional.test',
      phone: null,
    },
  ],
  appeals: [
    {
      id: 'appeal-21',
      userEntityId: 'user-entity-21',
      userTemp: 'user-external-21',
      source: 'ADMIN',
      type: 'COMPLIANT',
      public: true,
      no: 'FICT-21-0001',
      topicId: 'topic-21',
      statusId: 'status-resolved-21',
      responsibleType: 'CommunityStructureUnit',
      responsible: 'responsible-21',
      responseBody: '<p>Fictional beta21 response.</p>',
      body: '<p>Fictional beta21 complaint body.</p>',
      addressId: 'address-21',
      photoFileId: null,
      galleryAttachmentIds: [],
      attachmentIds: ['attachment-document-21'],
      videoAttachmentIds: ['attachment-video-21'],
      createdAt: timestamp(10),
      updatedAt: timestamp(12),
    },
  ],
  addresses: [
    {
      id: 'address-21',
      lat: 50.45,
      lon: 30.52,
      postcode: '00021',
      country: 'Fictionland',
      countryCode: 'UA',
      city: 'Fictional City Twenty One',
      cityId: null,
      state: 'Fictional Region',
      district: null,
      street: 'Imaginary Avenue',
      building: '21',
      apartment: null,
      createdAt: timestamp(10),
      updatedAt: timestamp(10),
    },
  ],
  histories: [
    {
      id: 'history-submitted-21',
      appealId: 'appeal-21',
      statusId: 'status-submitted-21',
      createdAt: timestamp(10),
      updatedAt: timestamp(10),
    },
    {
      id: 'history-resolved-21',
      appealId: 'appeal-21',
      statusId: 'status-resolved-21',
      createdAt: timestamp(12),
      updatedAt: timestamp(12),
    },
  ],
  files: [
    {
      id: 'file-video-21',
      path: '/fictional/appeals/21/video.mp4',
      filename: 'fictional-video-21.mp4',
      mimetype: 'video/mp4',
      encoding: '7bit',
      legacySize: 39,
      sourceObject: {
        storageArea: 'fictional-appeals-beta21',
        objectKey: 'video.mp4',
        byteSize: 39,
        sha256:
          '9b930f845e06545f5c2406811d96031284459c11537db7b5ac71c1c747c7fabf',
      },
      createdAt: timestamp(8),
      updatedAt: timestamp(8),
    },
    {
      id: 'file-document-21',
      path: '/fictional/appeals/21/document.pdf',
      filename: 'fictional-document-21.pdf',
      mimetype: 'application/pdf',
      encoding: '7bit',
      legacySize: 42,
      sourceObject: {
        storageArea: 'fictional-appeals-beta21',
        objectKey: 'document.pdf',
        byteSize: 42,
        sha256:
          '2576b2aed93a6ba760da496c72afa181dd336abd4dee895b573193200cb988fc',
      },
      createdAt: timestamp(8, 1),
      updatedAt: timestamp(8, 1),
    },
  ],
  attachments: [
    {
      id: 'attachment-video-21',
      title: 'Fictional video',
      fileId: 'file-video-21',
      createdAt: timestamp(9),
      updatedAt: timestamp(9),
    },
    {
      id: 'attachment-document-21',
      title: 'Fictional document',
      fileId: 'file-document-21',
      createdAt: timestamp(9, 1),
      updatedAt: timestamp(9, 1),
    },
  ],
  responsibilityMappings: [
    {
      legacyId: 'responsible-21',
      legacyType: 'CommunityStructureUnit',
      kind: 'community-structure-unit',
      targetId: '21000000-0000-4000-8000-000000000021',
      title: 'Fictional Community Unit Twenty One',
      publicPath: '/fictional-structure/twenty-one',
      isHistorical: false,
    },
  ],
  relatedDocumentMappings: [
    {
      legacyTagId: 'documents-tag-21',
      targetId: '21000000-0000-4000-8000-000000000099',
    },
  ],
}

const beta24Records: AppealsSourceRecords = {
  ...baseSettings('24', null),
  topics: [
    {
      id: 'topic-24',
      name: 'fictional-topic-24',
      color: '#335577',
      createdAt: timestamp(2),
      updatedAt: timestamp(2),
    },
  ],
  topicTranslations: [
    {
      id: 'topic-translation-24',
      topicId: 'topic-24',
      lang: 'uk',
      label: 'Вигадана приватна тема',
      createdAt: timestamp(2),
      updatedAt: timestamp(2),
    },
  ],
  statuses: [
    {
      id: 'status-submitted-24',
      name: 'on-moderation',
      color: '#555555',
      isHidden: true,
      isDefault: true,
      createdAt: timestamp(2),
      updatedAt: timestamp(2),
    },
  ],
  statusTranslations: [
    {
      id: 'status-translation-submitted-24',
      statusId: 'status-submitted-24',
      lang: 'uk',
      label: 'Прийнято',
      createdAt: timestamp(2),
      updatedAt: timestamp(2),
    },
  ],
  users: [
    {
      entityId: 'user-entity-24',
      externalId: 'user-external-24',
      createdAt: timestamp(4),
      updatedAt: timestamp(4),
    },
  ],
  actorMappings: [
    {
      userEntityId: 'user-entity-24',
      externalId: 'user-external-24',
      targetActorId: '24000000-0000-4000-8000-000000000001',
      displayName: 'Fictional Citizen Twenty Four',
      email: null,
      phone: null,
    },
  ],
  appeals: [
    {
      id: 'appeal-24',
      userEntityId: 'user-entity-24',
      userTemp: 'user-external-24',
      source: 'CLIENT',
      type: 'APPLICATION',
      public: false,
      no: 'FICT-24-0001',
      topicId: 'topic-24',
      statusId: 'status-submitted-24',
      responsibleType: null,
      responsible: null,
      responseBody: null,
      body: '<p>Fictional disabled beta24 Appeal body.</p>',
      addressId: null,
      photoFileId: null,
      galleryAttachmentIds: [],
      attachmentIds: [],
      videoAttachmentIds: [],
      createdAt: timestamp(10),
      updatedAt: timestamp(10),
    },
  ],
  addresses: [],
  histories: [
    {
      id: 'history-submitted-24',
      appealId: 'appeal-24',
      statusId: 'status-submitted-24',
      createdAt: timestamp(10),
      updatedAt: timestamp(10),
    },
  ],
  files: [],
  attachments: [],
  responsibilityMappings: [],
  relatedDocumentMappings: [],
}

const beta20Decisions: AppealsTransformDecisions = {
  ...decisionsBase('0.1.1-beta.20', '20'),
  topicMappings: [
    { topicId: 'topic-20', code: 'fictional-topic-20', isActive: true },
  ],
  statusMappings: [
    {
      statusId: 'status-submitted-20',
      code: 'submitted-20',
      behavior: 'submitted',
      isPublic: false,
      isInitial: true,
      isTerminal: false,
      isActive: true,
    },
    {
      statusId: 'status-done-20',
      code: 'done-20',
      behavior: 'resolved',
      isPublic: true,
      isInitial: false,
      isTerminal: true,
      isActive: true,
    },
  ],
  transitions: [
    {
      fromStatusId: 'status-submitted-20',
      toStatusId: 'status-done-20',
      requiresResponse: true,
      requiresResponsible: true,
      isActive: true,
    },
  ],
  adminSubmitters: [],
}

const beta21Decisions: AppealsTransformDecisions = {
  ...decisionsBase('0.1.1-beta.21', '21'),
  topicMappings: [
    { topicId: 'topic-21', code: 'fictional-topic-21', isActive: true },
  ],
  statusMappings: [
    {
      statusId: 'status-submitted-21',
      code: 'submitted-21',
      behavior: 'submitted',
      isPublic: false,
      isInitial: true,
      isTerminal: false,
      isActive: true,
    },
    {
      statusId: 'status-resolved-21',
      code: 'resolved-21',
      behavior: 'resolved',
      isPublic: true,
      isInitial: false,
      isTerminal: true,
      isActive: true,
    },
  ],
  transitions: [
    {
      fromStatusId: 'status-submitted-21',
      toStatusId: 'status-resolved-21',
      requiresResponse: true,
      requiresResponsible: true,
      isActive: true,
    },
  ],
  adminSubmitters: [
    {
      appealId: 'appeal-21',
      targetActorId: '21000000-0000-4000-8000-000000000002',
    },
  ],
}

const beta24Decisions: AppealsTransformDecisions = {
  ...decisionsBase('0.1.1-beta.24', '24'),
  topicMappings: [
    { topicId: 'topic-24', code: 'fictional-topic-24', isActive: true },
  ],
  statusMappings: [
    {
      statusId: 'status-submitted-24',
      code: 'submitted-24',
      behavior: 'submitted',
      isPublic: false,
      isInitial: true,
      isTerminal: false,
      isActive: true,
    },
  ],
  transitions: [],
  adminSubmitters: [],
}

type FixtureInput = {
  readonly version: AppealsSourceVersion
  readonly municipalityId: string
  readonly sourceDatabase: string
  readonly featureAssignment: 'active' | 'inactive'
  readonly auditSnapshotFormat: 'basic' | 'file-snapshot'
  readonly rolloutHistory: AppealsSourceExport['manifest']['rolloutHistory']
  readonly records: AppealsSourceRecords
  readonly decisions: AppealsTransformDecisions
}

const fixture = (input: FixtureInput) => {
  const source: AppealsSourceExport = {
    manifest: {
      format: 'dosvit-appeals-export/v1',
      snapshotKind: 'full',
      municipalityId: input.municipalityId,
      featureAssignment: input.featureAssignment,
      sourceDatabase: input.sourceDatabase,
      sourceVersion: input.version,
      capturedAt: '2024-03-01T00:00:00.000Z',
      sourceTimezone: 'Europe/Kyiv',
      schemaFingerprint: appealsServingSchemaFingerprint,
      tableNames: appealsServingTableNames,
      abandonedPrefixedTables: [],
      auditSnapshotFormat: input.auditSnapshotFormat,
      rolloutHistory: input.rolloutHistory,
      sourceCounts: expectedAppealsSourceCounts(input.records),
      recordsChecksum: checksumAppealsSourceRecords(input.records),
      objectsChecksum: checksumAppealsSourceObjects(input.records),
    },
    records: input.records,
  }
  return Object.freeze({
    version: input.version,
    rawExport: `${JSON.stringify(source, null, 2)}\n`,
    rawDecisions: `${JSON.stringify(input.decisions, null, 2)}\n`,
  })
}

export const fictionalAppealsFixtures = Object.freeze([
  fixture({
    version: '0.1.1-beta.20',
    municipalityId: '20000000-0000-4000-8000-000000000020',
    sourceDatabase: 'fictional_appeals_beta20',
    featureAssignment: 'active',
    auditSnapshotFormat: 'basic',
    rolloutHistory: [],
    records: beta20Records,
    decisions: beta20Decisions,
  }),
  fixture({
    version: '0.1.1-beta.21',
    municipalityId: '21000000-0000-4000-8000-000000000021',
    sourceDatabase: 'fictional_appeals_beta21',
    featureAssignment: 'active',
    auditSnapshotFormat: 'file-snapshot',
    rolloutHistory: [],
    records: beta21Records,
    decisions: beta21Decisions,
  }),
  fixture({
    version: '0.1.1-beta.24',
    municipalityId: '24000000-0000-4000-8000-000000000024',
    sourceDatabase: 'fictional_appeals_beta24',
    featureAssignment: 'inactive',
    auditSnapshotFormat: 'file-snapshot',
    rolloutHistory: [{ version: '0.1.1-beta.23', status: 'fallback' }],
    records: beta24Records,
    decisions: beta24Decisions,
  }),
])
