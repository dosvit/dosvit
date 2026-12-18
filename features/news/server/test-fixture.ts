import type { DocumentReference } from '@dosvit/contracts/documents'
import type {
  NewsAdminArticle,
  NewsCategory,
  NewsStoredObject,
  NewsTag,
} from '@dosvit/contracts/news'
import type { TiptapManagedDocument } from '@dosvit/contracts/rich-text'
import { createDocumentsTestFixture } from '@dosvit/documents/server/test-fixture'
import {
  deterministicTestObjectSha256,
  normalizeDeterministicTestObjectIdentity,
} from '@dosvit/stored-objects/test-fixture-content'
import type { NewsDocumentSeed, NewsStoredObjectSeed } from './repository'

type FixtureIds = {
  readonly activeCategory: string
  readonly secondCategory: string
  readonly inactiveCategory: string
  readonly generalTag: string
  readonly servicesTag: string
  readonly eventsTag: string
  readonly pinnedArticle: string
  readonly highlightedArticle: string
  readonly ordinaryArticle: string
  readonly scheduledArticle: string
  readonly draftArticle: string
  readonly archivedArticle: string
  readonly inactiveCategoryArticle: string
  readonly coverObject: string
  readonly galleryObjectOne: string
  readonly galleryObjectTwo: string
  readonly galleryItemOne: string
  readonly galleryItemTwo: string
  readonly seedAuditEvent: string
  readonly token: string
}

const fixtureIdsByMunicipality = {
  '00000000-0000-4000-8000-000000000001': {
    activeCategory: '51000000-0000-4000-8000-000000000010',
    secondCategory: '51000000-0000-4000-8000-000000000020',
    inactiveCategory: '51000000-0000-4000-8000-000000000030',
    generalTag: '51000000-0000-4000-8000-000000000040',
    servicesTag: '51000000-0000-4000-8000-000000000050',
    eventsTag: '51000000-0000-4000-8000-000000000060',
    pinnedArticle: '51000000-0000-4000-8000-000000000011',
    highlightedArticle: '51000000-0000-4000-8000-000000000012',
    ordinaryArticle: '51000000-0000-4000-8000-000000000013',
    scheduledArticle: '51000000-0000-4000-8000-000000000014',
    draftArticle: '51000000-0000-4000-8000-000000000015',
    archivedArticle: '51000000-0000-4000-8000-000000000016',
    inactiveCategoryArticle: '51000000-0000-4000-8000-000000000017',
    coverObject: '51000000-0000-4000-8000-000000000070',
    galleryObjectOne: '51000000-0000-4000-8000-000000000071',
    galleryObjectTwo: '51000000-0000-4000-8000-000000000072',
    galleryItemOne: '51000000-0000-4000-8000-000000000080',
    galleryItemTwo: '51000000-0000-4000-8000-000000000081',
    seedAuditEvent: '51000000-0000-4000-8000-000000000099',
    token: 'hromada',
  },
  '00000000-0000-4000-8000-000000000101': {
    activeCategory: '52000000-0000-4000-8000-000000000010',
    secondCategory: '52000000-0000-4000-8000-000000000020',
    inactiveCategory: '52000000-0000-4000-8000-000000000030',
    generalTag: '52000000-0000-4000-8000-000000000040',
    servicesTag: '52000000-0000-4000-8000-000000000050',
    eventsTag: '52000000-0000-4000-8000-000000000060',
    pinnedArticle: '52000000-0000-4000-8000-000000000011',
    highlightedArticle: '52000000-0000-4000-8000-000000000012',
    ordinaryArticle: '52000000-0000-4000-8000-000000000013',
    scheduledArticle: '52000000-0000-4000-8000-000000000014',
    draftArticle: '52000000-0000-4000-8000-000000000015',
    archivedArticle: '52000000-0000-4000-8000-000000000016',
    inactiveCategoryArticle: '52000000-0000-4000-8000-000000000017',
    coverObject: '52000000-0000-4000-8000-000000000070',
    galleryObjectOne: '52000000-0000-4000-8000-000000000071',
    galleryObjectTwo: '52000000-0000-4000-8000-000000000072',
    galleryItemOne: '52000000-0000-4000-8000-000000000080',
    galleryItemTwo: '52000000-0000-4000-8000-000000000081',
    seedAuditEvent: '52000000-0000-4000-8000-000000000099',
    token: 'veselka',
  },
  '00000000-0000-4000-8000-000000000201': {
    activeCategory: '53000000-0000-4000-8000-000000000010',
    secondCategory: '53000000-0000-4000-8000-000000000020',
    inactiveCategory: '53000000-0000-4000-8000-000000000030',
    generalTag: '53000000-0000-4000-8000-000000000040',
    servicesTag: '53000000-0000-4000-8000-000000000050',
    eventsTag: '53000000-0000-4000-8000-000000000060',
    pinnedArticle: '53000000-0000-4000-8000-000000000011',
    highlightedArticle: '53000000-0000-4000-8000-000000000012',
    ordinaryArticle: '53000000-0000-4000-8000-000000000013',
    scheduledArticle: '53000000-0000-4000-8000-000000000014',
    draftArticle: '53000000-0000-4000-8000-000000000015',
    archivedArticle: '53000000-0000-4000-8000-000000000016',
    inactiveCategoryArticle: '53000000-0000-4000-8000-000000000017',
    coverObject: '53000000-0000-4000-8000-000000000070',
    galleryObjectOne: '53000000-0000-4000-8000-000000000071',
    galleryObjectTwo: '53000000-0000-4000-8000-000000000072',
    galleryItemOne: '53000000-0000-4000-8000-000000000080',
    galleryItemTwo: '53000000-0000-4000-8000-000000000081',
    seedAuditEvent: '53000000-0000-4000-8000-000000000099',
    token: 'obrii',
  },
} as const satisfies Readonly<Record<string, FixtureIds>>

export type NewsTestFixture = {
  readonly municipalityId: string
  readonly categories: readonly NewsCategory[]
  readonly tags: readonly NewsTag[]
  readonly articles: readonly NewsAdminArticle[]
  readonly storedObjects: readonly NewsTestStoredObject[]
  readonly documents: readonly NewsDocumentSeed[]
  readonly seededAuditEventId: string
}

export type NewsTestStoredObject = NewsStoredObjectSeed & {
  readonly objectKey: string
  readonly sha256: string
  readonly createdAt: string
  readonly readyAt: string
  readonly retiredAt: null
  readonly deletedAt: null
}

const fixtureBody = (
  inlineImage?: NewsStoredObject,
): TiptapManagedDocument => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Це повністю вигадана новина для повторюваних тестів.',
        },
      ],
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Тестова довідка',
          marks: [
            {
              type: 'link',
              attrs: { href: 'https://news.example.test/guide' },
            },
          ],
        },
      ],
    },
    ...(inlineImage
      ? [
          {
            type: 'managedImage' as const,
            attrs: {
              objectId: inlineImage.id,
              alt: 'Вигадана світлина центру громади',
            },
          },
        ]
      : []),
  ],
})

const fixtureBodyHtml = (inlineImage?: NewsStoredObject): string =>
  '<p>Це повністю вигадана новина для повторюваних тестів.</p><p><a href="https://news.example.test/guide" rel="noopener noreferrer">Тестова довідка</a></p>' +
  (inlineImage?.imageUrl
    ? `<figure class="dosvit-managed-image"><img src="${inlineImage.imageUrl}" alt="Вигадана світлина центру громади" loading="lazy" decoding="async"></figure>`
    : '')

const buildArticle = (
  article: Omit<
    NewsAdminArticle,
    | 'body'
    | 'bodyHtml'
    | 'cover'
    | 'gallery'
    | 'documents'
    | 'createdAt'
    | 'updatedAt'
  > &
    Partial<Pick<NewsAdminArticle, 'cover' | 'gallery' | 'documents'>>,
  timestamp: string,
  inlineImage?: NewsStoredObject,
): NewsAdminArticle => ({
  ...article,
  body: structuredClone(fixtureBody(inlineImage)),
  bodyHtml: fixtureBodyHtml(inlineImage),
  cover: article.cover ? { ...article.cover } : null,
  gallery:
    article.gallery?.map((item) => ({
      ...item,
      object: { ...item.object },
    })) ?? [],
  documents:
    article.documents?.map((document) => ({
      ...document,
      type: { ...document.type },
    })) ?? [],
  createdAt: timestamp,
  updatedAt: timestamp,
})

const testObject = (
  municipalityId: string,
  token: string,
  id: string,
  originalName: string,
  sizeBytes: number,
  timestamp: string,
): NewsTestStoredObject => {
  const mediaType = 'image/webp'
  const identity = normalizeDeterministicTestObjectIdentity({
    objectId: id,
    ownerFeature: 'news',
    originalName,
    mediaType,
    sizeBytes,
  })
  return {
    id,
    municipalityId,
    ownerFeature: 'news',
    state: 'ready',
    objectKey: `originals/${municipalityId}/news/${id}.webp`,
    originalName,
    mediaType,
    sizeBytes: identity.sizeBytes,
    sha256: deterministicTestObjectSha256(identity),
    imageUrl: `https://images.${token}.example.test/news/${id}.webp`,
    createdAt: timestamp,
    readyAt: timestamp,
    retiredAt: null,
    deletedAt: null,
  }
}

const objectProjection = (object: NewsTestStoredObject): NewsStoredObject => ({
  id: object.id,
  originalName: object.originalName,
  mediaType: object.mediaType,
  sizeBytes: object.sizeBytes,
  imageUrl: object.imageUrl,
})

const documentReference = (
  fixture: ReturnType<typeof createDocumentsTestFixture>,
  documentId: string,
): DocumentReference => {
  const document = fixture.documents.find((value) => value.id === documentId)
  if (!document) {
    throw new Error(`News fixture document ${documentId} is missing.`)
  }
  const type = fixture.types.find((value) => value.id === document.typeId)
  if (!type) {
    throw new Error(`News fixture document type ${document.typeId} is missing.`)
  }
  return {
    id: document.id,
    number: document.number,
    title: document.title,
    type: { ...type },
    publicationDate: document.publicationDate,
    publicPath: `/documents/${document.id}`,
  }
}

/**
 * Produces a fixed editorial matrix for each fictional municipality. Stable
 * IDs allow the fleet seeder to replace this exact slice on every run.
 */
export const createNewsTestFixture = (
  municipalityId: string,
  municipalityName: string,
  seededAt: Date,
): NewsTestFixture => {
  const ids =
    fixtureIdsByMunicipality[
      municipalityId as keyof typeof fixtureIdsByMunicipality
    ]
  if (!ids) {
    throw new Error(`No News test fixture is defined for ${municipalityId}`)
  }

  const timestamp = seededAt.toISOString()
  const documentsFixture = createDocumentsTestFixture(
    municipalityId,
    municipalityName,
    seededAt,
  )
  const publishedDocuments = documentsFixture.documents.filter(
    (document) => document.state === 'published',
  )
  const primaryDocument = publishedDocuments[0]
  const secondaryDocument = publishedDocuments[1]
  if (!primaryDocument || !secondaryDocument) {
    throw new Error(
      `News fixture requires two published Documents for ${municipalityId}.`,
    )
  }
  const coverObject = testObject(
    municipalityId,
    ids.token,
    ids.coverObject,
    'obkladynka-testovoi-novyny.webp',
    4_000,
    timestamp,
  )
  const galleryObjectOne = testObject(
    municipalityId,
    ids.token,
    ids.galleryObjectOne,
    'halereia-testovoi-novyny-1.webp',
    4_000,
    timestamp,
  )
  const galleryObjectTwo = testObject(
    municipalityId,
    ids.token,
    ids.galleryObjectTwo,
    'halereia-testovoi-novyny-2.webp',
    4_000,
    timestamp,
  )
  const announcements: NewsCategory = {
    id: ids.activeCategory,
    slug: `oholoshennia-${ids.token}`,
    label: 'Тестові оголошення',
    description: 'Оголошення, які існують лише у тестовому середовищі.',
    color: '#de2329',
    isActive: true,
  }
  const communityLife: NewsCategory = {
    id: ids.secondCategory,
    slug: `zhyttia-hromady-${ids.token}`,
    label: 'Життя вигаданої громади',
    description: null,
    color: '#1d4ed8',
    isActive: true,
  }
  const historical: NewsCategory = {
    id: ids.inactiveCategory,
    slug: `arkhivna-katehoriia-${ids.token}`,
    label: 'Неактивна тестова категорія',
    description: 'Перевіряє приховування матеріалів неактивної категорії.',
    color: '#6b7280',
    isActive: false,
  }
  const generalTag: NewsTag = {
    id: ids.generalTag,
    slug: `testovi-novyny-${ids.token}`,
    label: 'Тестові новини',
    color: '#de2329',
  }
  const servicesTag: NewsTag = {
    id: ids.servicesTag,
    slug: `vyhadani-posluhy-${ids.token}`,
    label: 'Вигадані послуги',
    color: '#047857',
  }
  const eventsTag: NewsTag = {
    id: ids.eventsTag,
    slug: `testovi-podii-${ids.token}`,
    label: 'Тестові події',
    color: null,
  }
  const commonTitle = ` · ${municipalityName}`

  return {
    municipalityId,
    categories: [announcements, communityLife, historical],
    tags: [generalTag, servicesTag, eventsTag],
    articles: [
      buildArticle(
        {
          id: ids.pinnedArticle,
          slug: `holovna-testova-novyna-${ids.token}`,
          title: `Головна тестова новина${commonTitle}`,
          teaser: 'Закріплений вигаданий матеріал без реальних подій.',
          state: 'published',
          publishedAt: '2025-12-18T09:00:00.000Z',
          category: announcements,
          tags: [generalTag],
          cover: objectProjection(coverObject),
          gallery: [
            {
              id: ids.galleryItemOne,
              object: objectProjection(galleryObjectOne),
              caption: 'Перше повністю вигадане фото.',
              sortOrder: 0,
            },
            {
              id: ids.galleryItemTwo,
              object: objectProjection(galleryObjectTwo),
              caption: null,
              sortOrder: 1,
            },
          ],
          documents: [documentReference(documentsFixture, primaryDocument.id)],
          isPinned: true,
          isHighlighted: false,
        },
        timestamp,
        objectProjection(galleryObjectOne),
      ),
      buildArticle(
        {
          id: ids.highlightedArticle,
          slug: `vazhlyva-testova-novyna-${ids.token}`,
          title: `Важлива тестова новина${commonTitle}`,
          teaser: 'Виділений матеріал для перевірки редакційного акценту.',
          state: 'published',
          publishedAt: '2025-12-17T10:00:00.000Z',
          category: communityLife,
          tags: [generalTag, eventsTag],
          documents: [
            documentReference(documentsFixture, secondaryDocument.id),
          ],
          isPinned: false,
          isHighlighted: true,
        },
        timestamp,
      ),
      buildArticle(
        {
          id: ids.ordinaryArticle,
          slug: `zvychaina-testova-novyna-${ids.token}`,
          title: `Звичайна тестова новина${commonTitle}`,
          teaser: 'Звичайний вигаданий матеріал для списку та фільтрів.',
          state: 'published',
          publishedAt: '2025-12-16T11:00:00.000Z',
          category: announcements,
          tags: [servicesTag],
          isPinned: false,
          isHighlighted: false,
        },
        timestamp,
      ),
      buildArticle(
        {
          id: ids.scheduledArticle,
          slug: `zaplanovana-testova-novyna-${ids.token}`,
          title: `Запланована тестова новина${commonTitle}`,
          teaser: 'Не показується до настання фіксованого майбутнього часу.',
          state: 'published',
          publishedAt: '2099-01-01T09:00:00.000Z',
          category: announcements,
          tags: [eventsTag],
          isPinned: false,
          isHighlighted: false,
        },
        timestamp,
      ),
      buildArticle(
        {
          id: ids.draftArticle,
          slug: `chernetka-testovoi-novyny-${ids.token}`,
          title: `Чернетка тестової новини${commonTitle}`,
          teaser: 'Приватна редагована чернетка.',
          state: 'draft',
          publishedAt: null,
          category: communityLife,
          tags: [generalTag],
          isPinned: false,
          isHighlighted: false,
        },
        timestamp,
      ),
      buildArticle(
        {
          id: ids.archivedArticle,
          slug: `arkhivna-testova-novyna-${ids.token}`,
          title: `Архівна тестова новина${commonTitle}`,
          teaser: 'Приватний архівний матеріал.',
          state: 'archived',
          publishedAt: '2025-11-01T09:00:00.000Z',
          category: announcements,
          tags: [generalTag],
          isPinned: false,
          isHighlighted: false,
        },
        timestamp,
      ),
      buildArticle(
        {
          id: ids.inactiveCategoryArticle,
          slug: `novyna-neaktyvnoi-katehorii-${ids.token}`,
          title: `Новина неактивної категорії${commonTitle}`,
          teaser: 'Опублікована за часом, але прихована категорією.',
          state: 'published',
          publishedAt: '2025-12-15T09:00:00.000Z',
          category: historical,
          tags: [generalTag],
          isPinned: false,
          isHighlighted: false,
        },
        timestamp,
      ),
    ],
    storedObjects: [coverObject, galleryObjectOne, galleryObjectTwo],
    documents: documentsFixture.documents.map((document) => ({
      ...documentReference(documentsFixture, document.id),
      isPublic: document.state === 'published',
    })),
    seededAuditEventId: ids.seedAuditEvent,
  }
}
