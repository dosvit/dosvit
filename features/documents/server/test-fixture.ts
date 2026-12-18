import type {
  DocumentBusinessStatus,
  DocumentCategory,
  DocumentConvocation,
  DocumentKeyword,
  DocumentSession,
  DocumentTag,
  DocumentType,
} from '@dosvit/contracts/documents'
import { deterministicTestObjectSha256 } from '@dosvit/stored-objects/test-fixture-content'
import type {
  DocumentsRepositorySeed,
  StoredDocumentArchive,
  StoredDocumentRecord,
  StoredObjectSeed,
} from './repository'

type FixtureConfiguration = {
  readonly prefix: string
  readonly token: string
  readonly responsibleUnitId: string
}

const fixtureConfiguration = {
  '00000000-0000-4000-8000-000000000001': {
    prefix: '61000000',
    token: 'hromada',
    responsibleUnitId: '21000000-0000-4000-8000-000000000003',
  },
  '00000000-0000-4000-8000-000000000101': {
    prefix: '62000000',
    token: 'veselka',
    responsibleUnitId: '22000000-0000-4000-8000-000000000003',
  },
  '00000000-0000-4000-8000-000000000201': {
    prefix: '63000000',
    token: 'obrii',
    responsibleUnitId: '23000000-0000-4000-8000-000000000003',
  },
} as const satisfies Readonly<Record<string, FixtureConfiguration>>

export type DocumentsTestFixture = DocumentsRepositorySeed & {
  readonly seededAuditEventId: string
}

const fixtureId = (configuration: FixtureConfiguration, suffix: number) =>
  `${configuration.prefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

const readyObject = (
  configuration: FixtureConfiguration,
  municipalityId: string,
  suffix: number,
  originalName: string,
  mediaType: string,
  extension: string,
  sizeBytes: number,
  seededAt: string,
): StoredObjectSeed => {
  const id = fixtureId(configuration, suffix)
  const identity = {
    objectId: id,
    ownerFeature: 'documents',
    originalName,
    mediaType,
    sizeBytes,
  } as const
  return {
    id,
    municipalityId,
    ownerFeature: 'documents',
    objectKey: `originals/${municipalityId}/documents/${id}.${extension}`,
    originalName,
    mediaType,
    sizeBytes,
    sha256: deterministicTestObjectSha256(identity),
    state: 'ready',
    createdAt: seededAt,
    readyAt: seededAt,
    retiredAt: null,
    deletedAt: null,
  }
}

const pendingObject = (
  configuration: FixtureConfiguration,
  municipalityId: string,
  suffix: number,
  seededAt: string,
): StoredObjectSeed => {
  const id = fixtureId(configuration, suffix)
  const originalName = 'незавершений-тестовий-файл.pdf'
  const mediaType = 'application/pdf'
  const sizeBytes = 128
  return {
    id,
    municipalityId,
    ownerFeature: 'documents',
    objectKey: `originals/${municipalityId}/documents/${id}.pdf`,
    originalName,
    mediaType,
    sizeBytes,
    sha256: deterministicTestObjectSha256({
      objectId: id,
      ownerFeature: 'documents',
      originalName,
      mediaType,
      sizeBytes,
    }),
    state: 'pending',
    createdAt: seededAt,
    readyAt: null,
    retiredAt: null,
    deletedAt: null,
  }
}

/**
 * Each fictional municipality receives the same document, governance, file,
 * relation, and archive matrix with municipality-unique fixed UUIDs.
 */
export const createDocumentsTestFixture = (
  municipalityId: string,
  municipalityName: string,
  seededAt: Date,
): DocumentsTestFixture => {
  const configuration =
    fixtureConfiguration[municipalityId as keyof typeof fixtureConfiguration]
  if (!configuration) {
    throw new Error(
      `No Documents test fixture is defined for ${municipalityId}`,
    )
  }

  const id = (suffix: number): string => fixtureId(configuration, suffix)
  const timestamp = seededAt.toISOString()

  const decisionType: DocumentType = {
    id: id(1),
    title: 'Рішення',
    color: '#de2329',
    sortOrder: 10,
    isActive: true,
  }
  const orderType: DocumentType = {
    id: id(2),
    title: 'Розпорядження',
    color: '#2563eb',
    sortOrder: 20,
    isActive: true,
  }
  const inactiveType: DocumentType = {
    id: id(3),
    title: 'Неактивний тестовий тип',
    color: null,
    sortOrder: 30,
    isActive: false,
  }
  const adoptedStatus: DocumentBusinessStatus = {
    id: id(11),
    title: 'Ухвалено',
    color: '#047857',
    isActive: true,
  }
  const reviewStatus: DocumentBusinessStatus = {
    id: id(12),
    title: 'На розгляді',
    color: '#a16207',
    isActive: true,
  }
  const inactiveStatus: DocumentBusinessStatus = {
    id: id(13),
    title: 'Неактивний тестовий статус',
    color: null,
    isActive: false,
  }
  const generalCategory: DocumentCategory = {
    id: id(21),
    title: 'Загальні питання',
    sortOrder: 10,
    isActive: true,
  }
  const historicalCategory: DocumentCategory = {
    id: id(22),
    title: 'Історична тестова категорія',
    sortOrder: 20,
    isActive: false,
  }
  const publicTag: DocumentTag = {
    id: id(31),
    title: 'Тестова публікація',
    color: '#7c3aed',
    isActive: true,
  }
  const servicesTag: DocumentTag = {
    id: id(32),
    title: 'Вигадані послуги',
    color: '#0284c7',
    isActive: true,
  }
  const inactiveTag: DocumentTag = {
    id: id(33),
    title: 'Неактивний збережений тег',
    color: null,
    isActive: false,
  }
  const keyword: DocumentKeyword = {
    id: id(41),
    title: 'автоматизована перевірка',
  }
  const convocation: DocumentConvocation = {
    id: id(51),
    title: 'I тестове скликання',
    sortOrder: 10,
  }
  const session: DocumentSession = {
    id: id(61),
    title: '7',
    sortOrder: 10,
    convocation,
  }
  const scalarOnlySession: DocumentSession = {
    id: id(62),
    title: '3',
    sortOrder: null,
    convocation: null,
  }

  const storedObjects = [
    readyObject(
      configuration,
      municipalityId,
      301,
      'головне-тестове-рішення.pdf',
      'application/pdf',
      'pdf',
      2_048,
      timestamp,
    ),
    readyObject(
      configuration,
      municipalityId,
      302,
      'додаток-один.xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'xlsx',
      4_096,
      timestamp,
    ),
    readyObject(
      configuration,
      municipalityId,
      303,
      'додаток-два.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'docx',
      3_072,
      timestamp,
    ),
    readyObject(
      configuration,
      municipalityId,
      304,
      'друге-тестове-рішення.pdf',
      'application/pdf',
      'pdf',
      1_024,
      timestamp,
    ),
    pendingObject(configuration, municipalityId, 305, timestamp),
    readyObject(
      configuration,
      municipalityId,
      306,
      'архівний-документ.pdf',
      'application/pdf',
      'pdf',
      512,
      timestamp,
    ),
    readyObject(
      configuration,
      municipalityId,
      307,
      'архів-прямий-файл.pdf',
      'application/pdf',
      'pdf',
      640,
      timestamp,
    ),
    readyObject(
      configuration,
      municipalityId,
      308,
      'архів-вкладений-файл.pdf',
      'application/pdf',
      'pdf',
      768,
      timestamp,
    ),
    pendingObject(configuration, municipalityId, 309, timestamp),
  ] as const

  const commonDocument = (
    suffix: number,
    values: Omit<
      StoredDocumentRecord,
      'id' | 'createdAt' | 'updatedAt' | 'archivedAt'
    > & { readonly archivedAt?: string | null },
  ): StoredDocumentRecord => ({
    id: id(suffix),
    ...values,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: values.archivedAt ?? null,
  })

  const primaryDocument = commonDocument(101, {
    number: 'ТЕСТ-7/2026',
    title: `Рішення для повторюваних тестів · ${municipalityName}`,
    state: 'published',
    typeId: decisionType.id,
    businessStatusId: adoptedStatus.id,
    categoryId: generalCategory.id,
    tagIds: [publicTag.id, servicesTag.id],
    keywordIds: [keyword.id],
    sessionId: session.id,
    convocationId: convocation.id,
    responsibleUnitId: configuration.responsibleUnitId,
    publicationDate: '2026-01-15',
    acceptedOn: '2026-01-14',
    expiresOn: '2027-01-14',
    files: [
      {
        id: id(201),
        objectId: id(301),
        role: 'main',
        title: null,
        sortOrder: 0,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      {
        id: id(202),
        objectId: id(302),
        role: 'attachment',
        title: 'Табличний додаток',
        sortOrder: 10,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      {
        id: id(203),
        objectId: id(303),
        role: 'attachment',
        title: 'Текстовий додаток',
        sortOrder: 20,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    relatedDocumentIds: [id(102)],
  })
  const noNumberDocument = commonDocument(102, {
    number: null,
    title: `Документ без номера · ${municipalityName}`,
    state: 'published',
    typeId: orderType.id,
    businessStatusId: adoptedStatus.id,
    categoryId: historicalCategory.id,
    tagIds: [inactiveTag.id],
    keywordIds: [],
    sessionId: scalarOnlySession.id,
    convocationId: null,
    responsibleUnitId: null,
    publicationDate: '2026-01-10',
    acceptedOn: null,
    expiresOn: null,
    files: [
      {
        id: id(204),
        objectId: id(304),
        role: 'main',
        title: null,
        sortOrder: 0,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    relatedDocumentIds: [],
  })
  const draftDocument = commonDocument(103, {
    number: 'ЧЕРНЕТКА-1',
    title: `Чернетка з незавершеним файлом · ${municipalityName}`,
    state: 'draft',
    typeId: decisionType.id,
    businessStatusId: reviewStatus.id,
    categoryId: generalCategory.id,
    tagIds: [publicTag.id],
    keywordIds: [],
    sessionId: null,
    convocationId: null,
    responsibleUnitId: configuration.responsibleUnitId,
    publicationDate: '2026-02-01',
    acceptedOn: null,
    expiresOn: null,
    files: [
      {
        id: id(205),
        objectId: id(305),
        role: 'main',
        title: null,
        sortOrder: 0,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    relatedDocumentIds: [],
  })
  const archivedDocument = commonDocument(104, {
    number: 'АРХІВ-1',
    title: `Архівний тестовий документ · ${municipalityName}`,
    state: 'archived',
    typeId: inactiveType.id,
    businessStatusId: inactiveStatus.id,
    categoryId: null,
    tagIds: [],
    keywordIds: [keyword.id],
    sessionId: null,
    convocationId: null,
    responsibleUnitId: null,
    publicationDate: '2025-01-10',
    acceptedOn: null,
    expiresOn: null,
    files: [
      {
        id: id(206),
        objectId: id(306),
        role: 'main',
        title: null,
        sortOrder: 0,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    relatedDocumentIds: [],
    archivedAt: timestamp,
  })

  const publishedArchive: StoredDocumentArchive = {
    id: id(401),
    slug: `testovyi-arkhiv-${configuration.token}`,
    title: `Тестовий архів · ${municipalityName}`,
    year: 2025,
    state: 'published',
    sortOrder: 10,
    directories: [
      { id: id(411), parentId: null, sortOrder: 10 },
      { id: id(412), parentId: id(411), sortOrder: 20 },
    ],
    files: [
      {
        id: id(421),
        directoryId: null,
        objectId: id(307),
        sortOrder: 10,
      },
      {
        id: id(422),
        directoryId: id(412),
        objectId: id(308),
        sortOrder: 20,
      },
      {
        id: id(423),
        directoryId: id(411),
        objectId: null,
        sortOrder: 30,
      },
    ],
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
  }
  const draftArchive: StoredDocumentArchive = {
    id: id(402),
    slug: `chernetka-arkhivu-${configuration.token}`,
    title: `Чернетка архіву · ${municipalityName}`,
    year: null,
    state: 'draft',
    sortOrder: 20,
    directories: [],
    files: [
      {
        id: id(424),
        directoryId: null,
        objectId: id(309),
        sortOrder: 10,
      },
    ],
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
  }

  return {
    municipalityId,
    types: [decisionType, orderType, inactiveType],
    businessStatuses: [adoptedStatus, reviewStatus, inactiveStatus],
    categories: [generalCategory, historicalCategory],
    tags: [publicTag, servicesTag, inactiveTag],
    keywords: [keyword],
    convocations: [convocation],
    sessions: [session, scalarOnlySession],
    responsibleUnitIds: [configuration.responsibleUnitId],
    storedObjects,
    documents: [
      primaryDocument,
      noNumberDocument,
      draftDocument,
      archivedDocument,
    ],
    archives: [publishedArchive, draftArchive],
    seededAuditEventId: id(999),
  }
}
