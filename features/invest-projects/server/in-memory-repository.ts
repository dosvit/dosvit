import type {
  InvestmentProjectAddress,
  InvestmentProjectCategory,
  InvestmentProjectDateOnly,
  InvestmentProjectDocument,
  InvestmentProjectFacets,
  InvestmentProjectFundingSource,
  InvestmentProjectGalleryItem,
  InvestmentProjectLifecycle,
  InvestmentProjectStatistics,
  InvestmentProjectStoredObject,
  InvestmentProjectTag,
} from '@dosvit/contracts/invest-projects'
import { calculateInvestmentProjectProgress } from './progress'
import {
  compareInvestmentProjectsAdmin,
  compareInvestmentProjectsPublic,
  type InvestmentProjectFilterDimension,
  matchesInvestmentProjectFilters,
  toInvestmentProjectAdminDetail,
  toInvestmentProjectAdminListItem,
  toInvestmentProjectPublicCard,
  toInvestmentProjectPublicDetail,
} from './project-query'
import type {
  InMemoryInvestmentProjectsRepository,
  InvestmentProjectAuditEvent,
  InvestmentProjectAuditWriter,
  InvestmentProjectDictionaryMutationResult,
  InvestmentProjectMutation,
  InvestmentProjectMutationResult,
  InvestmentProjectRecord,
  InvestmentProjectStoredObjectSeed,
  InvestmentProjectsRepositorySeed,
  InvestmentProjectTagMutationResult,
} from './repository'
import type { PreparedInvestmentProjectWrite } from './rich-text-policy'
import { isInvestmentProjectPublic } from './visibility'

const ukrainianCollator = new Intl.Collator('uk-UA', {
  sensitivity: 'base',
  numeric: true,
})

const cloneRecord = (
  record: InvestmentProjectRecord,
): InvestmentProjectRecord => structuredClone(record)

const normalizeName = (value: string): string =>
  value.trim().toLocaleLowerCase('uk-UA')

const pageCount = (total: number, perPage: number): number =>
  total === 0 ? 0 : Math.ceil(total / perPage)

const countPublishedProjects = (
  projects: ReadonlyMap<string, InvestmentProjectRecord>,
  predicate: (project: InvestmentProjectRecord) => boolean,
): number =>
  [...projects.values()].filter(
    (project) => project.lifecycle === 'published' && predicate(project),
  ).length

type ResolvedWrite = {
  readonly category: InvestmentProjectCategory
  readonly fundingSource: InvestmentProjectFundingSource | null
  readonly tags: readonly InvestmentProjectTag[]
  readonly cover: InvestmentProjectStoredObject | null
  readonly galleryObjects: ReadonlyMap<string, InvestmentProjectStoredObject>
  readonly documentObjects: ReadonlyMap<string, InvestmentProjectStoredObject>
}

type WriteValidation =
  | { readonly kind: 'valid'; readonly references: ResolvedWrite }
  | Exclude<
      InvestmentProjectMutationResult,
      { readonly kind: 'saved'; readonly project: unknown }
    >

export type InMemoryInvestmentProjectsRepositoryOptions = {
  readonly appendAuditEvent?: InvestmentProjectAuditWriter['append']
  readonly createId?: () => string
}

const createAuditEvent = (
  action: InvestmentProjectAuditEvent['action'],
  targetType: InvestmentProjectAuditEvent['target']['type'],
  targetId: string,
  previousRevision: number | null,
  revision: number,
  previousLifecycle: InvestmentProjectLifecycle | null,
  lifecycle: InvestmentProjectLifecycle | null,
  affectedPublishedProjects: number,
  mutation: InvestmentProjectMutation,
): InvestmentProjectAuditEvent => ({
  actor: {
    kind: 'authenticated',
    ...mutation.actor,
  },
  requestId: mutation.requestId,
  featureKey: 'invest-projects',
  action,
  target: {
    type: targetType,
    id: targetId,
  },
  details: {
    previousRevision,
    revision,
    previousLifecycle,
    lifecycle,
    affectedPublishedProjects,
  },
  occurredAt: mutation.occurredAt,
})

/**
 * A complete single-municipality domain repository used by contract, router,
 * and isolation tests. It intentionally models transaction ordering: audit is
 * appended before any in-memory state is swapped.
 */
export const createInMemoryInvestmentProjectsRepository = (
  seed: InvestmentProjectsRepositorySeed,
  options: InMemoryInvestmentProjectsRepositoryOptions = {},
): InMemoryInvestmentProjectsRepository => {
  const categories = new Map(
    (seed.categories ?? []).map((item) => [item.id, structuredClone(item)]),
  )
  const fundingSources = new Map(
    (seed.fundingSources ?? []).map((item) => [item.id, structuredClone(item)]),
  )
  const tags = new Map(
    (seed.tags ?? []).map((item) => [item.id, structuredClone(item)]),
  )
  const storedObjects = new Map(
    (seed.storedObjects ?? []).map((item) => [item.id, structuredClone(item)]),
  )
  const projects = new Map(
    (seed.projects ?? []).map((item) => [item.id, cloneRecord(item)]),
  )
  const territorialUnitIds = new Set(seed.territorialUnitIds ?? [])
  const auditEvents: InvestmentProjectAuditEvent[] = []
  const createId = options.createId ?? (() => crypto.randomUUID())

  const recordAudit = async (
    event: InvestmentProjectAuditEvent,
  ): Promise<void> => {
    await options.appendAuditEvent?.(event)
    auditEvents.push(structuredClone(event))
  }

  const publicProjects = (): InvestmentProjectRecord[] =>
    [...projects.values()].filter(isInvestmentProjectPublic)

  const storedObjectForWrite = (
    id: string,
  ): InvestmentProjectStoredObjectSeed | null => storedObjects.get(id) ?? null

  const hasNestedIdCollision = (
    nestedId: string,
    projectId: string | null,
  ): boolean =>
    [...projects.values()].some(
      (project) =>
        project.id !== projectId &&
        (project.addresses.some((item) => item.id === nestedId) ||
          project.galleryItems.some((item) => item.id === nestedId) ||
          project.documents.some((item) => item.id === nestedId)),
    )

  const validateWrite = (
    input: PreparedInvestmentProjectWrite,
    projectId: string | null,
  ): WriteValidation => {
    const category = categories.get(input.categoryId)
    const fundingSource =
      input.fundingSourceId === null
        ? null
        : fundingSources.get(input.fundingSourceId)
    const selectedTags = input.tagIds.map((id) => tags.get(id))
    if (
      !category ||
      fundingSource === undefined ||
      selectedTags.some((item) => item === undefined)
    ) {
      return { kind: 'reference-not-found' }
    }

    const invalidTerritorialUnit = input.addresses.some(
      (address) =>
        address.territorialUnitId !== null &&
        !territorialUnitIds.has(address.territorialUnitId),
    )
    if (invalidTerritorialUnit) {
      return { kind: 'reference-not-found' }
    }

    const nestedIds = [
      ...input.addresses.map((item) => item.id),
      ...input.galleryItems.map((item) => item.id),
      ...input.documents.map((item) => item.id),
    ].filter((id): id is string => id !== undefined)
    if (nestedIds.some((id) => hasNestedIdCollision(id, projectId))) {
      return { kind: 'nested-id-conflict' }
    }

    const attachmentIds = [
      ...(input.coverObjectId ? [input.coverObjectId] : []),
      ...input.galleryItems.map((item) => item.objectId),
      ...input.documents.map((item) => item.objectId),
    ]
    const attachments = attachmentIds.map(storedObjectForWrite)
    if (attachments.some((item) => item === null)) {
      return { kind: 'reference-not-found' }
    }
    const invalidAttachment = attachments.some(
      (item) =>
        item?.municipalityId !== seed.municipalityId ||
        item.ownerFeature !== 'invest-projects' ||
        !item.isReady,
    )
    if (invalidAttachment) {
      return { kind: 'object-not-ready' }
    }

    const objectMap = new Map(
      attachments
        .filter((item): item is InvestmentProjectStoredObjectSeed => !!item)
        .map((item) => [
          item.id,
          {
            id: item.id,
            originalName: item.originalName,
            mediaType: item.mediaType,
            sizeBytes: item.sizeBytes,
            downloadUrl: item.downloadUrl,
            imageUrl: item.imageUrl,
          },
        ]),
    )
    return {
      kind: 'valid',
      references: {
        category: structuredClone(category),
        fundingSource: structuredClone(fundingSource ?? null),
        tags: selectedTags
          .filter((item): item is InvestmentProjectTag => !!item)
          .map((item) => structuredClone(item)),
        cover:
          input.coverObjectId === null
            ? null
            : structuredClone(objectMap.get(input.coverObjectId) ?? null),
        galleryObjects: objectMap,
        documentObjects: objectMap,
      },
    }
  }

  const requireObject = (
    objects: ReadonlyMap<string, InvestmentProjectStoredObject>,
    id: string,
  ): InvestmentProjectStoredObject => {
    const object = objects.get(id)
    if (!object) {
      throw new Error(`Validated Investment Project object ${id} is missing.`)
    }
    return structuredClone(object)
  }

  const buildAddresses = (
    input: PreparedInvestmentProjectWrite,
    previous: InvestmentProjectRecord | null,
  ): InvestmentProjectAddress[] => {
    const previousById = new Map(
      (previous?.addresses ?? []).map((item) => [item.id, item]),
    )
    return input.addresses
      .map((item) => ({
        ...structuredClone(item),
        id: item.id ?? createId(),
        revision: item.id ? (previousById.get(item.id)?.revision ?? -1) + 1 : 0,
      }))
      .sort((left, right) => left.position - right.position)
  }

  const buildGallery = (
    input: PreparedInvestmentProjectWrite,
    references: ResolvedWrite,
  ): InvestmentProjectGalleryItem[] => {
    return input.galleryItems
      .map((item) => ({
        id: item.id ?? createId(),
        object: requireObject(references.galleryObjects, item.objectId),
        caption: item.caption,
        position: item.position,
      }))
      .sort((left, right) => left.position - right.position)
  }

  const buildDocuments = (
    input: PreparedInvestmentProjectWrite,
    references: ResolvedWrite,
  ): InvestmentProjectDocument[] => {
    return input.documents
      .map((item) => ({
        id: item.id ?? createId(),
        object: requireObject(references.documentObjects, item.objectId),
        title: item.title,
        position: item.position,
      }))
      .sort((left, right) => left.position - right.position)
  }

  const buildRecord = (
    id: string,
    input: PreparedInvestmentProjectWrite,
    references: ResolvedWrite,
    previous: InvestmentProjectRecord | null,
    mutation: InvestmentProjectMutation,
  ): InvestmentProjectRecord => {
    const timestamp = mutation.occurredAt.toISOString()
    return {
      id,
      slug: input.slug,
      projectNumber: input.projectNumber,
      title: input.title,
      lifecycle: previous?.lifecycle ?? 'draft',
      budgetAmount: input.budgetAmount,
      creationOn: input.creationOn,
      implementationOn: input.implementationOn,
      completionOn: input.completionOn,
      cover: references.cover,
      category: references.category,
      fundingSource: references.fundingSource,
      tags: [...references.tags],
      revision: previous ? previous.revision + 1 : 0,
      createdAt: previous?.createdAt ?? timestamp,
      updatedAt: timestamp,
      introduction: input.introduction,
      description: structuredClone(input.description),
      descriptionHtml: input.descriptionHtml,
      keySteps: structuredClone(input.keySteps),
      keyStepsHtml: input.keyStepsHtml,
      profitabilityPercent: input.profitabilityPercent,
      paybackMonths: input.paybackMonths,
      author: input.author,
      addresses: buildAddresses(input, previous),
      galleryItems: buildGallery(input, references),
      documents: buildDocuments(input, references),
    }
  }

  const projectSlugExists = (slug: string, exceptId: string | null): boolean =>
    [...projects.values()].some(
      (project) => project.id !== exceptId && project.slug === slug,
    )

  const changeProjectLifecycle = async (
    id: string,
    expectedRevision: number,
    allowedStates: readonly InvestmentProjectLifecycle[],
    lifecycle: InvestmentProjectLifecycle,
    action: InvestmentProjectAuditEvent['action'],
    mutation: InvestmentProjectMutation,
    today: InvestmentProjectDateOnly,
  ): Promise<InvestmentProjectMutationResult> => {
    const current = projects.get(id)
    if (!current) {
      return { kind: 'not-found' }
    }
    if (current.revision !== expectedRevision) {
      return { kind: 'revision-conflict' }
    }
    if (!allowedStates.includes(current.lifecycle)) {
      return { kind: 'invalid-state' }
    }
    if (
      lifecycle === 'published' &&
      (!current.category.isActive ||
        (current.fundingSource !== null && !current.fundingSource.isActive))
    ) {
      return { kind: 'inactive-reference' }
    }

    const next: InvestmentProjectRecord = {
      ...current,
      lifecycle,
      revision: current.revision + 1,
      updatedAt: mutation.occurredAt.toISOString(),
    }
    await recordAudit(
      createAuditEvent(
        action,
        'investment-project',
        id,
        current.revision,
        next.revision,
        current.lifecycle,
        next.lifecycle,
        0,
        mutation,
      ),
    )
    projects.set(id, cloneRecord(next))
    return {
      kind: 'saved',
      project: toInvestmentProjectAdminDetail(next, today),
    }
  }

  const replaceCategoryInProjects = (
    category: InvestmentProjectCategory,
  ): void => {
    for (const [id, project] of projects) {
      if (project.category.id === category.id) {
        projects.set(id, { ...project, category: structuredClone(category) })
      }
    }
  }

  const replaceFundingSourceInProjects = (
    fundingSource: InvestmentProjectFundingSource,
  ): void => {
    for (const [id, project] of projects) {
      if (project.fundingSource?.id === fundingSource.id) {
        projects.set(id, {
          ...project,
          fundingSource: structuredClone(fundingSource),
        })
      }
    }
  }

  const replaceTagInProjects = (tag: InvestmentProjectTag): void => {
    for (const [id, project] of projects) {
      if (project.tags.some((item) => item.id === tag.id)) {
        projects.set(id, {
          ...project,
          tags: project.tags.map((item) =>
            item.id === tag.id ? structuredClone(tag) : item,
          ),
        })
      }
    }
  }

  const changeCategoryActivity = async (
    id: string,
    expectedRevision: number,
    isActive: boolean,
    mutation: InvestmentProjectMutation,
  ): Promise<
    InvestmentProjectDictionaryMutationResult<InvestmentProjectCategory>
  > => {
    const current = categories.get(id)
    if (!current) {
      return { kind: 'not-found' }
    }
    if (current.revision !== expectedRevision) {
      return { kind: 'revision-conflict' }
    }
    if (current.isActive === isActive) {
      return { kind: 'invalid-state' }
    }
    const affectedPublishedProjects = [...projects.values()].filter(
      (project) =>
        project.category.id === id &&
        (isActive
          ? project.lifecycle === 'published' &&
            (project.fundingSource === null || project.fundingSource.isActive)
          : isInvestmentProjectPublic(project)),
    ).length
    const next = {
      ...current,
      isActive,
      revision: current.revision + 1,
    }
    await recordAudit(
      createAuditEvent(
        isActive
          ? 'invest-projects.category.reactivated'
          : 'invest-projects.category.deactivated',
        'investment-project-category',
        id,
        current.revision,
        next.revision,
        null,
        null,
        affectedPublishedProjects,
        mutation,
      ),
    )
    categories.set(id, structuredClone(next))
    replaceCategoryInProjects(next)
    return { kind: 'saved', item: next, affectedPublishedProjects }
  }

  const changeFundingSourceActivity = async (
    id: string,
    expectedRevision: number,
    isActive: boolean,
    mutation: InvestmentProjectMutation,
  ): Promise<
    InvestmentProjectDictionaryMutationResult<InvestmentProjectFundingSource>
  > => {
    const current = fundingSources.get(id)
    if (!current) {
      return { kind: 'not-found' }
    }
    if (current.revision !== expectedRevision) {
      return { kind: 'revision-conflict' }
    }
    if (current.isActive === isActive) {
      return { kind: 'invalid-state' }
    }
    const affectedPublishedProjects = [...projects.values()].filter(
      (project) =>
        project.fundingSource?.id === id &&
        (isActive
          ? project.lifecycle === 'published' && project.category.isActive
          : isInvestmentProjectPublic(project)),
    ).length
    const next = {
      ...current,
      isActive,
      revision: current.revision + 1,
    }
    await recordAudit(
      createAuditEvent(
        isActive
          ? 'invest-projects.funding-source.reactivated'
          : 'invest-projects.funding-source.deactivated',
        'investment-project-funding-source',
        id,
        current.revision,
        next.revision,
        null,
        null,
        affectedPublishedProjects,
        mutation,
      ),
    )
    fundingSources.set(id, structuredClone(next))
    replaceFundingSourceInProjects(next)
    return { kind: 'saved', item: next, affectedPublishedProjects }
  }

  const facetPopulation = (
    filters: Parameters<InMemoryInvestmentProjectsRepository['facets']>[0],
    today: InvestmentProjectDateOnly,
    dimension: InvestmentProjectFilterDimension,
  ): InvestmentProjectRecord[] =>
    publicProjects().filter((project) =>
      matchesInvestmentProjectFilters(project, filters, today, dimension),
    )

  const buildFacets = (
    filters: Parameters<InMemoryInvestmentProjectsRepository['facets']>[0],
    today: InvestmentProjectDateOnly,
  ): InvestmentProjectFacets => {
    const budgetProjects = facetPopulation(filters, today, 'budget')
    const budgetValues = budgetProjects
      .map((project) => BigInt(project.budgetAmount))
      .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))

    const categoryCounts = new Map<
      string,
      { category: InvestmentProjectCategory; count: number }
    >()
    for (const project of facetPopulation(filters, today, 'category')) {
      const current = categoryCounts.get(project.category.id)
      categoryCounts.set(project.category.id, {
        category: project.category,
        count: (current?.count ?? 0) + 1,
      })
    }

    const fundingCounts = new Map<
      string,
      { source: InvestmentProjectFundingSource; count: number }
    >()
    for (const project of facetPopulation(filters, today, 'funding-source')) {
      if (!project.fundingSource) {
        continue
      }
      const current = fundingCounts.get(project.fundingSource.id)
      fundingCounts.set(project.fundingSource.id, {
        source: project.fundingSource,
        count: (current?.count ?? 0) + 1,
      })
    }

    const tagCounts = new Map<
      string,
      { tag: InvestmentProjectTag; count: number }
    >()
    for (const project of facetPopulation(filters, today, 'tag')) {
      for (const tag of project.tags) {
        const current = tagCounts.get(tag.id)
        tagCounts.set(tag.id, {
          tag,
          count: (current?.count ?? 0) + 1,
        })
      }
    }

    const territorialCounts = new Map<
      string,
      { label: string; sourceCityFallback: string | null; count: number }
    >()
    for (const project of facetPopulation(filters, today, 'territorial-unit')) {
      const projectUnits = new Map<string, string | null>()
      for (const address of project.addresses) {
        if (address.territorialUnitId) {
          projectUnits.set(address.territorialUnitId, address.city)
        }
      }
      for (const [id, city] of projectUnits) {
        const current = territorialCounts.get(id)
        territorialCounts.set(id, {
          label: current?.label ?? city ?? 'Населений пункт',
          sourceCityFallback: current?.sourceCityFallback ?? city,
          count: (current?.count ?? 0) + 1,
        })
      }
    }

    return {
      budget: {
        min: budgetValues[0]?.toString() ?? null,
        max: budgetValues.at(-1)?.toString() ?? null,
      },
      categories: [...categoryCounts.values()]
        .map(({ category, count }) => ({
          id: category.id,
          slug: category.slug,
          label: category.name,
          color: category.color,
          count,
        }))
        .sort(
          (left, right) =>
            ukrainianCollator.compare(left.label, right.label) ||
            left.id.localeCompare(right.id),
        ),
      fundingSources: [...fundingCounts.values()]
        .map(({ source, count }) => ({
          id: source.id,
          label: source.name,
          count,
        }))
        .sort(
          (left, right) =>
            ukrainianCollator.compare(left.label, right.label) ||
            left.id.localeCompare(right.id),
        ),
      tags: [...tagCounts.values()]
        .map(({ tag, count }) => ({ id: tag.id, label: tag.name, count }))
        .sort(
          (left, right) =>
            ukrainianCollator.compare(left.label, right.label) ||
            left.id.localeCompare(right.id),
        ),
      territorialUnits: [...territorialCounts.entries()]
        .map(([id, value]) => ({ id, ...value }))
        .sort(
          (left, right) =>
            ukrainianCollator.compare(left.label, right.label) ||
            left.id.localeCompare(right.id),
        ),
    }
  }

  const buildStatistics = (
    includeZeroCountActiveDictionaries: boolean,
    today: InvestmentProjectDateOnly,
  ): InvestmentProjectStatistics => {
    const population = [...projects.values()].filter(
      (project) => project.lifecycle !== 'archived',
    )
    const categoryCounts = new Map<string, number>()
    const fundingCounts = new Map<string, number>()
    const geographyCounts = new Map<
      string,
      {
        territorialUnitId: string | null
        label: string
        count: number
      }
    >()

    for (const project of population) {
      categoryCounts.set(
        project.category.id,
        (categoryCounts.get(project.category.id) ?? 0) + 1,
      )
      if (project.fundingSource) {
        fundingCounts.set(
          project.fundingSource.id,
          (fundingCounts.get(project.fundingSource.id) ?? 0) + 1,
        )
      }

      const places = new Map<
        string,
        { territorialUnitId: string | null; label: string }
      >()
      for (const address of project.addresses) {
        const city = address.city?.trim() || null
        if (!address.territorialUnitId && !city) {
          continue
        }
        const key = address.territorialUnitId
          ? `territorial-unit:${address.territorialUnitId}`
          : `city:${normalizeName(city ?? '')}`
        places.set(key, {
          territorialUnitId: address.territorialUnitId,
          label: city ?? 'Населений пункт',
        })
      }
      for (const [key, place] of places) {
        const current = geographyCounts.get(key)
        geographyCounts.set(key, {
          ...place,
          count: (current?.count ?? 0) + 1,
        })
      }
    }

    if (includeZeroCountActiveDictionaries) {
      for (const category of categories.values()) {
        if (category.isActive && !categoryCounts.has(category.id)) {
          categoryCounts.set(category.id, 0)
        }
      }
      for (const fundingSource of fundingSources.values()) {
        if (fundingSource.isActive && !fundingCounts.has(fundingSource.id)) {
          fundingCounts.set(fundingSource.id, 0)
        }
      }
    }

    const progressValues = population.map((project) =>
      calculateInvestmentProjectProgress(project, today),
    )
    const countById = <
      Item extends { readonly id: string; readonly name: string },
    >(
      source: ReadonlyMap<string, Item>,
      counts: ReadonlyMap<string, number>,
    ) =>
      [...counts.entries()]
        .map(([id, count]) => {
          const item = source.get(id)
          if (!item) {
            throw new Error(`Statistics reference ${id} is missing.`)
          }
          return { id, label: item.name, count }
        })
        .sort(
          (left, right) =>
            ukrainianCollator.compare(left.label, right.label) ||
            left.id.localeCompare(right.id),
        )

    return {
      population: 'non_archived',
      total: population.length,
      published: population.filter(
        (project) => project.lifecycle === 'published',
      ).length,
      draft: population.filter((project) => project.lifecycle === 'draft')
        .length,
      totalBudgetAmount: population
        .reduce((total, project) => total + BigInt(project.budgetAmount), 0n)
        .toString(),
      progress: {
        notStarted: progressValues.filter((value) => value === 'not_started')
          .length,
        implementing: progressValues.filter((value) => value === 'implementing')
          .length,
        completed: progressValues.filter((value) => value === 'completed')
          .length,
      },
      categories: countById(categories, categoryCounts),
      fundingSources: countById(fundingSources, fundingCounts),
      territorialUnits: [...geographyCounts.entries()]
        .map(([key, value]) => ({ key, ...value }))
        .sort(
          (left, right) =>
            ukrainianCollator.compare(left.label, right.label) ||
            left.key.localeCompare(right.key),
        ),
      geographyRule: 'distinct-projects-per-territorial-unit-or-city',
    }
  }

  return {
    async listPublic(query, today) {
      const matching = publicProjects()
        .filter((project) =>
          matchesInvestmentProjectFilters(project, query, today),
        )
        .sort(compareInvestmentProjectsPublic)
      const offset = (query.page - 1) * query.perPage
      return {
        items: matching
          .slice(offset, offset + query.perPage)
          .map((project) => toInvestmentProjectPublicCard(project, today)),
        page: query.page,
        perPage: query.perPage,
        pageCount: pageCount(matching.length, query.perPage),
        total: matching.length,
      }
    },

    async findPublic(slug, today) {
      const project = [...projects.values()].find(
        (candidate) => candidate.slug === slug,
      )
      return project && isInvestmentProjectPublic(project)
        ? toInvestmentProjectPublicDetail(project, today)
        : null
    },

    async facets(query, today) {
      return buildFacets(query, today)
    },

    async listAdmin(query, today) {
      const matching = [...projects.values()]
        .filter(
          (project) =>
            (!query.lifecycle || project.lifecycle === query.lifecycle) &&
            matchesInvestmentProjectFilters(project, query, today),
        )
        .sort((left, right) =>
          compareInvestmentProjectsAdmin(query.sort, left, right),
        )
      const offset = (query.page - 1) * query.perPage
      return {
        items: matching
          .slice(offset, offset + query.perPage)
          .map((project) => toInvestmentProjectAdminListItem(project, today)),
        page: query.page,
        perPage: query.perPage,
        pageCount: pageCount(matching.length, query.perPage),
        total: matching.length,
      }
    },

    async findAdmin(id, today) {
      const project = projects.get(id)
      return project ? toInvestmentProjectAdminDetail(project, today) : null
    },

    async createProject(input, mutation, today) {
      if (projectSlugExists(input.slug, null)) {
        return { kind: 'slug-conflict' }
      }
      const validation = validateWrite(input, null)
      if (validation.kind !== 'valid') {
        return validation
      }
      const id = createId()
      const project = buildRecord(
        id,
        input,
        validation.references,
        null,
        mutation,
      )
      await recordAudit(
        createAuditEvent(
          'invest-projects.project.created',
          'investment-project',
          id,
          null,
          project.revision,
          null,
          project.lifecycle,
          0,
          mutation,
        ),
      )
      projects.set(id, cloneRecord(project))
      return {
        kind: 'saved',
        project: toInvestmentProjectAdminDetail(project, today),
      }
    },

    async updateProject(id, expectedRevision, input, mutation, today) {
      const current = projects.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.revision !== expectedRevision) {
        return { kind: 'revision-conflict' }
      }
      if (projectSlugExists(input.slug, id)) {
        return { kind: 'slug-conflict' }
      }
      const validation = validateWrite(input, id)
      if (validation.kind !== 'valid') {
        return validation
      }
      const project = buildRecord(
        id,
        input,
        validation.references,
        current,
        mutation,
      )
      await recordAudit(
        createAuditEvent(
          'invest-projects.project.updated',
          'investment-project',
          id,
          current.revision,
          project.revision,
          current.lifecycle,
          project.lifecycle,
          0,
          mutation,
        ),
      )
      projects.set(id, cloneRecord(project))
      return {
        kind: 'saved',
        project: toInvestmentProjectAdminDetail(project, today),
      }
    },

    async publishProject(id, expectedRevision, mutation, today) {
      return changeProjectLifecycle(
        id,
        expectedRevision,
        ['draft'],
        'published',
        'invest-projects.project.published',
        mutation,
        today,
      )
    },

    async unpublishProject(id, expectedRevision, mutation, today) {
      return changeProjectLifecycle(
        id,
        expectedRevision,
        ['published'],
        'draft',
        'invest-projects.project.unpublished',
        mutation,
        today,
      )
    },

    async archiveProject(id, expectedRevision, mutation, today) {
      return changeProjectLifecycle(
        id,
        expectedRevision,
        ['draft', 'published'],
        'archived',
        'invest-projects.project.archived',
        mutation,
        today,
      )
    },

    async restoreProject(id, expectedRevision, mutation, today) {
      return changeProjectLifecycle(
        id,
        expectedRevision,
        ['archived'],
        'draft',
        'invest-projects.project.restored',
        mutation,
        today,
      )
    },

    async listCategories(includeInactive) {
      return [...categories.values()]
        .filter((item) => includeInactive || item.isActive)
        .map((item) => structuredClone(item))
        .sort(
          (left, right) =>
            ukrainianCollator.compare(left.name, right.name) ||
            left.id.localeCompare(right.id),
        )
    },

    async createCategory(input, mutation) {
      if ([...categories.values()].some((item) => item.slug === input.slug)) {
        return { kind: 'slug-conflict' }
      }
      const item: InvestmentProjectCategory = {
        id: createId(),
        ...input,
        isActive: true,
        revision: 0,
      }
      await recordAudit(
        createAuditEvent(
          'invest-projects.category.created',
          'investment-project-category',
          item.id,
          null,
          0,
          null,
          null,
          0,
          mutation,
        ),
      )
      categories.set(item.id, structuredClone(item))
      return { kind: 'saved', item, affectedPublishedProjects: 0 }
    },

    async updateCategory(input, mutation) {
      const current = categories.get(input.id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.revision !== input.expectedRevision) {
        return { kind: 'revision-conflict' }
      }
      if (
        [...categories.values()].some(
          (item) => item.id !== input.id && item.slug === input.slug,
        )
      ) {
        return { kind: 'slug-conflict' }
      }
      const next = {
        ...current,
        slug: input.slug,
        name: input.name,
        color: input.color,
        revision: current.revision + 1,
      }
      const affectedPublishedProjects = countPublishedProjects(
        projects,
        (project) => project.category.id === input.id,
      )
      await recordAudit(
        createAuditEvent(
          'invest-projects.category.updated',
          'investment-project-category',
          next.id,
          current.revision,
          next.revision,
          null,
          null,
          affectedPublishedProjects,
          mutation,
        ),
      )
      categories.set(next.id, structuredClone(next))
      replaceCategoryInProjects(next)
      return { kind: 'saved', item: next, affectedPublishedProjects }
    },

    async deactivateCategory(id, expectedRevision, mutation) {
      return changeCategoryActivity(id, expectedRevision, false, mutation)
    },

    async reactivateCategory(id, expectedRevision, mutation) {
      return changeCategoryActivity(id, expectedRevision, true, mutation)
    },

    async listFundingSources(includeInactive) {
      return [...fundingSources.values()]
        .filter((item) => includeInactive || item.isActive)
        .map((item) => structuredClone(item))
        .sort(
          (left, right) =>
            ukrainianCollator.compare(left.name, right.name) ||
            left.id.localeCompare(right.id),
        )
    },

    async createFundingSource(input, mutation) {
      if (
        [...fundingSources.values()].some(
          (item) => normalizeName(item.name) === normalizeName(input.name),
        )
      ) {
        return { kind: 'name-conflict' }
      }
      const item: InvestmentProjectFundingSource = {
        id: createId(),
        ...input,
        isActive: true,
        revision: 0,
      }
      await recordAudit(
        createAuditEvent(
          'invest-projects.funding-source.created',
          'investment-project-funding-source',
          item.id,
          null,
          0,
          null,
          null,
          0,
          mutation,
        ),
      )
      fundingSources.set(item.id, structuredClone(item))
      return { kind: 'saved', item, affectedPublishedProjects: 0 }
    },

    async updateFundingSource(input, mutation) {
      const current = fundingSources.get(input.id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.revision !== input.expectedRevision) {
        return { kind: 'revision-conflict' }
      }
      if (
        [...fundingSources.values()].some(
          (item) =>
            item.id !== input.id &&
            normalizeName(item.name) === normalizeName(input.name),
        )
      ) {
        return { kind: 'name-conflict' }
      }
      const next = {
        ...current,
        name: input.name,
        revision: current.revision + 1,
      }
      const affectedPublishedProjects = countPublishedProjects(
        projects,
        (project) => project.fundingSource?.id === input.id,
      )
      await recordAudit(
        createAuditEvent(
          'invest-projects.funding-source.updated',
          'investment-project-funding-source',
          next.id,
          current.revision,
          next.revision,
          null,
          null,
          affectedPublishedProjects,
          mutation,
        ),
      )
      fundingSources.set(next.id, structuredClone(next))
      replaceFundingSourceInProjects(next)
      return { kind: 'saved', item: next, affectedPublishedProjects }
    },

    async deactivateFundingSource(id, expectedRevision, mutation) {
      return changeFundingSourceActivity(id, expectedRevision, false, mutation)
    },

    async reactivateFundingSource(id, expectedRevision, mutation) {
      return changeFundingSourceActivity(id, expectedRevision, true, mutation)
    },

    async searchTags(query, limit) {
      const normalized = normalizeName(query)
      return [...tags.values()]
        .filter(
          (item) =>
            normalized.length === 0 ||
            normalizeName(item.name).includes(normalized),
        )
        .sort(
          (left, right) =>
            ukrainianCollator.compare(left.name, right.name) ||
            left.id.localeCompare(right.id),
        )
        .slice(0, limit)
        .map((item) => structuredClone(item))
    },

    async createTag(
      input,
      mutation,
    ): Promise<InvestmentProjectTagMutationResult> {
      if (
        [...tags.values()].some(
          (item) => normalizeName(item.name) === normalizeName(input.name),
        )
      ) {
        return { kind: 'name-conflict' }
      }
      const item: InvestmentProjectTag = {
        id: createId(),
        name: input.name,
        revision: 0,
      }
      await recordAudit(
        createAuditEvent(
          'invest-projects.tag.created',
          'investment-project-tag',
          item.id,
          null,
          0,
          null,
          null,
          0,
          mutation,
        ),
      )
      tags.set(item.id, structuredClone(item))
      return { kind: 'saved', item }
    },

    async updateTag(
      input,
      mutation,
    ): Promise<InvestmentProjectTagMutationResult> {
      const current = tags.get(input.id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.revision !== input.expectedRevision) {
        return { kind: 'revision-conflict' }
      }
      if (
        [...tags.values()].some(
          (item) =>
            item.id !== input.id &&
            normalizeName(item.name) === normalizeName(input.name),
        )
      ) {
        return { kind: 'name-conflict' }
      }
      const next = {
        ...current,
        name: input.name,
        revision: current.revision + 1,
      }
      await recordAudit(
        createAuditEvent(
          'invest-projects.tag.updated',
          'investment-project-tag',
          next.id,
          current.revision,
          next.revision,
          null,
          null,
          0,
          mutation,
        ),
      )
      tags.set(next.id, structuredClone(next))
      replaceTagInProjects(next)
      return { kind: 'saved', item: next }
    },

    async statistics(includeZeroCountActiveDictionaries, today) {
      return buildStatistics(includeZeroCountActiveDictionaries, today)
    },

    listAuditEvents() {
      return structuredClone(auditEvents)
    },
  }
}
