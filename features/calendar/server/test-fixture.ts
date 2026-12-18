import { communityStructurePublicUnitPath } from '@dosvit/community-structure/definition'
import { createCommunityStructureTestFixture } from '@dosvit/community-structure/server/test-fixture'
import type {
  CalendarAdminEvent,
  CalendarDictionary,
  CalendarStoredObject,
} from '@dosvit/contracts/calendar'
import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type { DocumentReference } from '@dosvit/contracts/documents'
import type { EnterpriseReference } from '@dosvit/contracts/enterprises-registry'
import type { NewsArticleCard } from '@dosvit/contracts/news'
import type { TiptapManagedDocument } from '@dosvit/contracts/rich-text'
import { createDocumentsTestFixture } from '@dosvit/documents/server/test-fixture'
import { createEnterprisesRegistryTestFixture } from '@dosvit/enterprises-registry/server/test-fixture'
import { createNewsTestFixture } from '@dosvit/news/server/test-fixture'
import { sanitizeManagedRichText } from '@dosvit/rich-text'
import {
  deterministicTestObjectSha256,
  normalizeDeterministicTestObjectIdentity,
} from '@dosvit/stored-objects/test-fixture-content'

import type {
  CalendarRepositorySeed,
  CalendarStoredObjectSeed,
} from './repository'

type FixtureConfiguration = {
  readonly prefix: string
  readonly token: string
}

const fixtureConfiguration = {
  '00000000-0000-4000-8000-000000000001': {
    prefix: '71000000',
    token: 'hromada',
  },
  '00000000-0000-4000-8000-000000000101': {
    prefix: '72000000',
    token: 'veselka',
  },
  '00000000-0000-4000-8000-000000000201': {
    prefix: '73000000',
    token: 'obrii',
  },
} as const satisfies Readonly<Record<string, FixtureConfiguration>>

export type CalendarTestStoredObject = CalendarStoredObjectSeed & {
  readonly objectKey: string
  readonly sha256: string
  readonly createdAt: string
  readonly readyAt: string
  readonly retiredAt: string | null
  readonly deletedAt: string | null
}

export type CalendarTestFixture = Omit<
  CalendarRepositorySeed,
  'storedObjects'
> & {
  readonly storedObjects: readonly CalendarTestStoredObject[]
  readonly seededAuditEventId: string
}

const fixtureId = (configuration: FixtureConfiguration, suffix: number) =>
  `${configuration.prefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

const fixtureBody = (inlineImageObjectId?: string): TiptapManagedDocument => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Це повністю вигадана подія для повторюваних тестів.',
        },
      ],
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'Тестова реєстрація',
          marks: [
            {
              type: 'link',
              attrs: { href: 'https://calendar.example.test/guide' },
            },
          ],
        },
      ],
    },
    ...(inlineImageObjectId
      ? [
          {
            type: 'managedImage' as const,
            attrs: {
              objectId: inlineImageObjectId,
              alt: 'Вигаданий простір проведення події',
            },
          },
        ]
      : []),
  ],
})

const communityReference = (
  unit: ReturnType<typeof createCommunityStructureTestFixture>['units'][number],
): CommunityStructureUnitReference => ({
  id: unit.id,
  slug: unit.slug,
  kind: unit.kind,
  label:
    unit.kind === 'department'
      ? unit.title
      : [unit.familyName, unit.givenName, unit.patronymic]
          .filter(Boolean)
          .join(' '),
  position: unit.kind === 'person' ? unit.position : null,
})

const objectSeed = (
  configuration: FixtureConfiguration,
  municipalityId: string,
  suffix: number,
  originalName: string,
  mediaType: string,
  sizeBytes: number,
  timestamp: string,
): CalendarTestStoredObject => {
  const id = fixtureId(configuration, suffix)
  const identity = normalizeDeterministicTestObjectIdentity({
    objectId: id,
    ownerFeature: 'calendar',
    originalName,
    mediaType,
    sizeBytes,
  })
  const extension = originalName.split('.').at(-1)
  if (!extension) {
    throw new Error(`Calendar fixture object ${originalName} has no extension.`)
  }
  return {
    id,
    municipalityId,
    ownerFeature: 'calendar',
    state: 'ready',
    objectKey: `originals/${municipalityId}/calendar/${id}.${extension}`,
    originalName,
    mediaType,
    sizeBytes: identity.sizeBytes,
    sha256: deterministicTestObjectSha256(identity),
    createdAt: timestamp,
    readyAt: timestamp,
    retiredAt: null,
    deletedAt: null,
    downloadUrl: `https://objects.${configuration.token}.example.test/calendar/${id}`,
    imageUrl: mediaType.startsWith('image/')
      ? `https://images.${configuration.token}.example.test/calendar/${id}`
      : null,
  }
}

const objectProjection = (
  object: CalendarStoredObjectSeed,
): CalendarStoredObject => ({
  id: object.id,
  originalName: object.originalName,
  mediaType: object.mediaType,
  sizeBytes: object.sizeBytes,
  downloadUrl: object.downloadUrl,
})

const newsCard = (
  article: ReturnType<typeof createNewsTestFixture>['articles'][number],
): NewsArticleCard | null => {
  if (article.state !== 'published' || !article.publishedAt) {
    return null
  }
  return {
    id: article.id,
    slug: article.slug,
    title: article.title,
    teaser: article.teaser,
    publishedAt: article.publishedAt,
    category: { ...article.category },
    tags: article.tags.map((tag) => ({ ...tag })),
    cover: article.cover ? { ...article.cover } : null,
    isPinned: article.isPinned,
    isHighlighted: article.isHighlighted,
    updatedAt: article.updatedAt,
  }
}

/**
 * Produces the same lifecycle, schedule, reference, and media scenarios for
 * each fictional municipality while keeping every ID tenant-unique.
 */
export const createCalendarTestFixture = (
  municipalityId: string,
  municipalityName: string,
  territorialUnit: { readonly id: string; readonly label: string },
  seededAt: Date,
): CalendarTestFixture => {
  const configuration =
    fixtureConfiguration[municipalityId as keyof typeof fixtureConfiguration]
  if (!configuration) {
    throw new Error(`No Calendar test fixture is defined for ${municipalityId}`)
  }

  const id = (suffix: number): string => fixtureId(configuration, suffix)
  const timestamp = seededAt.toISOString()
  const communityFixture = createCommunityStructureTestFixture(
    municipalityId,
    municipalityName,
    seededAt,
  )
  const enterpriseFixture = createEnterprisesRegistryTestFixture(
    municipalityId,
    municipalityName,
    seededAt,
  )
  const newsFixture = createNewsTestFixture(
    municipalityId,
    municipalityName,
    seededAt,
  )
  const documentsFixture = createDocumentsTestFixture(
    municipalityId,
    municipalityName,
    seededAt,
  )

  const communityUnits = communityFixture.units.map(communityReference)
  const organizingUnit =
    communityUnits.find((unit) => unit.kind === 'department') ??
    communityUnits[0]
  const enterprise = enterpriseFixture.enterprises.find(
    (value) => value.status === 'active',
  )
  const newsTag = newsFixture.tags.find((tag) =>
    tag.slug.startsWith('testovi-podii'),
  )
  const documentTag =
    documentsFixture.tags.find((tag) => tag.isActive) ??
    documentsFixture.tags[0]
  if (!organizingUnit || !enterprise || !newsTag || !documentTag) {
    throw new Error(
      `Calendar dependencies are incomplete for ${municipalityId}.`,
    )
  }

  const enterpriseReference: EnterpriseReference = {
    id: enterprise.id,
    slug: enterprise.slug,
    title: enterprise.title,
    status: enterprise.status,
    publicPath: enterprise.publicPath,
  }
  const activeType: CalendarDictionary = {
    id: id(10),
    slug: `hromadski-podii-${configuration.token}`,
    label: 'Громадські події',
    color: '#de2329',
    isActive: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const educationType: CalendarDictionary = {
    id: id(11),
    slug: `navchannia-${configuration.token}`,
    label: 'Навчання',
    color: '#2563eb',
    isActive: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const inactiveType: CalendarDictionary = {
    id: id(12),
    slug: `istorychni-podii-${configuration.token}`,
    label: 'Історичні тестові події',
    color: '#6b7280',
    isActive: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const generalTag: CalendarDictionary = {
    id: id(20),
    slug: `testova-hromada-${configuration.token}`,
    label: 'Тестова громада',
    color: '#047857',
    isActive: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const familyTag: CalendarDictionary = {
    id: id(21),
    slug: `dlia-rodyny-${configuration.token}`,
    label: 'Для родини',
    color: '#7c3aed',
    isActive: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const inactiveTag: CalendarDictionary = {
    id: id(22),
    slug: `neaktyvna-poznachka-${configuration.token}`,
    label: 'Неактивна тестова позначка',
    color: '#a16207',
    isActive: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  }

  const cover = objectSeed(
    configuration,
    municipalityId,
    80,
    'obkladynka-testovoi-podii.webp',
    'image/webp',
    4_000,
    timestamp,
  )
  const galleryObject = objectSeed(
    configuration,
    municipalityId,
    81,
    'halereia-testovoi-podii.webp',
    'image/webp',
    4_000,
    timestamp,
  )
  const attachmentObject = objectSeed(
    configuration,
    municipalityId,
    82,
    'prohrama-testovoi-podii.pdf',
    'application/pdf',
    4_096,
    timestamp,
  )
  const spareObject = objectSeed(
    configuration,
    municipalityId,
    83,
    'rezervne-testove-zobrazhennia.png',
    'image/png',
    43_000,
    timestamp,
  )

  const baseEvent = (
    suffix: number,
    event: Omit<
      CalendarAdminEvent,
      'id' | 'body' | 'bodyHtml' | 'createdAt' | 'updatedAt' | 'archivedAt'
    > & {
      readonly archivedAt?: string | null
      readonly body?: TiptapManagedDocument
    },
  ): CalendarAdminEvent => {
    const {
      archivedAt = null,
      body: eventBody = fixtureBody(),
      ...eventFields
    } = event
    const rendered = sanitizeManagedRichText(eventBody, {
      resolveManagedImageUrl: (objectId) =>
        [cover, galleryObject, attachmentObject, spareObject].find(
          (object) => object.id === objectId,
        )?.imageUrl ?? null,
    })
    return {
      id: id(suffix),
      ...eventFields,
      body: rendered.document,
      bodyHtml: rendered.html,
      createdAt: timestamp,
      updatedAt: timestamp,
      archivedAt,
    }
  }

  const address = {
    displayLabel: `вул. Макетна, 17, ${territorialUnit.label}`,
    country: 'Україна',
    countryCode: 'UA',
    region: 'Неіснуюча тестова область',
    district: 'Вигаданий тестовий район',
    locality: territorialUnit.label,
    street: 'вул. Макетна',
    building: '17',
    apartment: null,
    postcode: '00000',
    latitude: 49.001,
    longitude: 31.001,
  } as const
  const shared: Pick<
    CalendarAdminEvent,
    | 'sortOrder'
    | 'territorialUnit'
    | 'address'
    | 'registrationUrl'
    | 'cover'
    | 'gallery'
    | 'attachments'
    | 'newsTagId'
    | 'documentTagId'
  > = {
    sortOrder: null,
    territorialUnit: { ...territorialUnit },
    address: { ...address },
    registrationUrl: null,
    cover: null,
    gallery: [],
    attachments: [],
    newsTagId: null,
    documentTagId: null,
  }

  const events: CalendarAdminEvent[] = [
    baseEvent(31, {
      ...shared,
      slug: `vidkryta-testova-zustrich-${configuration.token}`,
      title: `Відкрита тестова зустріч · ${municipalityName}`,
      state: 'published',
      type: activeType,
      tags: [generalTag, familyTag],
      sortOrder: 10,
      startAt: '2026-08-10T09:00:00.000Z',
      endAt: '2026-08-10T11:00:00.000Z',
      organizer: {
        kind: 'community-structure-unit',
        unit: { ...organizingUnit },
        publicPath: communityStructurePublicUnitPath(organizingUnit.slug),
      },
      registrationUrl: 'https://calendar.example.test/register',
      body: fixtureBody(spareObject.id),
      cover: objectProjection(cover),
      gallery: [
        {
          id: id(71),
          object: objectProjection(galleryObject),
          caption: 'Вигаданий простір проведення',
          sortOrder: 0,
        },
      ],
      attachments: [
        {
          id: id(72),
          object: objectProjection(attachmentObject),
          title: 'Програма тестової події',
          sortOrder: 0,
        },
      ],
      newsTagId: newsTag.id,
      documentTagId: documentTag.id,
    }),
    baseEvent(32, {
      ...shared,
      slug: `bahatodenna-testova-podiia-${configuration.token}`,
      title: `Багатоденна тестова подія · ${municipalityName}`,
      state: 'published',
      type: educationType,
      tags: [generalTag],
      startAt: '2026-07-31T08:00:00.000Z',
      endAt: '2026-08-02T15:00:00.000Z',
      organizer: {
        kind: 'enterprise',
        enterprise: enterpriseReference,
      },
    }),
    baseEvent(33, {
      ...shared,
      slug: `mynula-testova-podiia-${configuration.token}`,
      title: `Минула тестова подія · ${municipalityName}`,
      state: 'published',
      type: activeType,
      tags: [generalTag],
      startAt: '2025-06-15T09:00:00.000Z',
      endAt: '2025-06-15T10:00:00.000Z',
      organizer: null,
    }),
    baseEvent(34, {
      ...shared,
      slug: `daleka-maibutnia-podiia-${configuration.token}`,
      title: `Далека майбутня подія · ${municipalityName}`,
      state: 'published',
      type: activeType,
      tags: [familyTag],
      startAt: '2099-01-10T09:00:00.000Z',
      endAt: '2099-01-10T11:00:00.000Z',
      organizer: null,
    }),
    baseEvent(35, {
      ...shared,
      slug: `chernetka-testovoi-podii-${configuration.token}`,
      title: `Чернетка тестової події · ${municipalityName}`,
      state: 'draft',
      type: activeType,
      tags: [generalTag],
      startAt: '2026-09-01T09:00:00.000Z',
      endAt: '2026-09-01T10:00:00.000Z',
      organizer: null,
    }),
    baseEvent(36, {
      ...shared,
      slug: `arkhivna-testova-podiia-${configuration.token}`,
      title: `Архівна тестова подія · ${municipalityName}`,
      state: 'archived',
      type: educationType,
      tags: [generalTag],
      startAt: '2024-01-01T09:00:00.000Z',
      endAt: '2024-01-01T10:00:00.000Z',
      organizer: null,
      archivedAt: timestamp,
    }),
    baseEvent(37, {
      ...shared,
      slug: `podiia-neaktyvnoho-slovnyka-${configuration.token}`,
      title: `Подія неактивного словника · ${municipalityName}`,
      state: 'published',
      type: inactiveType,
      tags: [inactiveTag],
      startAt: '2026-08-20T09:00:00.000Z',
      endAt: '2026-08-20T10:00:00.000Z',
      organizer: null,
    }),
  ]

  const publicNewsCards = newsFixture.articles.flatMap((article) => {
    const card = newsCard(article)
    return card?.category.isActive &&
      card.tags.some((tag) => tag.id === newsTag.id)
      ? [card]
      : []
  })
  const typeById = new Map(
    documentsFixture.types.map((value) => [value.id, value]),
  )
  const publicDocumentReferences = documentsFixture.documents.flatMap(
    (document): DocumentReference[] => {
      if (
        document.state !== 'published' ||
        !document.tagIds.includes(documentTag.id)
      ) {
        return []
      }
      const type = typeById.get(document.typeId)
      return type
        ? [
            {
              id: document.id,
              number: document.number,
              title: document.title,
              type: { ...type },
              publicationDate: document.publicationDate,
              publicPath: `/documents/${document.id}`,
            },
          ]
        : []
    },
  )

  return {
    municipalityId,
    types: [activeType, educationType, inactiveType],
    tags: [generalTag, familyTag, inactiveTag],
    communityStructureUnits: communityUnits,
    selectableCommunityStructureUnitIds: communityFixture.units
      .filter((unit) => unit.status === 'active')
      .map((unit) => unit.id),
    enterprises: enterpriseFixture.enterprises.map((value) => ({
      id: value.id,
      slug: value.slug,
      title: value.title,
      status: value.status,
      publicPath: value.publicPath,
    })),
    territorialUnits: [{ ...territorialUnit }],
    newsTags: newsFixture.tags,
    documentTags: documentsFixture.tags,
    storedObjects: [cover, galleryObject, attachmentObject, spareObject],
    events,
    relatedNewsByTag: { [newsTag.id]: publicNewsCards },
    relatedDocumentsByTag: {
      [documentTag.id]: publicDocumentReferences,
    },
    seededAuditEventId: id(99),
  }
}
