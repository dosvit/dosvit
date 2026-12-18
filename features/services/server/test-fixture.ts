import { createCommunityStructureTestFixture } from '@dosvit/community-structure/server/test-fixture'
import type { CommunityStructureUnitReference } from '@dosvit/contracts/community-structure'
import type { DocumentReference } from '@dosvit/contracts/documents'
import type { NewsArticleCard } from '@dosvit/contracts/news'
import type { TiptapDocument } from '@dosvit/contracts/rich-text'
import type {
  CitizenServiceAdminDetail,
  ServiceSectionAdminDetail,
} from '@dosvit/contracts/services'
import { createDocumentsTestFixture } from '@dosvit/documents/server/test-fixture'
import { createEnterprisesRegistryTestFixture } from '@dosvit/enterprises-registry/server/test-fixture'
import { createNewsTestFixture } from '@dosvit/news/server/test-fixture'
import { sanitizeRichText } from '@dosvit/rich-text'
import { deterministicTestObjectSha256 } from '@dosvit/stored-objects/test-fixture-content'

import type {
  ServicesRepositorySeed,
  ServicesStoredObjectSeed,
} from './repository'

type FixtureConfiguration = {
  readonly prefix: string
  readonly token: string
  readonly featureEnabled: boolean
}

const fixtureConfiguration = {
  '00000000-0000-4000-8000-000000000001': {
    prefix: 'a1000000',
    token: 'hromada',
    featureEnabled: true,
  },
  '00000000-0000-4000-8000-000000000101': {
    prefix: 'a2000000',
    token: 'veselka',
    featureEnabled: true,
  },
  '00000000-0000-4000-8000-000000000201': {
    prefix: 'a3000000',
    token: 'obrii',
    featureEnabled: false,
  },
} as const satisfies Readonly<Record<string, FixtureConfiguration>>

const fixtureId = (
  configuration: FixtureConfiguration,
  suffix: number,
): string =>
  `${configuration.prefix}-0000-4000-8000-${String(suffix).padStart(12, '0')}`

const paragraphDocument = (paragraphs: readonly string[]): TiptapDocument => ({
  type: 'doc',
  content: paragraphs.map((text) => ({
    type: 'paragraph',
    content: [{ type: 'text', text }],
  })),
})

const toUnitReference = (
  unit: ReturnType<typeof createCommunityStructureTestFixture>['units'][number],
): CommunityStructureUnitReference => ({
  id: unit.id,
  slug: unit.slug,
  kind: unit.kind,
  label:
    unit.kind === 'department'
      ? unit.title
      : [unit.familyName, unit.givenName, unit.patronymic]
          .filter((part): part is string => Boolean(part))
          .join(' '),
  position: unit.kind === 'person' ? unit.position : null,
})

const toDocumentReference = (
  fixture: ReturnType<typeof createDocumentsTestFixture>,
  record: ReturnType<typeof createDocumentsTestFixture>['documents'][number],
): DocumentReference => {
  const type = fixture.types.find((candidate) => candidate.id === record.typeId)
  if (!type) {
    throw new Error(
      `Documents fixture record ${record.id} references a missing type.`,
    )
  }
  return {
    id: record.id,
    number: record.number,
    title: record.title,
    type: { ...type },
    publicationDate: record.publicationDate,
    publicPath: `/documents/${record.id}`,
  }
}

const toNewsCard = (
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

export type ServicesTestFixture = ServicesRepositorySeed & {
  readonly featureEnabled: boolean
  readonly settings: NonNullable<ServicesRepositorySeed['settings']>
  readonly sections: readonly ServiceSectionAdminDetail[]
  readonly items: readonly CitizenServiceAdminDetail[]
  readonly storedObjects: readonly ServicesStoredObjectSeed[]
  readonly seededAuditEventId: string
}

/**
 * Composes Services data from the same dependency fixtures used by the fleet
 * seeder, so every UUID is a real in-process reference rather than a mirror.
 */
export const createServicesTestFixture = (
  municipalityId: string,
  municipalityName: string,
  seededAt: Date,
): ServicesTestFixture => {
  const configuration =
    fixtureConfiguration[municipalityId as keyof typeof fixtureConfiguration]
  if (!configuration) {
    throw new Error(`No Services test fixture is defined for ${municipalityId}`)
  }

  const id = (suffix: number): string => fixtureId(configuration, suffix)
  const timestamp = seededAt.toISOString()
  const updatedTimestamp = new Date(
    seededAt.getTime() + 60 * 60 * 1_000,
  ).toISOString()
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
  const communityUnits = communityFixture.units.map(toUnitReference)
  const responsibleUnit = communityFixture.units.find(
    (unit) =>
      unit.kind === 'department' && unit.slug === 'viddil-testovykh-posluh',
  )
  const activeEnterprise = enterpriseFixture.enterprises.find(
    (enterprise) => enterprise.status === 'active',
  )
  const servicesNewsTag = newsFixture.tags.find((tag) =>
    tag.slug.startsWith('vyhadani-posluhy-'),
  )
  const servicesDocumentTag = documentsFixture.tags.find(
    (tag) => tag.title === 'Вигадані послуги',
  )
  const relatedDocumentRecord = documentsFixture.documents.find(
    (document) =>
      document.state === 'published' &&
      document.tagIds.includes(servicesDocumentTag?.id ?? ''),
  )
  const regulationDocumentRecord = documentsFixture.documents.find(
    (document) =>
      document.state === 'published' &&
      document.id !== relatedDocumentRecord?.id,
  )
  if (
    !responsibleUnit ||
    !activeEnterprise ||
    !servicesNewsTag ||
    !servicesDocumentTag ||
    !relatedDocumentRecord ||
    !regulationDocumentRecord
  ) {
    throw new Error(
      `A dependency fixture required by Services is incomplete for ${municipalityId}.`,
    )
  }

  const about = sanitizeRichText(
    paragraphDocument([
      `Каталог вигаданих муніципальних послуг громади «${municipalityName}».`,
      'Усі записи призначені лише для повторюваної автоматизованої перевірки.',
    ]),
  )
  const welcomeSocial = sanitizeRichText(
    paragraphDocument([
      'Довідки та допомога у повністю вигаданих життєвих ситуаціях.',
    ]),
  )
  const welcomeAdministrative = sanitizeRichText(
    paragraphDocument([
      'Заяви, витяги й дозволи з ізольованих тестових реєстрів.',
    ]),
  )
  const welcomeCertificates = sanitizeRichText(
    paragraphDocument([
      'Підрозділ тестових довідок із чітким переліком кроків.',
    ]),
  )

  const socialSection: ServiceSectionAdminDetail = {
    id: id(10),
    state: 'published',
    slug: `sotsialna-pidtrymka-${configuration.token}`,
    title: 'Соціальна підтримка',
    welcome: welcomeSocial.document,
    welcomeHtml: welcomeSocial.html,
    iconKey: 1,
    sortOrder: 10,
    parentId: null,
    responsible: {
      kind: 'community-structure-unit',
      id: responsibleUnit.id,
    },
    newsTagId: servicesNewsTag.id,
    documentTagId: servicesDocumentTag.id,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
  }
  const administrativeSection: ServiceSectionAdminDetail = {
    id: id(11),
    state: 'published',
    slug: `administratyvni-posluhy-${configuration.token}`,
    title: 'Адміністративні послуги',
    welcome: welcomeAdministrative.document,
    welcomeHtml: welcomeAdministrative.html,
    iconKey: 5,
    sortOrder: 20,
    parentId: null,
    responsible: {
      kind: 'enterprise',
      id: activeEnterprise.id,
    },
    newsTagId: null,
    documentTagId: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
  }
  const certificatesSection: ServiceSectionAdminDetail = {
    id: id(12),
    state: 'published',
    slug: `dovidky-ta-vytiahy-${configuration.token}`,
    title: 'Довідки та витяги',
    welcome: welcomeCertificates.document,
    welcomeHtml: welcomeCertificates.html,
    iconKey: null,
    sortOrder: 10,
    parentId: administrativeSection.id,
    responsible: null,
    newsTagId: servicesNewsTag.id,
    documentTagId: servicesDocumentTag.id,
    createdAt: timestamp,
    updatedAt: timestamp,
    archivedAt: null,
  }
  const sections = [
    socialSection,
    administrativeSection,
    certificatesSection,
  ] as const
  const sectionSummary = (
    section: ServiceSectionAdminDetail,
  ): CitizenServiceAdminDetail['section'] => {
    const {
      welcome: _welcome,
      welcomeHtml: _welcomeHtml,
      responsible: _responsible,
      newsTagId: _newsTagId,
      documentTagId: _documentTagId,
      ...summary
    } = section
    return summary
  }

  const objectId = id(50)
  const originalName = 'forma-testovoi-zaiavy.pdf'
  const mediaType = 'application/pdf'
  const sizeBytes = 2_048
  const templateObject: ServicesStoredObjectSeed = {
    id: objectId,
    municipalityId,
    ownerFeature: 'services',
    objectKey: `originals/${municipalityId}/services/${objectId}.pdf`,
    originalName,
    mediaType,
    sizeBytes,
    sha256: deterministicTestObjectSha256({
      objectId,
      ownerFeature: 'services',
      originalName,
      mediaType,
      sizeBytes,
    }),
    state: 'ready',
    createdAt: timestamp,
    readyAt: timestamp,
    retiredAt: null,
    deletedAt: null,
  }
  const serviceBody = sanitizeRichText(
    paragraphDocument([
      'Повністю вигадана послуга для перевірки всіх груп публічної сторінки.',
    ]),
  )
  const serviceInstructions = sanitizeRichText(
    paragraphDocument([
      'Заповніть тестову форму.',
      'Надішліть її до вигаданого відділу.',
    ]),
  )
  const serviceRefusal = sanitizeRichText(
    paragraphDocument([
      'Відмова можлива лише через неповні вигадані тестові дані.',
    ]),
  )
  const relatedDocument = toDocumentReference(
    documentsFixture,
    relatedDocumentRecord,
  )
  const regulationDocument = toDocumentReference(
    documentsFixture,
    regulationDocumentRecord,
  )

  const internalService: CitizenServiceAdminDetail = {
    id: id(20),
    state: 'published',
    kind: 'internal',
    section: sectionSummary(certificatesSection),
    slug: `otrymannia-testovoho-vytiahu-${configuration.token}`,
    externalUrl: null,
    title: 'Отримання тестового витягу',
    sortOrder: 10,
    body: serviceBody.document,
    bodyHtml: serviceBody.html,
    instructions: serviceInstructions.document,
    instructionsHtml: serviceInstructions.html,
    serviceTerm: 'До десяти тестових робочих днів',
    refusal: serviceRefusal.document,
    refusalHtml: serviceRefusal.html,
    resultText: 'Електронний тестовий витяг',
    mapUrl: 'https://maps.example.test/services-office',
    onlineLinks: [
      {
        id: id(31),
        title: 'Подати тестову заяву онлайн',
        url: 'https://services.example.test/apply',
        sortOrder: 10,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    regulatoryLinks: [
      {
        id: id(32),
        title: 'Умовний порядок надання послуги',
        url: 'https://services.example.test/regulation',
        sortOrder: 10,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    rates: [
      {
        id: id(40),
        title: 'Первинне звернення',
        unit: 'одна заява',
        rateText: 'Безоплатно',
        note: null,
        sortOrder: 10,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      {
        id: id(41),
        title: 'Повторний тестовий примірник',
        unit: 'один примірник',
        rateText: 'Умовні 25 одиниць',
        note: 'Точний вихідний рядок навмисно не перетворюється на гроші.',
        sortOrder: 20,
        createdAt: timestamp,
        updatedAt: updatedTimestamp,
      },
    ],
    ratesUpdatedAt: updatedTimestamp,
    providerIds: [activeEnterprise.id],
    relatedDocumentIds: [relatedDocument.id],
    rateRegulationDocumentIds: [regulationDocument.id],
    templates: [
      {
        id: id(51),
        objectId,
        title: 'Форма тестової заяви',
        sortOrder: 10,
        object: {
          id: objectId,
          originalName,
          mediaType,
          sizeBytes,
          state: 'ready',
        },
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    createdAt: timestamp,
    updatedAt: updatedTimestamp,
    archivedAt: null,
  }
  const externalService: CitizenServiceAdminDetail = {
    ...internalService,
    id: id(21),
    kind: 'external',
    section: sectionSummary(socialSection),
    slug: null,
    externalUrl: 'https://external-services.example.test/start',
    title: 'Зовнішній тестовий сервіс',
    sortOrder: 20,
    body: structuredClone(emptyDocument),
    bodyHtml: '',
    instructions: structuredClone(emptyDocument),
    instructionsHtml: '',
    serviceTerm: null,
    refusal: structuredClone(emptyDocument),
    refusalHtml: '',
    resultText: null,
    mapUrl: null,
    onlineLinks: [],
    regulatoryLinks: [],
    rates: [],
    ratesUpdatedAt: null,
    providerIds: [],
    relatedDocumentIds: [],
    rateRegulationDocumentIds: [],
    templates: [],
    updatedAt: timestamp,
  }
  const draftService: CitizenServiceAdminDetail = {
    ...internalService,
    id: id(22),
    state: 'draft',
    section: sectionSummary(socialSection),
    slug: `chernetka-testovoi-posluhy-${configuration.token}`,
    title: 'Чернетка тестової послуги',
    sortOrder: 30,
    onlineLinks: [],
    regulatoryLinks: [],
    rates: [],
    ratesUpdatedAt: null,
    providerIds: [],
    relatedDocumentIds: [],
    rateRegulationDocumentIds: [],
    templates: [],
    updatedAt: timestamp,
  }
  const archivedService: CitizenServiceAdminDetail = {
    ...draftService,
    id: id(23),
    state: 'archived',
    slug: `arkhivna-testova-posluha-${configuration.token}`,
    title: 'Архівна тестова послуга',
    sortOrder: 40,
    archivedAt: timestamp,
  }

  const relatedNews = newsFixture.articles.flatMap((article) => {
    const card = article.tags.some((tag) => tag.id === servicesNewsTag.id)
      ? toNewsCard(article)
      : null
    return card ? [card] : []
  })
  const allDocumentReferences = documentsFixture.documents.map((document) =>
    toDocumentReference(documentsFixture, document),
  )
  const publicDocumentIds = documentsFixture.documents
    .filter((document) => document.state === 'published')
    .map((document) => document.id)

  return {
    municipalityId,
    featureEnabled: configuration.featureEnabled,
    settings: {
      about: about.document,
      aboutHtml: about.html,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    sections,
    items: [internalService, externalService, draftService, archivedService],
    communityStructureUnits: communityUnits,
    selectableCommunityStructureUnitIds: communityFixture.units
      .filter((unit) => unit.status === 'active')
      .map((unit) => unit.id),
    enterprises: enterpriseFixture.enterprises,
    selectableEnterpriseIds: enterpriseFixture.enterprises
      .filter((enterprise) => enterprise.status === 'active')
      .map((enterprise) => enterprise.id),
    newsTags: newsFixture.tags,
    documentTags: documentsFixture.tags,
    documents: allDocumentReferences,
    selectableDocumentIds: publicDocumentIds,
    publicDocumentIds,
    storedObjects: [templateObject],
    relatedNewsByTag: {
      [servicesNewsTag.id]: relatedNews,
    },
    relatedDocumentsByTag: {
      [servicesDocumentTag.id]: [relatedDocument],
    },
    seededAuditEventId: id(99),
  }
}

const emptyDocument: TiptapDocument = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
}
