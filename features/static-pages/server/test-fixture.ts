import type {
  StaticPageAdminDetail,
  StaticPageGroup,
  TiptapDocument,
} from '@dosvit/contracts/static-pages'
import {
  deterministicTestObjectSha256,
  normalizeDeterministicTestObjectIdentity,
} from '@dosvit/stored-objects/test-fixture-content'
import type {
  StaticPageSlugRedirectSeed,
  StaticPageStoredObjectSeed,
} from './repository'
import { sanitizeStaticPageRichText } from './rich-text'

const fixtureIdsByMunicipality = {
  '00000000-0000-4000-8000-000000000001': {
    activeGroup: '10000000-0000-4000-8000-000000000010',
    inactiveGroup: '10000000-0000-4000-8000-000000000020',
    groupedPage: '10000000-0000-4000-8000-000000000011',
    ungroupedPage: '10000000-0000-4000-8000-000000000012',
    hiddenGroupPage: '10000000-0000-4000-8000-000000000021',
    draftPage: '10000000-0000-4000-8000-000000000013',
    archivedPage: '10000000-0000-4000-8000-000000000014',
    galleryObject: '11000000-0000-4000-8000-000000000001',
    documentObject: '11000000-0000-4000-8000-000000000002',
    pendingObject: '11000000-0000-4000-8000-000000000003',
    galleryRelation: '12000000-0000-4000-8000-000000000001',
    documentRelation: '12000000-0000-4000-8000-000000000002',
    pendingRelation: '12000000-0000-4000-8000-000000000003',
  },
  '00000000-0000-4000-8000-000000000101': {
    activeGroup: '10000000-0000-4000-8000-000000000110',
    inactiveGroup: '10000000-0000-4000-8000-000000000120',
    groupedPage: '10000000-0000-4000-8000-000000000111',
    ungroupedPage: '10000000-0000-4000-8000-000000000112',
    hiddenGroupPage: '10000000-0000-4000-8000-000000000121',
    draftPage: '10000000-0000-4000-8000-000000000113',
    archivedPage: '10000000-0000-4000-8000-000000000114',
    galleryObject: '11000000-0000-4000-8000-000000000101',
    documentObject: '11000000-0000-4000-8000-000000000102',
    pendingObject: '11000000-0000-4000-8000-000000000103',
    galleryRelation: '12000000-0000-4000-8000-000000000101',
    documentRelation: '12000000-0000-4000-8000-000000000102',
    pendingRelation: '12000000-0000-4000-8000-000000000103',
  },
  '00000000-0000-4000-8000-000000000201': {
    activeGroup: '10000000-0000-4000-8000-000000000210',
    inactiveGroup: '10000000-0000-4000-8000-000000000220',
    groupedPage: '10000000-0000-4000-8000-000000000211',
    ungroupedPage: '10000000-0000-4000-8000-000000000212',
    hiddenGroupPage: '10000000-0000-4000-8000-000000000221',
    draftPage: '10000000-0000-4000-8000-000000000213',
    archivedPage: '10000000-0000-4000-8000-000000000214',
    galleryObject: '11000000-0000-4000-8000-000000000201',
    documentObject: '11000000-0000-4000-8000-000000000202',
    pendingObject: '11000000-0000-4000-8000-000000000203',
    galleryRelation: '12000000-0000-4000-8000-000000000201',
    documentRelation: '12000000-0000-4000-8000-000000000202',
    pendingRelation: '12000000-0000-4000-8000-000000000203',
  },
} as const

export type StaticPagesTestFixture = {
  readonly municipalityId: string
  readonly groups: readonly StaticPageGroup[]
  readonly pages: readonly StaticPageAdminDetail[]
  readonly storedObjects: readonly StaticPageStoredObjectSeed[]
  readonly redirects: readonly StaticPageSlugRedirectSeed[]
}

const bodyFor = (municipalityName: string): TiptapDocument => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Це повторюваний тестовий матеріал для ',
        },
        {
          type: 'text',
          text: municipalityName,
          marks: [{ type: 'bold' }],
        },
        { type: 'text', text: '.' },
      ],
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Перевірити правила тестового простору',
          marks: [
            {
              type: 'link',
              attrs: { href: '/useful-info/pravyla-testovoho-prostoru' },
            },
          ],
        },
        { type: 'text', text: ' перед роботою.' },
      ],
    },
  ],
})

const createPage = (
  page: Omit<StaticPageAdminDetail, 'body' | 'bodyHtml'> & {
    readonly body: TiptapDocument
  },
): StaticPageAdminDetail => {
  const richText = sanitizeStaticPageRichText(page.body)
  return {
    ...page,
    body: richText.document,
    bodyHtml: richText.html,
  }
}

/**
 * Produces deterministic, unmistakably fictional content for every test
 * municipality. IDs are stable so rerunning the seeder is a reset, not growth.
 */
export const createStaticPagesTestFixture = (
  municipalityId: string,
  municipalityName: string,
  seededAt: Date,
): StaticPagesTestFixture => {
  const ids =
    fixtureIdsByMunicipality[
      municipalityId as keyof typeof fixtureIdsByMunicipality
    ]
  if (!ids) {
    throw new Error(
      `No Static Pages test fixture is defined for ${municipalityId}`,
    )
  }

  const timestamp = seededAt.toISOString()
  const activeGroup: StaticPageGroup = {
    id: ids.activeGroup,
    slug: 'posluhy-hromady',
    title: 'Послуги вигаданої громади',
    menuIcon: 'info',
    isActive: true,
    sort: 10,
  }
  const inactiveGroup: StaticPageGroup = {
    id: ids.inactiveGroup,
    slug: 'prykhovana-hrupa',
    title: 'Прихована тестова група',
    menuIcon: null,
    isActive: false,
    sort: 20,
  }
  const sharedBody = bodyFor(municipalityName)
  const objectSha256 = (
    objectId: string,
    originalName: string,
    mediaType: string,
    sizeBytes: number,
  ): string =>
    deterministicTestObjectSha256({
      objectId,
      ownerFeature: 'static-pages',
      originalName,
      mediaType,
      sizeBytes,
    })
  const galleryIdentity = normalizeDeterministicTestObjectIdentity({
    objectId: ids.galleryObject,
    ownerFeature: 'static-pages',
    originalName: 'вигадана-галерея.png',
    mediaType: 'image/png',
    sizeBytes: 43_000,
  })
  const storedObjects = [
    {
      id: ids.galleryObject,
      municipalityId,
      ownerFeature: 'static-pages',
      objectKey: `originals/${municipalityId}/static-pages/${ids.galleryObject}.png`,
      originalName: 'вигадана-галерея.png',
      mediaType: 'image/png',
      sizeBytes: galleryIdentity.sizeBytes,
      sha256: deterministicTestObjectSha256(galleryIdentity),
      state: 'ready',
      createdAt: timestamp,
      readyAt: timestamp,
      retiredAt: null,
      deletedAt: null,
    },
    {
      id: ids.documentObject,
      municipalityId,
      ownerFeature: 'static-pages',
      objectKey: `originals/${municipalityId}/static-pages/${ids.documentObject}.pdf`,
      originalName: 'вигадана-довідка.pdf',
      mediaType: 'application/pdf',
      sizeBytes: 512,
      sha256: objectSha256(
        ids.documentObject,
        'вигадана-довідка.pdf',
        'application/pdf',
        512,
      ),
      state: 'ready',
      createdAt: timestamp,
      readyAt: timestamp,
      retiredAt: null,
      deletedAt: null,
    },
    {
      id: ids.pendingObject,
      municipalityId,
      ownerFeature: 'static-pages',
      objectKey: `originals/${municipalityId}/static-pages/${ids.pendingObject}.pdf`,
      originalName: 'незавершений-файл.pdf',
      mediaType: 'application/pdf',
      sizeBytes: 128,
      sha256: objectSha256(
        ids.pendingObject,
        'незавершений-файл.pdf',
        'application/pdf',
        128,
      ),
      state: 'pending',
      createdAt: timestamp,
      readyAt: null,
      retiredAt: null,
      deletedAt: null,
    },
  ] as const satisfies readonly StaticPageStoredObjectSeed[]

  return {
    municipalityId,
    groups: [activeGroup, inactiveGroup],
    storedObjects,
    redirects: [
      {
        oldSlug: 'stara-testova-dovidka',
        pageId: ids.groupedPage,
        createdAt: timestamp,
      },
    ],
    pages: [
      createPage({
        id: ids.groupedPage,
        slug: 'yak-otrymaty-testovu-dovidku',
        title: 'Як отримати тестову довідку',
        state: 'published',
        publishedAt: '2025-12-15T09:00:00.000Z',
        inMenu: true,
        menuIcon: 'info',
        sort: 10,
        group: activeGroup,
        createdAt: timestamp,
        updatedAt: timestamp,
        body: sharedBody,
        gallery: [
          {
            id: ids.galleryRelation,
            altText: 'Вигадане зображення для повторюваної перевірки',
            sort: 10,
            object: {
              id: ids.galleryObject,
              originalName: storedObjects[0].originalName,
              mediaType: storedObjects[0].mediaType,
              sizeBytes: storedObjects[0].sizeBytes,
              state: storedObjects[0].state,
            },
          },
        ],
        documents: [
          {
            id: ids.documentRelation,
            title: 'Вигадана довідка',
            sort: 10,
            object: {
              id: ids.documentObject,
              originalName: storedObjects[1].originalName,
              mediaType: storedObjects[1].mediaType,
              sizeBytes: storedObjects[1].sizeBytes,
              state: storedObjects[1].state,
            },
          },
        ],
      }),
      createPage({
        id: ids.ungroupedPage,
        slug: 'pravyla-testovoho-prostoru',
        title: 'Правила тестового простору',
        state: 'published',
        publishedAt: null,
        inMenu: true,
        menuIcon: 'info',
        sort: 20,
        group: null,
        createdAt: timestamp,
        updatedAt: timestamp,
        body: sharedBody,
        gallery: [],
        documents: [],
      }),
      createPage({
        id: ids.hiddenGroupPage,
        slug: 'prykhovana-testova-storinka',
        title: 'Прихована тестова сторінка',
        state: 'published',
        publishedAt: null,
        inMenu: false,
        menuIcon: null,
        sort: 10,
        group: inactiveGroup,
        createdAt: timestamp,
        updatedAt: timestamp,
        body: sharedBody,
        gallery: [],
        documents: [],
      }),
      createPage({
        id: ids.draftPage,
        slug: 'maibutnia-testova-storinka',
        title: 'Майбутня тестова сторінка',
        state: 'draft',
        publishedAt: '2099-01-01T00:00:00.000Z',
        inMenu: false,
        menuIcon: null,
        sort: 30,
        group: null,
        createdAt: timestamp,
        updatedAt: timestamp,
        body: sharedBody,
        gallery: [],
        documents: [
          {
            id: ids.pendingRelation,
            title: null,
            sort: 10,
            object: {
              id: ids.pendingObject,
              originalName: storedObjects[2].originalName,
              mediaType: storedObjects[2].mediaType,
              sizeBytes: storedObjects[2].sizeBytes,
              state: storedObjects[2].state,
            },
          },
        ],
      }),
      createPage({
        id: ids.archivedPage,
        slug: 'arkhivna-testova-storinka',
        title: 'Архівна тестова сторінка',
        state: 'archived',
        publishedAt: null,
        inMenu: false,
        menuIcon: null,
        sort: 40,
        group: null,
        createdAt: timestamp,
        updatedAt: timestamp,
        body: sharedBody,
        gallery: [],
        documents: [],
      }),
    ],
  }
}
