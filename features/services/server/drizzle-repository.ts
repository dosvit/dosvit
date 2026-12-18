import { createDrizzleCommunityStructureRepository } from '@dosvit/community-structure/server'
import type {
  CitizenServiceAdminDetail,
  ServiceCatalogSettings,
  ServiceSectionAdminDetail,
  ServiceStoredObject,
} from '@dosvit/contracts/services'
import { createDrizzleDocumentsRepository } from '@dosvit/documents/server'
import { createDrizzleEnterprisesRegistryRepository } from '@dosvit/enterprises-registry/server'
import { createDrizzleNewsRepository } from '@dosvit/news/server'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { and, asc, eq, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { createInMemoryServicesRepository } from './in-memory-repository'
import type {
  CitizenServiceMutationResult,
  CitizenServiceRemoveResult,
  InMemoryServicesRepository,
  ServiceSectionMutationResult,
  ServiceSectionRemoveResult,
  ServicesAuditWriter,
  ServicesRepository,
  ServicesRepositorySeed,
} from './repository'
import {
  citizenServiceDocumentLinks,
  citizenServiceOnlineLinks,
  citizenServiceProviderLinks,
  citizenServiceRates,
  citizenServiceRegulatoryLinks,
  citizenServices,
  citizenServiceTemplates,
  serviceCatalogSections,
  serviceCatalogSettings,
} from './schema'

export type DrizzleServicesRepositoryOptions = {
  readonly municipalityId: string
  readonly generateId?: () => string
  readonly referenceNow?: () => Date
  readonly newsObjectImageUrl?: (
    objectId: string,
    objectKey: string,
    mediaType: string,
  ) => string | null
}

type SettingsRow = typeof serviceCatalogSettings.$inferSelect
type SectionRow = typeof serviceCatalogSections.$inferSelect
type ItemRow = typeof citizenServices.$inferSelect
type OnlineLinkRow = typeof citizenServiceOnlineLinks.$inferSelect
type RegulatoryLinkRow = typeof citizenServiceRegulatoryLinks.$inferSelect
type RateRow = typeof citizenServiceRates.$inferSelect
type ProviderRow = typeof citizenServiceProviderLinks.$inferSelect
type DocumentRow = typeof citizenServiceDocumentLinks.$inferSelect
type TemplateRow = typeof citizenServiceTemplates.$inferSelect
type ObjectRow = typeof storedObjects.$inferSelect

const settingsFromRow = (row: SettingsRow): ServiceCatalogSettings => ({
  about: structuredClone(row.about),
  aboutHtml: row.aboutHtml,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const sectionFromRow = (row: SectionRow): ServiceSectionAdminDetail => ({
  id: row.id,
  state: row.state,
  slug: row.slug,
  title: row.title,
  welcome: structuredClone(row.welcome),
  welcomeHtml: row.welcomeHtml,
  iconKey: row.iconKey,
  sortOrder: row.sortOrder,
  parentId: row.parentId,
  responsible: row.responsibleCommunityUnitId
    ? {
        kind: 'community-structure-unit',
        id: row.responsibleCommunityUnitId,
      }
    : row.responsibleEnterpriseId
      ? { kind: 'enterprise', id: row.responsibleEnterpriseId }
      : null,
  newsTagId: row.newsTagId,
  documentTagId: row.documentTagId,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  archivedAt: row.archivedAt?.toISOString() ?? null,
})

const summaryFromSection = (
  section: ServiceSectionAdminDetail,
): CitizenServiceAdminDetail['section'] => ({
  id: section.id,
  state: section.state,
  slug: section.slug,
  title: section.title,
  iconKey: section.iconKey,
  sortOrder: section.sortOrder,
  parentId: section.parentId,
  createdAt: section.createdAt,
  updatedAt: section.updatedAt,
  archivedAt: section.archivedAt,
})

const storedObjectFromRow = (row: ObjectRow): ServiceStoredObject => ({
  id: row.id,
  originalName: row.originalName,
  mediaType: row.mediaType,
  sizeBytes: row.sizeBytes,
  state: row.state,
})

const missingSection = (item: ItemRow): never => {
  throw new Error(
    `Citizen service ${item.id} references missing section ${item.sectionId}.`,
  )
}

const missingObject = (template: TemplateRow): never => {
  throw new Error(
    `Services template ${template.id} references missing object ${template.objectId}.`,
  )
}

const groupByService = <Row extends { readonly serviceId: string }>(
  rows: readonly Row[],
): ReadonlyMap<string, readonly Row[]> => {
  const grouped = new Map<string, Row[]>()
  for (const row of rows) {
    const values = grouped.get(row.serviceId) ?? []
    values.push(row)
    grouped.set(row.serviceId, values)
  }
  return grouped
}

const itemFromRows = (
  row: ItemRow,
  sections: ReadonlyMap<string, ServiceSectionAdminDetail>,
  onlineLinks: readonly OnlineLinkRow[],
  regulatoryLinks: readonly RegulatoryLinkRow[],
  rates: readonly RateRow[],
  providers: readonly ProviderRow[],
  documents: readonly DocumentRow[],
  templates: readonly TemplateRow[],
  objects: ReadonlyMap<string, ObjectRow>,
): CitizenServiceAdminDetail => {
  const section = sections.get(row.sectionId) ?? missingSection(row)
  const orderedRates = [...rates].sort(
    (left, right) => left.sortOrder - right.sortOrder,
  )
  return {
    id: row.id,
    state: row.state,
    kind: row.kind,
    section: summaryFromSection(section),
    slug: row.slug,
    externalUrl: row.externalUrl,
    title: row.title,
    sortOrder: row.sortOrder,
    body: structuredClone(row.body),
    bodyHtml: row.bodyHtml,
    instructions: structuredClone(row.instructions),
    instructionsHtml: row.instructionsHtml,
    serviceTerm: row.serviceTerm,
    refusal: structuredClone(row.refusal),
    refusalHtml: row.refusalHtml,
    resultText: row.resultText,
    mapUrl: row.mapUrl,
    onlineLinks: [...onlineLinks]
      .sort((left, right) => left.sortOrder - right.sortOrder)
      .map((link) => ({
        id: link.id,
        title: link.title,
        url: link.url,
        sortOrder: link.sortOrder,
        createdAt: link.createdAt.toISOString(),
        updatedAt: link.updatedAt.toISOString(),
      })),
    regulatoryLinks: [...regulatoryLinks]
      .sort((left, right) => left.sortOrder - right.sortOrder)
      .map((link) => ({
        id: link.id,
        title: link.title,
        url: link.url,
        sortOrder: link.sortOrder,
        createdAt: link.createdAt.toISOString(),
        updatedAt: link.updatedAt.toISOString(),
      })),
    rates: orderedRates.map((rate) => ({
      id: rate.id,
      title: rate.title,
      unit: rate.unit,
      rateText: rate.rateText,
      note: rate.note,
      sortOrder: rate.sortOrder,
      createdAt: rate.createdAt.toISOString(),
      updatedAt: rate.updatedAt.toISOString(),
    })),
    ratesUpdatedAt:
      orderedRates
        .reduce<Date | null>(
          (latest, rate) =>
            !latest || rate.updatedAt > latest ? rate.updatedAt : latest,
          null,
        )
        ?.toISOString() ?? null,
    providerIds: [...providers]
      .sort((left, right) => left.sortOrder - right.sortOrder)
      .map((provider) => provider.enterpriseId),
    relatedDocumentIds: [...documents]
      .filter((document) => document.purpose === 'related')
      .sort((left, right) => left.sortOrder - right.sortOrder)
      .map((document) => document.documentId),
    rateRegulationDocumentIds: [...documents]
      .filter((document) => document.purpose === 'rate-regulation')
      .sort((left, right) => left.sortOrder - right.sortOrder)
      .map((document) => document.documentId),
    templates: [...templates]
      .sort((left, right) => left.sortOrder - right.sortOrder)
      .map((template) => {
        const object = objects.get(template.objectId) ?? missingObject(template)
        return {
          id: template.id,
          objectId: template.objectId,
          title: template.title,
          sortOrder: template.sortOrder,
          object: storedObjectFromRow(object),
          createdAt: template.createdAt.toISOString(),
          updatedAt: template.updatedAt.toISOString(),
        }
      }),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    archivedAt: row.archivedAt?.toISOString() ?? null,
  }
}

/**
 * PostgreSQL owns persistence and audit atomicity. The in-memory aggregate is
 * reused inside a serializable transaction so hierarchy and nested-relation
 * rules cannot drift between adapters.
 */
export const createDrizzleServicesRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  createAuditWriter: (
    transaction: Parameters<Parameters<typeof database.transaction>[0]>[0],
  ) => ServicesAuditWriter,
  options: DrizzleServicesRepositoryOptions,
): ServicesRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = NodePgDatabase<Schema> | Transaction

  const communityRepository = createDrizzleCommunityStructureRepository(
    database,
    () => ({ append: async () => undefined }),
  )
  const enterpriseRepository = createDrizzleEnterprisesRegistryRepository(
    database,
    () => ({ append: async () => undefined }),
  )
  const documentsRepository = createDrizzleDocumentsRepository(
    database,
    options.municipalityId,
    () => ({ append: async () => undefined }),
  )
  const newsRepository = createDrizzleNewsRepository(
    database,
    () => ({ append: async () => undefined }),
    undefined,
    options.newsObjectImageUrl
      ? {
          municipalityId: options.municipalityId,
          objectImageUrl: options.newsObjectImageUrl,
        }
      : undefined,
  )

  const loadOwnedSeed = async (
    executor: Executor,
  ): Promise<ServicesRepositorySeed> => {
    const settingsRows = await executor.select().from(serviceCatalogSettings)
    const sectionRows = await executor.select().from(serviceCatalogSections)
    const itemRows = await executor.select().from(citizenServices)
    const onlineRows = await executor.select().from(citizenServiceOnlineLinks)
    const regulatoryRows = await executor
      .select()
      .from(citizenServiceRegulatoryLinks)
    const rateRows = await executor.select().from(citizenServiceRates)
    const providerRows = await executor
      .select()
      .from(citizenServiceProviderLinks)
    const documentRows = await executor
      .select()
      .from(citizenServiceDocumentLinks)
    const templateRows = await executor.select().from(citizenServiceTemplates)
    const objectRows = await executor
      .select()
      .from(storedObjects)
      .where(
        and(
          eq(storedObjects.municipalityId, options.municipalityId),
          eq(storedObjects.ownerFeature, 'services'),
        ),
      )
      .orderBy(asc(storedObjects.id))

    const sections = sectionRows.map(sectionFromRow)
    const sectionById = new Map(
      sections.map((section) => [section.id, section]),
    )
    const objectById = new Map(objectRows.map((object) => [object.id, object]))
    const onlineByService = groupByService(onlineRows)
    const regulatoryByService = groupByService(regulatoryRows)
    const ratesByService = groupByService(rateRows)
    const providersByService = groupByService(providerRows)
    const documentsByService = groupByService(documentRows)
    const templatesByService = groupByService(templateRows)

    return {
      municipalityId: options.municipalityId,
      ...(settingsRows[0]
        ? { settings: settingsFromRow(settingsRows[0]) }
        : {}),
      sections,
      items: itemRows.map((row) =>
        itemFromRows(
          row,
          sectionById,
          onlineByService.get(row.id) ?? [],
          regulatoryByService.get(row.id) ?? [],
          ratesByService.get(row.id) ?? [],
          providersByService.get(row.id) ?? [],
          documentsByService.get(row.id) ?? [],
          templatesByService.get(row.id) ?? [],
          objectById,
        ),
      ),
      storedObjects: objectRows.map((object) => ({
        id: object.id,
        municipalityId: object.municipalityId,
        ownerFeature: object.ownerFeature,
        objectKey: object.objectKey,
        originalName: object.originalName,
        mediaType: object.mediaType,
        sizeBytes: object.sizeBytes,
        sha256: object.sha256,
        state: object.state,
        createdAt: object.createdAt.toISOString(),
        readyAt: object.readyAt?.toISOString() ?? null,
        retiredAt: object.retiredAt?.toISOString() ?? null,
        deletedAt: object.deletedAt?.toISOString() ?? null,
      })),
    }
  }

  const loadAllEnterprises = async () => {
    const first = await enterpriseRepository.listAdmin({
      page: 1,
      pageSize: 100,
      sectorIds: [],
      ownershipTypeIds: [],
      territorialUnitIds: [],
      statuses: [],
    })
    const pages = Math.ceil(first.total / first.pageSize)
    const rest = await Promise.all(
      Array.from({ length: Math.max(0, pages - 1) }, (_, index) =>
        enterpriseRepository.listAdmin({
          page: index + 2,
          pageSize: 100,
          sectorIds: [],
          ownershipTypeIds: [],
          territorialUnitIds: [],
          statuses: [],
        }),
      ),
    )
    return [first, ...rest].flatMap((page) => page.items)
  }

  const loadAllPublicDocuments = async () => {
    const input = {
      pageSize: 100,
      typeIds: [],
      businessStatusIds: [],
      categoryIds: [],
      tagIds: [],
      sessionIds: [],
      convocationIds: [],
      order: 'publication-desc' as const,
    }
    const first = await documentsRepository.listPublic({ ...input, page: 1 })
    const pages = Math.ceil(first.total / first.pageSize)
    const rest = await Promise.all(
      Array.from({ length: Math.max(0, pages - 1) }, (_, index) =>
        documentsRepository.listPublic({ ...input, page: index + 2 }),
      ),
    )
    return [first, ...rest].flatMap((page) => page.items)
  }

  const enrichSeed = async (
    ownedSeed: ServicesRepositorySeed,
  ): Promise<ServicesRepositorySeed> => {
    const now = options.referenceNow?.() ?? new Date()
    const [
      communityStructureUnits,
      enterprises,
      newsReferences,
      documentReferences,
      documentAdminReferences,
      publicDocuments,
    ] = await Promise.all([
      communityRepository.listReferences(),
      loadAllEnterprises(),
      newsRepository.listAdminReferences(),
      documentsRepository.searchAdminReferences('', 100),
      documentsRepository.adminReferences(),
      loadAllPublicDocuments(),
    ])
    const newsTagIds = [
      ...new Set(
        (ownedSeed.sections ?? []).flatMap((section) =>
          section.newsTagId ? [section.newsTagId] : [],
        ),
      ),
    ]
    const documentTagIds = [
      ...new Set(
        (ownedSeed.sections ?? []).flatMap((section) =>
          section.documentTagId ? [section.documentTagId] : [],
        ),
      ),
    ]
    const relatedNewsEntries = await Promise.all(
      newsTagIds.map(async (tagId) => {
        const values = await newsRepository.listRelated(
          { tagId, limit: 20 },
          now,
        )
        return [tagId, values] as const
      }),
    )
    const relatedDocumentEntries = await Promise.all(
      documentTagIds.map(async (tagId) => {
        const result = await documentsRepository.listPublic({
          page: 1,
          pageSize: 20,
          typeIds: [],
          businessStatusIds: [],
          categoryIds: [],
          tagIds: [tagId],
          sessionIds: [],
          convocationIds: [],
          order: 'publication-desc',
        })
        return [
          tagId,
          result.items.map((document) => ({
            id: document.id,
            number: document.number,
            title: document.title,
            type: { ...document.type },
            publicationDate: document.publicationDate,
            publicPath: document.publicPath,
          })),
        ] as const
      }),
    )
    return {
      ...ownedSeed,
      communityStructureUnits,
      selectableCommunityStructureUnitIds: communityStructureUnits.map(
        (unit) => unit.id,
      ),
      enterprises,
      selectableEnterpriseIds: enterprises
        .filter((enterprise) => enterprise.status === 'active')
        .map((enterprise) => enterprise.id),
      newsTags: newsReferences.tags,
      documentTags: documentAdminReferences.tags,
      documents: documentReferences,
      selectableDocumentIds: publicDocuments.map((document) => document.id),
      publicDocumentIds: publicDocuments.map((document) => document.id),
      relatedNewsByTag: Object.fromEntries(relatedNewsEntries),
      relatedDocumentsByTag: Object.fromEntries(relatedDocumentEntries),
    }
  }

  const readRepository = async (): Promise<InMemoryServicesRepository> => {
    const ownedSeed = await database.transaction(
      (transaction) => loadOwnedSeed(transaction),
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    )
    return createInMemoryServicesRepository(
      await enrichSeed(ownedSeed),
      undefined,
      options.generateId,
    )
  }

  const lockedRepository = async (
    transaction: Transaction,
    references: ServicesRepositorySeed,
  ): Promise<InMemoryServicesRepository> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:services-write'))`,
    )
    const owned = await loadOwnedSeed(transaction)
    return createInMemoryServicesRepository(
      { ...owned, ...references, municipalityId: options.municipalityId },
      createAuditWriter(transaction).append,
      options.generateId,
    )
  }

  const referenceSeed = async (): Promise<ServicesRepositorySeed> => {
    const enriched = await enrichSeed({
      municipalityId: options.municipalityId,
      sections: [],
    })
    const {
      settings: _settings,
      sections: _sections,
      items: _items,
      storedObjects: _storedObjects,
      ...references
    } = enriched
    return references
  }

  const persistSettings = async (
    transaction: Transaction,
    settings: ServiceCatalogSettings,
  ): Promise<void> => {
    const values = {
      key: 'default',
      about: structuredClone(settings.about),
      aboutHtml: settings.aboutHtml,
      createdAt: new Date(settings.createdAt),
      updatedAt: new Date(settings.updatedAt),
    }
    await transaction
      .insert(serviceCatalogSettings)
      .values(values)
      .onConflictDoUpdate({
        target: serviceCatalogSettings.key,
        set: {
          about: values.about,
          aboutHtml: values.aboutHtml,
          updatedAt: values.updatedAt,
        },
      })
  }

  const persistSection = async (
    transaction: Transaction,
    section: ServiceSectionAdminDetail,
  ): Promise<void> => {
    const values = {
      id: section.id,
      state: section.state,
      slug: section.slug,
      title: section.title,
      welcome: structuredClone(section.welcome),
      welcomeHtml: section.welcomeHtml,
      iconKey: section.iconKey,
      sortOrder: section.sortOrder,
      parentId: section.parentId,
      responsibleCommunityUnitId:
        section.responsible?.kind === 'community-structure-unit'
          ? section.responsible.id
          : null,
      responsibleEnterpriseId:
        section.responsible?.kind === 'enterprise'
          ? section.responsible.id
          : null,
      newsTagId: section.newsTagId,
      documentTagId: section.documentTagId,
      createdAt: new Date(section.createdAt),
      updatedAt: new Date(section.updatedAt),
      archivedAt: section.archivedAt ? new Date(section.archivedAt) : null,
    }
    await transaction
      .insert(serviceCatalogSections)
      .values(values)
      .onConflictDoUpdate({
        target: serviceCatalogSections.id,
        set: {
          state: values.state,
          slug: values.slug,
          title: values.title,
          welcome: values.welcome,
          welcomeHtml: values.welcomeHtml,
          iconKey: values.iconKey,
          sortOrder: values.sortOrder,
          parentId: values.parentId,
          responsibleCommunityUnitId: values.responsibleCommunityUnitId,
          responsibleEnterpriseId: values.responsibleEnterpriseId,
          newsTagId: values.newsTagId,
          documentTagId: values.documentTagId,
          updatedAt: values.updatedAt,
          archivedAt: values.archivedAt,
        },
      })
  }

  const persistItem = async (
    transaction: Transaction,
    item: CitizenServiceAdminDetail,
  ): Promise<void> => {
    const values = {
      id: item.id,
      state: item.state,
      kind: item.kind,
      sectionId: item.section.id,
      slug: item.slug,
      externalUrl: item.externalUrl,
      title: item.title,
      sortOrder: item.sortOrder,
      body: structuredClone(item.body),
      bodyHtml: item.bodyHtml,
      instructions: structuredClone(item.instructions),
      instructionsHtml: item.instructionsHtml,
      serviceTerm: item.serviceTerm,
      refusal: structuredClone(item.refusal),
      refusalHtml: item.refusalHtml,
      resultText: item.resultText,
      mapUrl: item.mapUrl,
      createdAt: new Date(item.createdAt),
      updatedAt: new Date(item.updatedAt),
      archivedAt: item.archivedAt ? new Date(item.archivedAt) : null,
    }
    await transaction
      .insert(citizenServices)
      .values(values)
      .onConflictDoUpdate({
        target: citizenServices.id,
        set: {
          state: values.state,
          kind: values.kind,
          sectionId: values.sectionId,
          slug: values.slug,
          externalUrl: values.externalUrl,
          title: values.title,
          sortOrder: values.sortOrder,
          body: values.body,
          bodyHtml: values.bodyHtml,
          instructions: values.instructions,
          instructionsHtml: values.instructionsHtml,
          serviceTerm: values.serviceTerm,
          refusal: values.refusal,
          refusalHtml: values.refusalHtml,
          resultText: values.resultText,
          mapUrl: values.mapUrl,
          updatedAt: values.updatedAt,
          archivedAt: values.archivedAt,
        },
      })

    await transaction
      .delete(citizenServiceOnlineLinks)
      .where(eq(citizenServiceOnlineLinks.serviceId, item.id))
    await transaction
      .delete(citizenServiceRegulatoryLinks)
      .where(eq(citizenServiceRegulatoryLinks.serviceId, item.id))
    await transaction
      .delete(citizenServiceRates)
      .where(eq(citizenServiceRates.serviceId, item.id))
    await transaction
      .delete(citizenServiceProviderLinks)
      .where(eq(citizenServiceProviderLinks.serviceId, item.id))
    await transaction
      .delete(citizenServiceDocumentLinks)
      .where(eq(citizenServiceDocumentLinks.serviceId, item.id))
    await transaction
      .delete(citizenServiceTemplates)
      .where(eq(citizenServiceTemplates.serviceId, item.id))

    if (item.onlineLinks.length > 0) {
      await transaction.insert(citizenServiceOnlineLinks).values(
        item.onlineLinks.map((link) => ({
          id: link.id,
          serviceId: item.id,
          title: link.title,
          url: link.url,
          sortOrder: link.sortOrder,
          createdAt: new Date(link.createdAt),
          updatedAt: new Date(link.updatedAt),
        })),
      )
    }
    if (item.regulatoryLinks.length > 0) {
      await transaction.insert(citizenServiceRegulatoryLinks).values(
        item.regulatoryLinks.map((link) => ({
          id: link.id,
          serviceId: item.id,
          title: link.title,
          url: link.url,
          sortOrder: link.sortOrder,
          createdAt: new Date(link.createdAt),
          updatedAt: new Date(link.updatedAt),
        })),
      )
    }
    if (item.rates.length > 0) {
      await transaction.insert(citizenServiceRates).values(
        item.rates.map((rate) => ({
          id: rate.id,
          serviceId: item.id,
          title: rate.title,
          unit: rate.unit,
          rateText: rate.rateText,
          note: rate.note,
          sortOrder: rate.sortOrder,
          createdAt: new Date(rate.createdAt),
          updatedAt: new Date(rate.updatedAt),
        })),
      )
    }
    if (item.providerIds.length > 0) {
      await transaction.insert(citizenServiceProviderLinks).values(
        item.providerIds.map((enterpriseId, sortOrder) => ({
          serviceId: item.id,
          enterpriseId,
          sortOrder,
          createdAt: values.updatedAt,
          updatedAt: values.updatedAt,
        })),
      )
    }
    const documentLinks = [
      ...item.relatedDocumentIds.map((documentId, sortOrder) => ({
        serviceId: item.id,
        documentId,
        purpose: 'related' as const,
        sortOrder,
        createdAt: values.updatedAt,
        updatedAt: values.updatedAt,
      })),
      ...item.rateRegulationDocumentIds.map((documentId, sortOrder) => ({
        serviceId: item.id,
        documentId,
        purpose: 'rate-regulation' as const,
        sortOrder,
        createdAt: values.updatedAt,
        updatedAt: values.updatedAt,
      })),
    ]
    if (documentLinks.length > 0) {
      await transaction
        .insert(citizenServiceDocumentLinks)
        .values(documentLinks)
    }
    if (item.templates.length > 0) {
      await transaction.insert(citizenServiceTemplates).values(
        item.templates.map((template) => ({
          id: template.id,
          serviceId: item.id,
          objectId: template.objectId,
          title: template.title,
          sortOrder: template.sortOrder,
          createdAt: new Date(template.createdAt),
          updatedAt: new Date(template.updatedAt),
        })),
      )
    }
  }

  const mutateSection = async (
    operation: (
      repository: InMemoryServicesRepository,
    ) => Promise<ServiceSectionMutationResult>,
  ): Promise<ServiceSectionMutationResult> => {
    const references = await referenceSeed()
    return database.transaction(
      async (transaction) => {
        const repository = await lockedRepository(transaction, references)
        const result = await operation(repository)
        if (result.kind === 'saved') {
          await persistSection(transaction, result.section)
        }
        return result
      },
      { isolationLevel: 'serializable' },
    )
  }

  const mutateItem = async (
    operation: (
      repository: InMemoryServicesRepository,
    ) => Promise<CitizenServiceMutationResult>,
  ): Promise<CitizenServiceMutationResult> => {
    const references = await referenceSeed()
    return database.transaction(
      async (transaction) => {
        const repository = await lockedRepository(transaction, references)
        const result = await operation(repository)
        if (result.kind === 'saved') {
          await persistItem(transaction, result.item)
        }
        return result
      },
      { isolationLevel: 'serializable' },
    )
  }

  return {
    async catalog() {
      return (await readRepository()).catalog()
    },

    async findPublicSection(slug) {
      return (await readRepository()).findPublicSection(slug)
    },

    async findPublic(sectionSlug, serviceSlug) {
      return (await readRepository()).findPublic(sectionSlug, serviceSlug)
    },

    async findPublicTemplate(relationId) {
      return (await readRepository()).findPublicTemplate(relationId)
    },

    async getSettings() {
      return (await readRepository()).getSettings()
    },

    async updateSettings(input, mutation) {
      const references = await referenceSeed()
      return database.transaction(
        async (transaction) => {
          const repository = await lockedRepository(transaction, references)
          const settings = await repository.updateSettings(input, mutation)
          await persistSettings(transaction, settings)
          return settings
        },
        { isolationLevel: 'serializable' },
      )
    },

    async adminReferences() {
      return (await readRepository()).adminReferences()
    },

    async listSections(query) {
      return (await readRepository()).listSections(query)
    },

    async findSection(id) {
      return (await readRepository()).findSection(id)
    },

    async createSection(input, mutation) {
      return mutateSection((repository) =>
        repository.createSection(input, mutation),
      )
    },

    async updateSection(id, input, mutation) {
      return mutateSection((repository) =>
        repository.updateSection(id, input, mutation),
      )
    },

    async publishSection(id, mutation) {
      return mutateSection((repository) =>
        repository.publishSection(id, mutation),
      )
    },

    async unpublishSection(id, mutation) {
      return mutateSection((repository) =>
        repository.unpublishSection(id, mutation),
      )
    },

    async archiveSection(id, mutation) {
      return mutateSection((repository) =>
        repository.archiveSection(id, mutation),
      )
    },

    async restoreSection(id, mutation) {
      return mutateSection((repository) =>
        repository.restoreSection(id, mutation),
      )
    },

    async removeSection(id, mutation) {
      const references = await referenceSeed()
      return database.transaction(
        async (transaction): Promise<ServiceSectionRemoveResult> => {
          const repository = await lockedRepository(transaction, references)
          const result = await repository.removeSection(id, mutation)
          if (result.kind === 'removed') {
            await transaction
              .delete(serviceCatalogSections)
              .where(eq(serviceCatalogSections.id, result.id))
          }
          return result
        },
        { isolationLevel: 'serializable' },
      )
    },

    async listItems(query) {
      return (await readRepository()).listItems(query)
    },

    async findItem(id) {
      return (await readRepository()).findItem(id)
    },

    async createItem(input, mutation) {
      return mutateItem((repository) => repository.createItem(input, mutation))
    },

    async updateItem(id, input, mutation) {
      return mutateItem((repository) =>
        repository.updateItem(id, input, mutation),
      )
    },

    async publishItem(id, mutation) {
      return mutateItem((repository) => repository.publishItem(id, mutation))
    },

    async unpublishItem(id, mutation) {
      return mutateItem((repository) => repository.unpublishItem(id, mutation))
    },

    async archiveItem(id, mutation) {
      return mutateItem((repository) => repository.archiveItem(id, mutation))
    },

    async restoreItem(id, mutation) {
      return mutateItem((repository) => repository.restoreItem(id, mutation))
    },

    async removeItem(id, mutation) {
      const references = await referenceSeed()
      return database.transaction(
        async (transaction): Promise<CitizenServiceRemoveResult> => {
          const repository = await lockedRepository(transaction, references)
          const result = await repository.removeItem(id, mutation)
          if (result.kind === 'removed') {
            await transaction
              .delete(citizenServices)
              .where(eq(citizenServices.id, result.id))
          }
          return result
        },
        { isolationLevel: 'serializable' },
      )
    },
  }
}
