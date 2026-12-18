import {
  type CitizenServiceAdminDetail,
  emptyServicesDocument,
  type PublicCitizenServiceSummary,
  type ServiceCatalogSettings,
  type ServiceOwnedLink,
  type ServiceRate,
  type ServiceResponsible,
  type ServiceResponsibleWrite,
  type ServiceSectionAdminDetail,
  type ServiceSectionPresentation,
  type ServiceTemplate,
} from '@dosvit/contracts/services'

import type {
  CitizenServiceMutationResult,
  CitizenServiceRemoveResult,
  InMemoryServicesRepository,
  PreparedCitizenServiceWrite,
  PreparedServiceSectionWrite,
  ServiceSectionMutationResult,
  ServiceSectionRemoveResult,
  ServicesAuditEvent,
  ServicesAuditWriter,
  ServicesMutation,
  ServicesRepositorySeed,
  ServicesStoredObjectSeed,
} from './repository'
import {
  createCitizenServiceAuditEvent,
  createServicesSectionAuditEvent,
  createServicesSettingsAuditEvent,
  toEnterpriseReference,
  toEnterpriseSummary,
} from './repository'

const emptyTimestamp = '1970-01-01T00:00:00.000Z'
const ukrainianCollator = new Intl.Collator('uk-UA', {
  sensitivity: 'base',
  numeric: true,
})

const cloneSettings = (
  settings: ServiceCatalogSettings,
): ServiceCatalogSettings => ({
  ...settings,
  about: structuredClone(settings.about),
})

const cloneSection = (
  section: ServiceSectionAdminDetail,
): ServiceSectionAdminDetail => ({
  ...section,
  welcome: structuredClone(section.welcome),
  responsible: section.responsible ? { ...section.responsible } : null,
})

const cloneItem = (
  item: CitizenServiceAdminDetail,
): CitizenServiceAdminDetail => ({
  ...item,
  section: { ...item.section },
  body: structuredClone(item.body),
  instructions: structuredClone(item.instructions),
  refusal: structuredClone(item.refusal),
  onlineLinks: item.onlineLinks.map((link) => ({ ...link })),
  regulatoryLinks: item.regulatoryLinks.map((link) => ({ ...link })),
  rates: item.rates.map((rate) => ({ ...rate })),
  providerIds: [...item.providerIds],
  relatedDocumentIds: [...item.relatedDocumentIds],
  rateRegulationDocumentIds: [...item.rateRegulationDocumentIds],
  templates: item.templates.map((template) => ({
    ...template,
    object: { ...template.object },
  })),
})

const compareSectionOrder = (
  left: Pick<ServiceSectionAdminDetail, 'sortOrder' | 'title' | 'id'>,
  right: Pick<ServiceSectionAdminDetail, 'sortOrder' | 'title' | 'id'>,
): number =>
  left.sortOrder - right.sortOrder ||
  ukrainianCollator.compare(left.title, right.title) ||
  left.id.localeCompare(right.id)

const compareItemOrder = (
  left: Pick<CitizenServiceAdminDetail, 'sortOrder' | 'title' | 'id'>,
  right: Pick<CitizenServiceAdminDetail, 'sortOrder' | 'title' | 'id'>,
): number =>
  left.sortOrder - right.sortOrder ||
  ukrainianCollator.compare(left.title, right.title) ||
  left.id.localeCompare(right.id)

const compareAdminUpdate = (
  left: { readonly updatedAt: string; readonly id: string },
  right: { readonly updatedAt: string; readonly id: string },
): number =>
  right.updatedAt.localeCompare(left.updatedAt) ||
  left.id.localeCompare(right.id)

const normalizeSearch = (value: string | undefined): string | null => {
  const normalized = value?.trim().toLocaleLowerCase('uk-UA')
  return normalized && normalized.length > 0 ? normalized : null
}

const defaultSettings = (): ServiceCatalogSettings => ({
  about: structuredClone(emptyServicesDocument),
  aboutHtml: '',
  createdAt: emptyTimestamp,
  updatedAt: emptyTimestamp,
})

const cloneSeed = (seed: ServicesRepositorySeed): ServicesRepositorySeed => ({
  ...seed,
  ...(seed.settings ? { settings: cloneSettings(seed.settings) } : {}),
  sections: seed.sections?.map(cloneSection) ?? [],
  items: seed.items?.map(cloneItem) ?? [],
  communityStructureUnits:
    seed.communityStructureUnits?.map((unit) => ({ ...unit })) ?? [],
  ...(seed.selectableCommunityStructureUnitIds
    ? {
        selectableCommunityStructureUnitIds: [
          ...seed.selectableCommunityStructureUnitIds,
        ],
      }
    : {}),
  ...(seed.enterprises
    ? {
        enterprises: seed.enterprises.map((enterprise) => ({
          ...enterprise,
          sector: { ...enterprise.sector },
          ownershipType: { ...enterprise.ownershipType },
        })),
      }
    : {}),
  ...(seed.selectableEnterpriseIds
    ? { selectableEnterpriseIds: [...seed.selectableEnterpriseIds] }
    : {}),
  newsTags: seed.newsTags?.map((tag) => ({ ...tag })) ?? [],
  documentTags: seed.documentTags?.map((tag) => ({ ...tag })) ?? [],
  ...(seed.documents
    ? {
        documents: seed.documents.map((document) => ({
          ...document,
          type: { ...document.type },
        })),
      }
    : {}),
  ...(seed.selectableDocumentIds
    ? { selectableDocumentIds: [...seed.selectableDocumentIds] }
    : {}),
  ...(seed.publicDocumentIds
    ? { publicDocumentIds: [...seed.publicDocumentIds] }
    : {}),
  storedObjects: seed.storedObjects?.map((object) => ({ ...object })) ?? [],
  relatedNewsByTag: structuredClone(seed.relatedNewsByTag ?? {}),
  relatedDocumentsByTag: structuredClone(seed.relatedDocumentsByTag ?? {}),
})

/**
 * One complete municipality Services aggregate. Audit append happens before a
 * candidate snapshot replaces live state, matching transactional rollback.
 */
export const createInMemoryServicesRepository = (
  originalSeed: ServicesRepositorySeed,
  appendAuditEvent?: ServicesAuditWriter['append'],
  generateId: () => string = () => crypto.randomUUID(),
): InMemoryServicesRepository => {
  const seed = cloneSeed(originalSeed)
  let settings = seed.settings
    ? cloneSettings(seed.settings)
    : defaultSettings()
  const sections = new Map(
    (seed.sections ?? []).map((section) => [section.id, cloneSection(section)]),
  )
  const items = new Map(
    (seed.items ?? []).map((item) => [item.id, cloneItem(item)]),
  )
  const units = new Map(
    (seed.communityStructureUnits ?? []).map((unit) => [unit.id, unit]),
  )
  const enterprises = new Map(
    (seed.enterprises ?? []).map((enterprise) => [enterprise.id, enterprise]),
  )
  const newsTags = new Map((seed.newsTags ?? []).map((tag) => [tag.id, tag]))
  const documentTags = new Map(
    (seed.documentTags ?? []).map((tag) => [tag.id, tag]),
  )
  const documents = new Map(
    (seed.documents ?? []).map((document) => [document.id, document]),
  )
  const objects = new Map(
    (seed.storedObjects ?? []).map((object) => [object.id, object]),
  )
  const selectableUnitIds = new Set(
    seed.selectableCommunityStructureUnitIds ??
      (seed.communityStructureUnits ?? []).map((unit) => unit.id),
  )
  const selectableEnterpriseIds = new Set(
    seed.selectableEnterpriseIds ??
      (seed.enterprises ?? [])
        .filter((enterprise) => enterprise.status === 'active')
        .map((enterprise) => enterprise.id),
  )
  const selectableDocumentIds = new Set(
    seed.selectableDocumentIds ??
      (seed.documents ?? []).map((document) => document.id),
  )
  const publicDocumentIds = new Set(
    seed.publicDocumentIds ?? seed.selectableDocumentIds ?? [],
  )
  const relatedNewsByTag = seed.relatedNewsByTag ?? {}
  const relatedDocumentsByTag = seed.relatedDocumentsByTag ?? {}
  const auditEvents: ServicesAuditEvent[] = []

  const recordAudit = async (event: ServicesAuditEvent): Promise<void> => {
    await appendAuditEvent?.(event)
    auditEvents.push(structuredClone(event))
  }

  const currentSectionSummary = (
    sectionId: string,
  ): CitizenServiceAdminDetail['section'] | null => {
    const section = sections.get(sectionId)
    if (!section) {
      return null
    }
    return {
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
    }
  }

  const currentItem = (
    item: CitizenServiceAdminDetail,
  ): CitizenServiceAdminDetail => {
    const section = currentSectionSummary(item.section.id)
    if (!section) {
      throw new Error(
        `Citizen service ${item.id} references missing section ${item.section.id}.`,
      )
    }
    return cloneItem({ ...item, section })
  }

  const rootFor = (
    section: ServiceSectionAdminDetail,
  ): ServiceSectionAdminDetail | null => {
    if (section.parentId === null) {
      return section
    }
    return sections.get(section.parentId) ?? null
  }

  const presentation = (
    section: ServiceSectionAdminDetail,
  ): ServiceSectionPresentation | null => {
    const root = rootFor(section)
    if (!root?.iconKey) {
      return null
    }
    return {
      id: section.id,
      slug: section.slug,
      title: section.title,
      iconKey: root.iconKey,
      sortOrder: section.sortOrder,
      publicPath: `/services/${section.slug}`,
    }
  }

  const publicEligibleSection = (
    section: ServiceSectionAdminDetail | undefined,
  ): section is ServiceSectionAdminDetail => {
    if (!section || section.state !== 'published') {
      return false
    }
    const root = rootFor(section)
    return root?.state === 'published' && root.iconKey !== null
  }

  const publicEligibleItem = (item: CitizenServiceAdminDetail): boolean =>
    item.state === 'published' &&
    publicEligibleSection(sections.get(item.section.id))

  const publicSummary = (
    item: CitizenServiceAdminDetail,
  ): PublicCitizenServiceSummary | null => {
    const section = sections.get(item.section.id)
    if (!section || !publicEligibleItem(item)) {
      return null
    }
    if (item.kind === 'external') {
      return item.externalUrl
        ? {
            id: item.id,
            kind: 'external',
            title: item.title,
            sortOrder: item.sortOrder,
            externalUrl: item.externalUrl,
          }
        : null
    }
    return item.slug
      ? {
          id: item.id,
          kind: 'internal',
          title: item.title,
          sortOrder: item.sortOrder,
          slug: item.slug,
          publicPath: `/services/${section.slug}/${item.slug}`,
        }
      : null
  }

  const summariesForSection = (
    sectionId: string,
  ): PublicCitizenServiceSummary[] =>
    [...items.values()]
      .filter((item) => item.section.id === sectionId)
      .sort(compareItemOrder)
      .flatMap((item) => {
        const summary = publicSummary(item)
        return summary ? [summary] : []
      })

  const resolveResponsible = (
    responsible: ServiceResponsibleWrite | null,
  ): ServiceResponsible | null => {
    if (!responsible) {
      return null
    }
    if (responsible.kind === 'community-structure-unit') {
      const unit = units.get(responsible.id)
      return unit
        ? { kind: 'community-structure-unit', unit: { ...unit } }
        : null
    }
    const enterprise = enterprises.get(responsible.id)
    return enterprise
      ? {
          kind: 'enterprise',
          enterprise: toEnterpriseReference(enterprise),
        }
      : null
  }

  const validateSection = (
    id: string | null,
    input: PreparedServiceSectionWrite,
  ): Exclude<
    ServiceSectionMutationResult,
    { readonly kind: 'saved' }
  > | null => {
    const current = id ? sections.get(id) : undefined
    if (
      [...sections.values()].some(
        (section) => section.id !== id && section.slug === input.slug,
      )
    ) {
      return { kind: 'slug-conflict' }
    }
    if (input.parentId === id) {
      return { kind: 'invalid-hierarchy' }
    }
    if (input.parentId) {
      const parent = sections.get(input.parentId)
      if (
        !parent ||
        parent.parentId !== null ||
        parent.state === 'archived' ||
        [...sections.values()].some(
          (section) => section.parentId === id && section.id !== input.parentId,
        )
      ) {
        return parent ? { kind: 'invalid-hierarchy' } : { kind: 'not-found' }
      }
    }
    if (
      input.responsible?.kind === 'community-structure-unit' &&
      !units.has(input.responsible.id)
    ) {
      return { kind: 'reference-not-found' }
    }
    if (
      input.responsible?.kind === 'enterprise' &&
      !enterprises.has(input.responsible.id)
    ) {
      return { kind: 'reference-not-found' }
    }
    if (input.newsTagId && !newsTags.has(input.newsTagId)) {
      return { kind: 'reference-not-found' }
    }
    if (input.documentTagId && !documentTags.has(input.documentTagId)) {
      return { kind: 'reference-not-found' }
    }

    const retainedResponsible =
      current?.responsible?.kind === input.responsible?.kind &&
      current?.responsible?.id === input.responsible?.id
    const inactiveResponsible =
      input.responsible?.kind === 'community-structure-unit'
        ? !selectableUnitIds.has(input.responsible.id)
        : input.responsible?.kind === 'enterprise'
          ? !selectableEnterpriseIds.has(input.responsible.id)
          : false
    const inactiveDocumentTag =
      input.documentTagId !== null &&
      documentTags.get(input.documentTagId)?.isActive === false &&
      current?.documentTagId !== input.documentTagId
    if ((inactiveResponsible && !retainedResponsible) || inactiveDocumentTag) {
      return { kind: 'inactive-reference' }
    }
    return null
  }

  const saveSection = async (
    previous: ServiceSectionAdminDetail | null,
    section: ServiceSectionAdminDetail,
    action: Extract<ServicesAuditEvent['action'], `services.section.${string}`>,
    mutation: ServicesMutation,
  ): Promise<ServiceSectionMutationResult> => {
    await recordAudit(
      createServicesSectionAuditEvent(action, previous, section, mutation),
    )
    sections.set(section.id, cloneSection(section))
    return { kind: 'saved', section: cloneSection(section) }
  }

  const transitionSection = async (
    id: string,
    state: 'published' | 'draft' | 'archived',
    action: Extract<ServicesAuditEvent['action'], `services.section.${string}`>,
    mutation: ServicesMutation,
  ): Promise<ServiceSectionMutationResult> => {
    const previous = sections.get(id)
    if (!previous) {
      return { kind: 'not-found' }
    }
    const valid =
      (state === 'published' && previous.state === 'draft') ||
      (state === 'draft' &&
        (previous.state === 'published' || previous.state === 'archived')) ||
      (state === 'archived' && previous.state !== 'archived')
    if (!valid) {
      return { kind: 'invalid-state' }
    }
    if (
      state === 'published' &&
      previous.parentId === null &&
      !previous.iconKey
    ) {
      return { kind: 'invalid-hierarchy' }
    }
    if (state === 'archived') {
      const hasPublishedDescendants =
        [...sections.values()].some(
          (section) => section.parentId === id && section.state === 'published',
        ) ||
        [...items.values()].some(
          (item) =>
            item.state === 'published' &&
            (item.section.id === id ||
              sections.get(item.section.id)?.parentId === id),
        )
      if (hasPublishedDescendants) {
        return { kind: 'in-use' }
      }
    }
    const timestamp = mutation.occurredAt.toISOString()
    return saveSection(
      previous,
      {
        ...previous,
        state,
        updatedAt: timestamp,
        archivedAt: state === 'archived' ? timestamp : null,
      },
      action,
      mutation,
    )
  }

  const validateItem = (
    id: string | null,
    input: PreparedCitizenServiceWrite,
  ): Exclude<
    CitizenServiceMutationResult,
    { readonly kind: 'saved' }
  > | null => {
    const current = id ? items.get(id) : undefined
    const section = sections.get(input.sectionId)
    if (!section || section.state === 'archived') {
      return { kind: 'reference-not-found' }
    }
    if (
      input.slug &&
      [...items.values()].some(
        (item) => item.id !== id && item.slug === input.slug,
      )
    ) {
      return { kind: 'slug-conflict' }
    }
    if (
      input.providerIds.some((providerId) => !enterprises.has(providerId)) ||
      [...input.relatedDocumentIds, ...input.rateRegulationDocumentIds].some(
        (documentId) => !documents.has(documentId),
      )
    ) {
      return { kind: 'reference-not-found' }
    }

    const retainedProviderIds = new Set(current?.providerIds ?? [])
    const retainedDocumentIds = new Set([
      ...(current?.relatedDocumentIds ?? []),
      ...(current?.rateRegulationDocumentIds ?? []),
    ])
    if (
      input.providerIds.some(
        (providerId) =>
          !selectableEnterpriseIds.has(providerId) &&
          !retainedProviderIds.has(providerId),
      ) ||
      [...input.relatedDocumentIds, ...input.rateRegulationDocumentIds].some(
        (documentId) =>
          !selectableDocumentIds.has(documentId) &&
          !retainedDocumentIds.has(documentId),
      )
    ) {
      return { kind: 'inactive-reference' }
    }

    const currentTemplates = new Map(
      (current?.templates ?? []).map((template) => [template.id, template]),
    )
    const nestedIdsOwnedElsewhere = new Set(
      [...items.values()]
        .filter((item) => item.id !== id)
        .flatMap((item) => item.templates.map((template) => template.id)),
    )
    for (const template of input.templates) {
      if (
        template.id &&
        (nestedIdsOwnedElsewhere.has(template.id) ||
          !currentTemplates.has(template.id))
      ) {
        return { kind: 'nested-id-conflict' }
      }
      const object = objects.get(template.objectId)
      const retainedObjectId = template.id
        ? currentTemplates.get(template.id)?.objectId
        : null
      if (
        !object ||
        object.municipalityId !== seed.municipalityId ||
        object.ownerFeature !== 'services' ||
        (object.state !== 'ready' && retainedObjectId !== object.id)
      ) {
        return { kind: 'object-not-ready' }
      }
    }
    return null
  }

  const orderedLinks = (
    input: PreparedCitizenServiceWrite['onlineLinks'],
    current: readonly ServiceOwnedLink[],
    timestamp: string,
  ): ServiceOwnedLink[] => {
    const currentById = new Map(current.map((link) => [link.id, link]))
    return input
      .map((link) => {
        const previous = link.id ? currentById.get(link.id) : undefined
        return {
          ...link,
          id: previous?.id ?? generateId(),
          createdAt: previous?.createdAt ?? timestamp,
          updatedAt: timestamp,
        }
      })
      .sort((left, right) => left.sortOrder - right.sortOrder)
  }

  const orderedRates = (
    input: PreparedCitizenServiceWrite['rates'],
    current: readonly ServiceRate[],
    timestamp: string,
  ): ServiceRate[] => {
    const currentById = new Map(current.map((rate) => [rate.id, rate]))
    return input
      .map((rate) => {
        const previous = rate.id ? currentById.get(rate.id) : undefined
        return {
          ...rate,
          id: previous?.id ?? generateId(),
          createdAt: previous?.createdAt ?? timestamp,
          updatedAt: timestamp,
        }
      })
      .sort((left, right) => left.sortOrder - right.sortOrder)
  }

  const orderedTemplates = (
    input: PreparedCitizenServiceWrite['templates'],
    current: readonly ServiceTemplate[],
    timestamp: string,
  ): ServiceTemplate[] => {
    const currentById = new Map(
      current.map((template) => [template.id, template]),
    )
    return input
      .map((template) => {
        const previous = template.id ? currentById.get(template.id) : undefined
        const object = objects.get(template.objectId)
        if (!object) {
          throw new Error(
            `Validated Services object ${template.objectId} is missing.`,
          )
        }
        return {
          ...template,
          id: previous?.id ?? generateId(),
          object: {
            id: object.id,
            originalName: object.originalName,
            mediaType: object.mediaType,
            sizeBytes: object.sizeBytes,
            state: object.state,
          },
          createdAt: previous?.createdAt ?? timestamp,
          updatedAt: timestamp,
        }
      })
      .sort((left, right) => left.sortOrder - right.sortOrder)
  }

  const itemFromWrite = (
    id: string,
    previous: CitizenServiceAdminDetail | null,
    input: PreparedCitizenServiceWrite,
    mutation: ServicesMutation,
  ): CitizenServiceAdminDetail => {
    const section = currentSectionSummary(input.sectionId)
    if (!section) {
      throw new Error(
        `Validated Services section ${input.sectionId} is missing.`,
      )
    }
    const timestamp = mutation.occurredAt.toISOString()
    const rates = orderedRates(input.rates, previous?.rates ?? [], timestamp)
    return {
      id,
      state: previous?.state ?? 'draft',
      kind: input.kind,
      section,
      slug: input.slug,
      externalUrl: input.externalUrl,
      title: input.title,
      sortOrder: input.sortOrder,
      createdAt: previous?.createdAt ?? timestamp,
      updatedAt: timestamp,
      archivedAt: previous?.archivedAt ?? null,
      body: structuredClone(input.body),
      bodyHtml: input.bodyHtml,
      instructions: structuredClone(input.instructions),
      instructionsHtml: input.instructionsHtml,
      serviceTerm: input.serviceTerm,
      refusal: structuredClone(input.refusal),
      refusalHtml: input.refusalHtml,
      resultText: input.resultText,
      mapUrl: input.mapUrl,
      onlineLinks: orderedLinks(
        input.onlineLinks,
        previous?.onlineLinks ?? [],
        timestamp,
      ),
      regulatoryLinks: orderedLinks(
        input.regulatoryLinks,
        previous?.regulatoryLinks ?? [],
        timestamp,
      ),
      rates,
      ratesUpdatedAt: rates.reduce<string | null>(
        (latest, rate) =>
          !latest || rate.updatedAt > latest ? rate.updatedAt : latest,
        null,
      ),
      providerIds: [...input.providerIds],
      relatedDocumentIds: [...input.relatedDocumentIds],
      rateRegulationDocumentIds: [...input.rateRegulationDocumentIds],
      templates: orderedTemplates(
        input.templates,
        previous?.templates ?? [],
        timestamp,
      ),
    }
  }

  const saveItem = async (
    previous: CitizenServiceAdminDetail | null,
    item: CitizenServiceAdminDetail,
    action: Extract<ServicesAuditEvent['action'], `services.item.${string}`>,
    mutation: ServicesMutation,
  ): Promise<CitizenServiceMutationResult> => {
    await recordAudit(
      createCitizenServiceAuditEvent(action, previous, item, mutation),
    )
    items.set(item.id, cloneItem(item))
    return { kind: 'saved', item: currentItem(item) }
  }

  const transitionItem = async (
    id: string,
    state: 'published' | 'draft' | 'archived',
    action: Extract<ServicesAuditEvent['action'], `services.item.${string}`>,
    mutation: ServicesMutation,
  ): Promise<CitizenServiceMutationResult> => {
    const previous = items.get(id)
    if (!previous) {
      return { kind: 'not-found' }
    }
    const valid =
      (state === 'published' && previous.state === 'draft') ||
      (state === 'draft' &&
        (previous.state === 'published' || previous.state === 'archived')) ||
      (state === 'archived' && previous.state !== 'archived')
    if (!valid) {
      return { kind: 'invalid-state' }
    }
    if (state === 'published') {
      const section = sections.get(previous.section.id)
      const objectReady = previous.templates.every(
        (template) => objects.get(template.objectId)?.state === 'ready',
      )
      if (!section || section.state === 'archived') {
        return { kind: 'reference-not-found' }
      }
      if (!objectReady) {
        return { kind: 'object-not-ready' }
      }
    }
    const timestamp = mutation.occurredAt.toISOString()
    return saveItem(
      previous,
      {
        ...currentItem(previous),
        state,
        updatedAt: timestamp,
        archivedAt: state === 'archived' ? timestamp : null,
      },
      action,
      mutation,
    )
  }

  return {
    async catalog() {
      const roots = [...sections.values()]
        .filter(
          (section) =>
            section.parentId === null && publicEligibleSection(section),
        )
        .sort(compareSectionOrder)
        .flatMap((root) => {
          const rootPresentation = presentation(root)
          if (!rootPresentation) {
            return []
          }
          const children = [...sections.values()]
            .filter(
              (section) =>
                section.parentId === root.id && publicEligibleSection(section),
            )
            .sort(compareSectionOrder)
            .flatMap((section) => {
              const sectionPresentation = presentation(section)
              const services = summariesForSection(section.id)
              return sectionPresentation && services.length > 0
                ? [{ section: sectionPresentation, services }]
                : []
            })
          return [
            {
              section: rootPresentation,
              services: summariesForSection(root.id),
              children,
            },
          ]
        })
      return { aboutHtml: settings.aboutHtml, sections: roots }
    },

    async findPublicSection(slug) {
      const section = [...sections.values()].find(
        (candidate) => candidate.slug === slug,
      )
      if (!publicEligibleSection(section)) {
        return null
      }
      const root = rootFor(section)
      const sectionPresentation = presentation(section)
      const rootPresentation = root ? presentation(root) : null
      if (!root || !sectionPresentation || !rootPresentation) {
        return null
      }
      const children =
        section.parentId === null
          ? [...sections.values()]
              .filter(
                (candidate) =>
                  candidate.parentId === section.id &&
                  publicEligibleSection(candidate),
              )
              .sort(compareSectionOrder)
              .flatMap((candidate) => {
                const childPresentation = presentation(candidate)
                return childPresentation
                  ? [
                      {
                        section: childPresentation,
                        services: summariesForSection(candidate.id),
                      },
                    ]
                  : []
              })
          : []
      return {
        section: {
          ...sectionPresentation,
          welcomeHtml: section.welcomeHtml,
        },
        root: rootPresentation,
        services: summariesForSection(section.id),
        children,
        responsible: resolveResponsible(section.responsible),
        relatedNews: section.newsTagId
          ? structuredClone(relatedNewsByTag[section.newsTagId] ?? []).slice(
              0,
              20,
            )
          : [],
        relatedDocuments: section.documentTagId
          ? structuredClone(
              relatedDocumentsByTag[section.documentTagId] ?? [],
            ).slice(0, 20)
          : [],
      }
    },

    async findPublic(sectionSlug, serviceSlug) {
      const item = [...items.values()].find(
        (candidate) =>
          candidate.kind === 'internal' && candidate.slug === serviceSlug,
      )
      if (!item || !publicEligibleItem(item)) {
        return null
      }
      const section = sections.get(item.section.id)
      if (!section || section.slug !== sectionSlug) {
        return null
      }
      const root = rootFor(section)
      const sectionPresentation = presentation(section)
      const rootPresentation = root ? presentation(root) : null
      if (!root || !sectionPresentation || !rootPresentation || !item.slug) {
        return null
      }
      return {
        id: item.id,
        kind: 'internal',
        slug: item.slug,
        title: item.title,
        publicPath: `/services/${section.slug}/${item.slug}`,
        section: sectionPresentation,
        root: rootPresentation,
        bodyHtml: item.bodyHtml,
        instructionsHtml: item.instructionsHtml,
        serviceTerm: item.serviceTerm,
        refusalHtml: item.refusalHtml,
        resultText: item.resultText,
        mapUrl: item.mapUrl,
        onlineLinks: item.onlineLinks.map((link) => ({ ...link })),
        regulatoryLinks: item.regulatoryLinks.map((link) => ({ ...link })),
        rates: item.rates.map((rate) => ({ ...rate })),
        ratesUpdatedAt: item.ratesUpdatedAt,
        providers: item.providerIds.flatMap((providerId, sortOrder) => {
          const enterprise = enterprises.get(providerId)
          return enterprise
            ? [{ enterprise: toEnterpriseSummary(enterprise), sortOrder }]
            : []
        }),
        relatedDocuments: item.relatedDocumentIds.flatMap((documentId) => {
          const document = documents.get(documentId)
          return document && publicDocumentIds.has(documentId)
            ? [{ ...document, type: { ...document.type } }]
            : []
        }),
        rateRegulationDocuments: item.rateRegulationDocumentIds.flatMap(
          (documentId) => {
            const document = documents.get(documentId)
            return document && publicDocumentIds.has(documentId)
              ? [{ ...document, type: { ...document.type } }]
              : []
          },
        ),
        templates: item.templates
          .filter((template) => template.object.state === 'ready')
          .map((template) => ({
            ...template,
            object: { ...template.object },
          })),
        updatedAt: item.updatedAt,
      }
    },

    async findPublicTemplate(relationId) {
      for (const item of items.values()) {
        if (
          item.kind !== 'internal' ||
          !publicEligibleItem(item) ||
          !item.templates.some((template) => template.id === relationId)
        ) {
          continue
        }
        const template = item.templates.find(
          (candidate) => candidate.id === relationId,
        )
        const object = template ? objects.get(template.objectId) : undefined
        if (!template || !object || object.state !== 'ready') {
          return null
        }
        return {
          relationId,
          objectId: object.id,
          objectKey: object.objectKey,
          originalName: object.originalName,
          mediaType: object.mediaType,
          sizeBytes: object.sizeBytes,
        }
      }
      return null
    },

    async getSettings() {
      return cloneSettings(settings)
    },

    async updateSettings(input, mutation) {
      await recordAudit(createServicesSettingsAuditEvent(mutation))
      const timestamp = mutation.occurredAt.toISOString()
      settings = {
        about: structuredClone(input.about),
        aboutHtml: input.aboutHtml,
        createdAt:
          settings.createdAt === emptyTimestamp
            ? timestamp
            : settings.createdAt,
        updatedAt: timestamp,
      }
      return cloneSettings(settings)
    },

    async adminReferences() {
      return {
        dependencies: {
          communityStructureEnabled: true,
          enterprisesRegistryEnabled: true,
          newsEnabled: true,
          documentsEnabled: true,
        },
        rootSections: [...sections.values()]
          .filter((section) => section.parentId === null)
          .sort(compareSectionOrder)
          .map((section) => {
            const {
              welcome: _welcome,
              welcomeHtml: _welcomeHtml,
              responsible: _responsible,
              newsTagId: _newsTagId,
              documentTagId: _documentTagId,
              ...summary
            } = cloneSection(section)
            return summary
          }),
        communityStructureUnits: [...units.values()]
          .map((unit) => ({ ...unit }))
          .sort(
            (left, right) =>
              ukrainianCollator.compare(left.label, right.label) ||
              left.id.localeCompare(right.id),
          ),
        enterprises: [...enterprises.values()]
          .map(toEnterpriseReference)
          .sort(
            (left, right) =>
              ukrainianCollator.compare(left.title, right.title) ||
              left.id.localeCompare(right.id),
          ),
        newsTags: [...newsTags.values()].map((tag) => ({ ...tag })),
        documentTags: [...documentTags.values()].map((tag) => ({ ...tag })),
        documents: [...documents.values()].map((document) => ({
          ...document,
          type: { ...document.type },
        })),
      }
    },

    async listSections(query) {
      const search = normalizeSearch(query.search)
      const filtered = [...sections.values()]
        .filter(
          (section) =>
            (!search ||
              `${section.title} ${section.slug}`
                .toLocaleLowerCase('uk-UA')
                .includes(search)) &&
            (!query.state || section.state === query.state) &&
            (query.parentId === undefined ||
              section.parentId === query.parentId),
        )
        .sort(compareAdminUpdate)
      const offset = (query.page - 1) * query.pageSize
      return {
        items: filtered
          .slice(offset, offset + query.pageSize)
          .map((section) => {
            const {
              welcome: _welcome,
              welcomeHtml: _welcomeHtml,
              responsible: _responsible,
              newsTagId: _newsTagId,
              documentTagId: _documentTagId,
              ...summary
            } = cloneSection(section)
            return summary
          }),
        page: query.page,
        pageSize: query.pageSize,
        total: filtered.length,
      }
    },

    async findSection(id) {
      const section = sections.get(id)
      return section ? cloneSection(section) : null
    },

    async createSection(input, mutation) {
      const conflict = validateSection(null, input)
      if (conflict) {
        return conflict
      }
      const timestamp = mutation.occurredAt.toISOString()
      return saveSection(
        null,
        {
          id: generateId(),
          state: 'draft',
          slug: input.slug,
          title: input.title,
          welcome: structuredClone(input.welcome),
          welcomeHtml: input.welcomeHtml,
          iconKey: input.iconKey,
          sortOrder: input.sortOrder,
          parentId: input.parentId,
          responsible: input.responsible ? { ...input.responsible } : null,
          newsTagId: input.newsTagId,
          documentTagId: input.documentTagId,
          createdAt: timestamp,
          updatedAt: timestamp,
          archivedAt: null,
        },
        'services.section.created',
        mutation,
      )
    },

    async updateSection(id, input, mutation) {
      const previous = sections.get(id)
      if (!previous) {
        return { kind: 'not-found' }
      }
      if (previous.state === 'archived') {
        return { kind: 'invalid-state' }
      }
      const conflict = validateSection(id, input)
      if (conflict) {
        return conflict
      }
      return saveSection(
        previous,
        {
          ...previous,
          ...input,
          welcome: structuredClone(input.welcome),
          responsible: input.responsible ? { ...input.responsible } : null,
          updatedAt: mutation.occurredAt.toISOString(),
        },
        'services.section.updated',
        mutation,
      )
    },

    async publishSection(id, mutation) {
      return transitionSection(
        id,
        'published',
        'services.section.published',
        mutation,
      )
    },

    async unpublishSection(id, mutation) {
      return transitionSection(
        id,
        'draft',
        'services.section.unpublished',
        mutation,
      )
    },

    async archiveSection(id, mutation) {
      return transitionSection(
        id,
        'archived',
        'services.section.archived',
        mutation,
      )
    },

    async restoreSection(id, mutation) {
      return transitionSection(
        id,
        'draft',
        'services.section.restored',
        mutation,
      )
    },

    async removeSection(id, mutation): Promise<ServiceSectionRemoveResult> {
      const section = sections.get(id)
      if (!section) {
        return { kind: 'not-found' }
      }
      if (section.state !== 'archived') {
        return { kind: 'invalid-state' }
      }
      if (
        [...sections.values()].some((value) => value.parentId === id) ||
        [...items.values()].some((item) => item.section.id === id)
      ) {
        return { kind: 'in-use' }
      }
      await recordAudit(
        createServicesSectionAuditEvent(
          'services.section.removed',
          section,
          section,
          mutation,
        ),
      )
      sections.delete(id)
      return { kind: 'removed', id }
    },

    async listItems(query) {
      const search = normalizeSearch(query.search)
      const filtered = [...items.values()]
        .map(currentItem)
        .filter(
          (item) =>
            (!search ||
              `${item.title} ${item.slug ?? ''}`
                .toLocaleLowerCase('uk-UA')
                .includes(search)) &&
            (!query.state || item.state === query.state) &&
            (!query.kind || item.kind === query.kind) &&
            (!query.sectionId || item.section.id === query.sectionId),
        )
        .sort(compareAdminUpdate)
      const offset = (query.page - 1) * query.pageSize
      return {
        items: filtered
          .slice(offset, offset + query.pageSize)
          .map(
            ({
              body: _body,
              bodyHtml: _bodyHtml,
              instructions: _instructions,
              instructionsHtml: _instructionsHtml,
              serviceTerm: _serviceTerm,
              refusal: _refusal,
              refusalHtml: _refusalHtml,
              resultText: _resultText,
              mapUrl: _mapUrl,
              onlineLinks: _onlineLinks,
              regulatoryLinks: _regulatoryLinks,
              rates: _rates,
              ratesUpdatedAt: _ratesUpdatedAt,
              providerIds: _providerIds,
              relatedDocumentIds: _relatedDocumentIds,
              rateRegulationDocumentIds: _rateRegulationDocumentIds,
              templates: _templates,
              ...item
            }) => item,
          ),
        page: query.page,
        pageSize: query.pageSize,
        total: filtered.length,
      }
    },

    async findItem(id) {
      const item = items.get(id)
      return item ? currentItem(item) : null
    },

    async createItem(input, mutation) {
      const conflict = validateItem(null, input)
      if (conflict) {
        return conflict
      }
      const item = itemFromWrite(generateId(), null, input, mutation)
      return saveItem(null, item, 'services.item.created', mutation)
    },

    async updateItem(id, input, mutation) {
      const previous = items.get(id)
      if (!previous) {
        return { kind: 'not-found' }
      }
      if (previous.state === 'archived') {
        return { kind: 'invalid-state' }
      }
      const conflict = validateItem(id, input)
      if (conflict) {
        return conflict
      }
      return saveItem(
        previous,
        itemFromWrite(id, currentItem(previous), input, mutation),
        'services.item.updated',
        mutation,
      )
    },

    async publishItem(id, mutation) {
      return transitionItem(
        id,
        'published',
        'services.item.published',
        mutation,
      )
    },

    async unpublishItem(id, mutation) {
      return transitionItem(id, 'draft', 'services.item.unpublished', mutation)
    },

    async archiveItem(id, mutation) {
      return transitionItem(id, 'archived', 'services.item.archived', mutation)
    },

    async restoreItem(id, mutation) {
      return transitionItem(id, 'draft', 'services.item.restored', mutation)
    },

    async removeItem(id, mutation): Promise<CitizenServiceRemoveResult> {
      const item = items.get(id)
      if (!item) {
        return { kind: 'not-found' }
      }
      if (item.state !== 'archived') {
        return { kind: 'invalid-state' }
      }
      await recordAudit(
        createCitizenServiceAuditEvent(
          'services.item.removed',
          item,
          currentItem(item),
          mutation,
        ),
      )
      items.delete(id)
      return { kind: 'removed', id }
    },

    listAuditEvents() {
      return auditEvents.map((event) => structuredClone(event))
    },
  }
}
