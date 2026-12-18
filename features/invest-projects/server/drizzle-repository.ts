import type {
  InvestmentProjectAdminDetail,
  InvestmentProjectCategory,
  InvestmentProjectFundingSource,
  InvestmentProjectTag,
} from '@dosvit/contracts/invest-projects'
import { storedObjects } from '@dosvit/stored-objects/schema'
import { and, asc, eq, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import { createInMemoryInvestmentProjectsRepository } from './in-memory-repository'
import type {
  InMemoryInvestmentProjectsRepository,
  InvestmentProjectAuditWriter,
  InvestmentProjectDictionaryMutationResult,
  InvestmentProjectMutation,
  InvestmentProjectMutationResult,
  InvestmentProjectsRepository,
  InvestmentProjectsRepositorySeed,
  InvestmentProjectTagMutationResult,
} from './repository'
import {
  investmentProjectAddresses,
  investmentProjectCategories,
  investmentProjectDocuments,
  investmentProjectFundingSources,
  investmentProjectGalleryItems,
  investmentProjectProjectTags,
  investmentProjects,
  investmentProjectTags,
} from './schema'

export type DrizzleInvestmentProjectsRepositoryOptions<Transaction> = {
  readonly municipalityId: string
  readonly territorialUnitIds: readonly string[]
  readonly createAuditWriter: (
    transaction: Transaction,
  ) => InvestmentProjectAuditWriter
  readonly objectDownloadUrl: (
    objectId: string,
    objectKey: string,
  ) => string | null
  readonly objectImageUrl: (
    objectId: string,
    objectKey: string,
    mediaType: string,
  ) => string | null
  readonly generateId?: () => string
}

type CategoryRow = typeof investmentProjectCategories.$inferSelect
type FundingSourceRow = typeof investmentProjectFundingSources.$inferSelect
type TagRow = typeof investmentProjectTags.$inferSelect
type ProjectRow = typeof investmentProjects.$inferSelect
type AddressRow = typeof investmentProjectAddresses.$inferSelect
type ProjectTagRow = typeof investmentProjectProjectTags.$inferSelect
type GalleryRow = typeof investmentProjectGalleryItems.$inferSelect
type DocumentRow = typeof investmentProjectDocuments.$inferSelect
type ObjectRow = typeof storedObjects.$inferSelect

const categoryFromRow = (row: CategoryRow): InvestmentProjectCategory => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  color: row.color,
  isActive: row.isActive,
  revision: row.revision,
})

const fundingSourceFromRow = (
  row: FundingSourceRow,
): InvestmentProjectFundingSource => ({
  id: row.id,
  name: row.name,
  isActive: row.isActive,
  revision: row.revision,
})

const tagFromRow = (row: TagRow): InvestmentProjectTag => ({
  id: row.id,
  name: row.name,
  revision: row.revision,
})

const groupByProject = <Row extends { readonly projectId: string }>(
  rows: readonly Row[],
): ReadonlyMap<string, readonly Row[]> => {
  const result = new Map<string, Row[]>()
  for (const row of rows) {
    const values = result.get(row.projectId) ?? []
    values.push(row)
    result.set(row.projectId, values)
  }
  return result
}

const requireReference = <Value>(
  values: ReadonlyMap<string, Value>,
  id: string,
  owner: string,
): Value => {
  const value = values.get(id)
  if (!value) {
    throw new Error(`Investment Project ${owner} references missing ${id}.`)
  }
  return value
}

/**
 * PostgreSQL owns persistence and audit atomicity. Domain decisions are made
 * by the same in-memory aggregate used by contract tests, inside a
 * serializable transaction guarded per municipality database.
 */
export const createDrizzleInvestmentProjectsRepository = <
  Schema extends Record<string, unknown>,
>(
  database: NodePgDatabase<Schema>,
  options: DrizzleInvestmentProjectsRepositoryOptions<
    Parameters<Parameters<typeof database.transaction>[0]>[0]
  >,
): InvestmentProjectsRepository => {
  type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0]
  type Executor = typeof database | Transaction

  const loadSeed = async (
    executor: Executor,
  ): Promise<InvestmentProjectsRepositorySeed> => {
    const categoryRows = await executor
      .select()
      .from(investmentProjectCategories)
      .orderBy(asc(investmentProjectCategories.id))
    const fundingRows = await executor
      .select()
      .from(investmentProjectFundingSources)
      .orderBy(asc(investmentProjectFundingSources.id))
    const tagRows = await executor
      .select()
      .from(investmentProjectTags)
      .orderBy(asc(investmentProjectTags.id))
    const projectRows = await executor
      .select()
      .from(investmentProjects)
      .orderBy(asc(investmentProjects.id))
    const addressRows = await executor
      .select()
      .from(investmentProjectAddresses)
      .orderBy(
        asc(investmentProjectAddresses.projectId),
        asc(investmentProjectAddresses.position),
        asc(investmentProjectAddresses.id),
      )
    const projectTagRows = await executor
      .select()
      .from(investmentProjectProjectTags)
      .orderBy(
        asc(investmentProjectProjectTags.projectId),
        asc(investmentProjectProjectTags.tagId),
      )
    const galleryRows = await executor
      .select()
      .from(investmentProjectGalleryItems)
      .orderBy(
        asc(investmentProjectGalleryItems.projectId),
        asc(investmentProjectGalleryItems.position),
        asc(investmentProjectGalleryItems.id),
      )
    const documentRows = await executor
      .select()
      .from(investmentProjectDocuments)
      .orderBy(
        asc(investmentProjectDocuments.projectId),
        asc(investmentProjectDocuments.position),
        asc(investmentProjectDocuments.id),
      )
    const objectRows = await executor
      .select()
      .from(storedObjects)
      .where(
        and(
          eq(storedObjects.municipalityId, options.municipalityId),
          eq(storedObjects.ownerFeature, 'invest-projects'),
        ),
      )
      .orderBy(asc(storedObjects.id))

    const categories = categoryRows.map(categoryFromRow)
    const fundingSources = fundingRows.map(fundingSourceFromRow)
    const tags = tagRows.map(tagFromRow)
    const categoryById = new Map(categories.map((value) => [value.id, value]))
    const fundingById = new Map(
      fundingSources.map((value) => [value.id, value]),
    )
    const tagById = new Map(tags.map((value) => [value.id, value]))
    const objectFromRow = (row: ObjectRow) => ({
      id: row.id,
      originalName: row.originalName,
      mediaType: row.mediaType,
      sizeBytes: row.sizeBytes,
      downloadUrl:
        row.state === 'ready'
          ? options.objectDownloadUrl(row.id, row.objectKey)
          : null,
      imageUrl:
        row.state === 'ready' && row.mediaType.startsWith('image/')
          ? options.objectImageUrl(row.id, row.objectKey, row.mediaType)
          : null,
    })
    const objectById = new Map(
      objectRows.map((value) => [value.id, objectFromRow(value)]),
    )
    const addressesByProject = groupByProject(addressRows)
    const tagsByProject = groupByProject(projectTagRows)
    const galleryByProject = groupByProject(galleryRows)
    const documentsByProject = groupByProject(documentRows)

    return {
      municipalityId: options.municipalityId,
      territorialUnitIds: [...options.territorialUnitIds],
      categories,
      fundingSources,
      tags,
      storedObjects: objectRows.map((row) => ({
        ...objectFromRow(row),
        municipalityId: row.municipalityId,
        ownerFeature: row.ownerFeature,
        isReady: row.state === 'ready',
      })),
      projects: projectRows.map((row) => ({
        id: row.id,
        slug: row.slug,
        projectNumber: row.projectNumber,
        title: row.title,
        lifecycle: row.lifecycle,
        budgetAmount: row.budgetAmount.toString(),
        creationOn: row.creationOn,
        implementationOn: row.implementationOn,
        completionOn: row.completionOn,
        cover:
          row.coverObjectId === null
            ? null
            : requireReference(objectById, row.coverObjectId, row.id),
        category: requireReference(categoryById, row.categoryId, row.id),
        fundingSource:
          row.fundingSourceId === null
            ? null
            : requireReference(fundingById, row.fundingSourceId, row.id),
        tags: (tagsByProject.get(row.id) ?? []).map((link) =>
          requireReference(tagById, link.tagId, row.id),
        ),
        revision: row.revision,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        introduction: row.introduction,
        description: structuredClone(row.descriptionJson),
        descriptionHtml: row.descriptionHtml,
        keySteps:
          row.keyStepsJson === null ? null : structuredClone(row.keyStepsJson),
        keyStepsHtml: row.keyStepsHtml,
        profitabilityPercent: row.profitabilityPercent,
        paybackMonths: row.paybackMonths,
        author: row.author,
        addresses: (addressesByProject.get(row.id) ?? []).map((address) => ({
          id: address.id,
          position: address.position,
          postcode: address.postcode,
          country: address.country,
          countryCode: address.countryCode,
          city: address.city,
          territorialUnitId: address.territorialUnitId,
          region: address.region,
          district: address.district,
          street: address.street,
          building: address.building,
          apartment: address.apartment,
          latitude: address.latitude,
          longitude: address.longitude,
          revision: address.revision,
        })),
        galleryItems: (galleryByProject.get(row.id) ?? []).map((item) => ({
          id: item.id,
          object: requireReference(objectById, item.objectId, row.id),
          caption: item.caption,
          position: item.position,
        })),
        documents: (documentsByProject.get(row.id) ?? []).map((item) => ({
          id: item.id,
          object: requireReference(objectById, item.objectId, row.id),
          title: item.title,
          position: item.position,
        })),
      })),
    }
  }

  const readRepository =
    async (): Promise<InMemoryInvestmentProjectsRepository> =>
      createInMemoryInvestmentProjectsRepository(
        await database.transaction((transaction) => loadSeed(transaction), {
          isolationLevel: 'repeatable read',
          accessMode: 'read only',
        }),
        { ...(options.generateId ? { createId: options.generateId } : {}) },
      )

  const lockedRepository = async (
    transaction: Transaction,
  ): Promise<InMemoryInvestmentProjectsRepository> => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext('dosvit:invest-projects-write'))`,
    )
    return createInMemoryInvestmentProjectsRepository(
      await loadSeed(transaction),
      {
        appendAuditEvent: options.createAuditWriter(transaction).append,
        ...(options.generateId ? { createId: options.generateId } : {}),
      },
    )
  }

  const projectValues = (project: InvestmentProjectAdminDetail) => ({
    id: project.id,
    slug: project.slug,
    projectNumber: project.projectNumber,
    title: project.title,
    introduction: project.introduction,
    descriptionJson: structuredClone(project.description),
    descriptionHtml: project.descriptionHtml,
    keyStepsJson:
      project.keySteps === null ? null : structuredClone(project.keySteps),
    keyStepsHtml: project.keyStepsHtml,
    categoryId: project.category.id,
    fundingSourceId: project.fundingSource?.id ?? null,
    budgetAmount: BigInt(project.budgetAmount),
    profitabilityPercent: project.profitabilityPercent,
    paybackMonths: project.paybackMonths,
    author: project.author,
    creationOn: project.creationOn,
    implementationOn: project.implementationOn,
    completionOn: project.completionOn,
    lifecycle: project.lifecycle,
    coverObjectId: project.cover?.id ?? null,
    revision: project.revision,
    createdAt: new Date(project.createdAt),
    updatedAt: new Date(project.updatedAt),
  })

  const persistProject = async (
    transaction: Transaction,
    project: InvestmentProjectAdminDetail,
  ): Promise<void> => {
    const values = projectValues(project)
    await transaction
      .insert(investmentProjects)
      .values(values)
      .onConflictDoUpdate({
        target: investmentProjects.id,
        set: {
          slug: values.slug,
          projectNumber: values.projectNumber,
          title: values.title,
          introduction: values.introduction,
          descriptionJson: values.descriptionJson,
          descriptionHtml: values.descriptionHtml,
          keyStepsJson: values.keyStepsJson,
          keyStepsHtml: values.keyStepsHtml,
          categoryId: values.categoryId,
          fundingSourceId: values.fundingSourceId,
          budgetAmount: values.budgetAmount,
          profitabilityPercent: values.profitabilityPercent,
          paybackMonths: values.paybackMonths,
          author: values.author,
          creationOn: values.creationOn,
          implementationOn: values.implementationOn,
          completionOn: values.completionOn,
          lifecycle: values.lifecycle,
          coverObjectId: values.coverObjectId,
          revision: values.revision,
          updatedAt: values.updatedAt,
        },
      })

    const existingAddresses = await transaction
      .select()
      .from(investmentProjectAddresses)
      .where(eq(investmentProjectAddresses.projectId, project.id))
    const existingGallery = await transaction
      .select()
      .from(investmentProjectGalleryItems)
      .where(eq(investmentProjectGalleryItems.projectId, project.id))
    const existingDocuments = await transaction
      .select()
      .from(investmentProjectDocuments)
      .where(eq(investmentProjectDocuments.projectId, project.id))
    const addressCreatedAt = new Map(
      existingAddresses.map((item) => [item.id, item.createdAt]),
    )
    const galleryCreatedAt = new Map(
      existingGallery.map((item) => [item.id, item.createdAt]),
    )
    const documentCreatedAt = new Map(
      existingDocuments.map((item) => [item.id, item.createdAt]),
    )
    const createdAt = new Date(project.createdAt)
    const updatedAt = new Date(project.updatedAt)

    await transaction
      .delete(investmentProjectProjectTags)
      .where(eq(investmentProjectProjectTags.projectId, project.id))
    await transaction
      .delete(investmentProjectAddresses)
      .where(eq(investmentProjectAddresses.projectId, project.id))
    await transaction
      .delete(investmentProjectGalleryItems)
      .where(eq(investmentProjectGalleryItems.projectId, project.id))
    await transaction
      .delete(investmentProjectDocuments)
      .where(eq(investmentProjectDocuments.projectId, project.id))

    if (project.tags.length > 0) {
      await transaction.insert(investmentProjectProjectTags).values(
        project.tags.map((tag) => ({
          projectId: project.id,
          tagId: tag.id,
        })),
      )
    }
    if (project.addresses.length > 0) {
      await transaction.insert(investmentProjectAddresses).values(
        project.addresses.map((address) => ({
          id: address.id,
          projectId: project.id,
          position: address.position,
          postcode: address.postcode,
          country: address.country,
          countryCode: address.countryCode,
          city: address.city,
          territorialUnitId: address.territorialUnitId,
          region: address.region,
          district: address.district,
          street: address.street,
          building: address.building,
          apartment: address.apartment,
          latitude: address.latitude,
          longitude: address.longitude,
          revision: address.revision,
          createdAt: addressCreatedAt.get(address.id) ?? createdAt,
          updatedAt,
        })),
      )
    }
    if (project.galleryItems.length > 0) {
      await transaction.insert(investmentProjectGalleryItems).values(
        project.galleryItems.map((item) => ({
          id: item.id,
          projectId: project.id,
          objectId: item.object.id,
          caption: item.caption,
          position: item.position,
          createdAt: galleryCreatedAt.get(item.id) ?? createdAt,
          updatedAt,
        })),
      )
    }
    if (project.documents.length > 0) {
      await transaction.insert(investmentProjectDocuments).values(
        project.documents.map((item) => ({
          id: item.id,
          projectId: project.id,
          objectId: item.object.id,
          title: item.title,
          position: item.position,
          createdAt: documentCreatedAt.get(item.id) ?? createdAt,
          updatedAt,
        })),
      )
    }
  }

  const persistLifecycle = async (
    transaction: Transaction,
    project: InvestmentProjectAdminDetail,
  ): Promise<void> => {
    await transaction
      .update(investmentProjects)
      .set({
        lifecycle: project.lifecycle,
        revision: project.revision,
        updatedAt: new Date(project.updatedAt),
      })
      .where(eq(investmentProjects.id, project.id))
  }

  const persistCategory = async (
    transaction: Transaction,
    item: InvestmentProjectCategory,
    occurredAt: Date,
  ): Promise<void> => {
    await transaction
      .insert(investmentProjectCategories)
      .values({ ...item, createdAt: occurredAt, updatedAt: occurredAt })
      .onConflictDoUpdate({
        target: investmentProjectCategories.id,
        set: {
          slug: item.slug,
          name: item.name,
          color: item.color,
          isActive: item.isActive,
          revision: item.revision,
          updatedAt: occurredAt,
        },
      })
  }

  const persistFundingSource = async (
    transaction: Transaction,
    item: InvestmentProjectFundingSource,
    occurredAt: Date,
  ): Promise<void> => {
    await transaction
      .insert(investmentProjectFundingSources)
      .values({ ...item, createdAt: occurredAt, updatedAt: occurredAt })
      .onConflictDoUpdate({
        target: investmentProjectFundingSources.id,
        set: {
          name: item.name,
          isActive: item.isActive,
          revision: item.revision,
          updatedAt: occurredAt,
        },
      })
  }

  const persistTag = async (
    transaction: Transaction,
    item: InvestmentProjectTag,
    occurredAt: Date,
  ): Promise<void> => {
    await transaction
      .insert(investmentProjectTags)
      .values({ ...item, createdAt: occurredAt, updatedAt: occurredAt })
      .onConflictDoUpdate({
        target: investmentProjectTags.id,
        set: {
          name: item.name,
          revision: item.revision,
          updatedAt: occurredAt,
        },
      })
  }

  const mutateProject = async (
    operation: (
      repository: InMemoryInvestmentProjectsRepository,
    ) => Promise<InvestmentProjectMutationResult>,
    persistence: 'aggregate' | 'lifecycle',
  ): Promise<InvestmentProjectMutationResult> =>
    database.transaction(
      async (transaction) => {
        const repository = await lockedRepository(transaction)
        const result = await operation(repository)
        if (result.kind === 'saved') {
          if (persistence === 'aggregate') {
            await persistProject(transaction, result.project)
          } else {
            await persistLifecycle(transaction, result.project)
          }
        }
        return result
      },
      { isolationLevel: 'serializable' },
    )

  const mutateDictionary = async <
    Item extends InvestmentProjectCategory | InvestmentProjectFundingSource,
  >(
    mutation: InvestmentProjectMutation,
    operation: (
      repository: InMemoryInvestmentProjectsRepository,
    ) => Promise<InvestmentProjectDictionaryMutationResult<Item>>,
    persist: (
      transaction: Transaction,
      item: Item,
      occurredAt: Date,
    ) => Promise<void>,
  ): Promise<InvestmentProjectDictionaryMutationResult<Item>> =>
    database.transaction(
      async (transaction) => {
        const repository = await lockedRepository(transaction)
        const result = await operation(repository)
        if (result.kind === 'saved') {
          await persist(transaction, result.item, mutation.occurredAt)
        }
        return result
      },
      { isolationLevel: 'serializable' },
    )

  const mutateTag = async (
    mutation: InvestmentProjectMutation,
    operation: (
      repository: InMemoryInvestmentProjectsRepository,
    ) => Promise<InvestmentProjectTagMutationResult>,
  ): Promise<InvestmentProjectTagMutationResult> =>
    database.transaction(
      async (transaction) => {
        const repository = await lockedRepository(transaction)
        const result = await operation(repository)
        if (result.kind === 'saved') {
          await persistTag(transaction, result.item, mutation.occurredAt)
        }
        return result
      },
      { isolationLevel: 'serializable' },
    )

  return {
    async listPublic(query, today) {
      return (await readRepository()).listPublic(query, today)
    },
    async findPublic(slug, today) {
      return (await readRepository()).findPublic(slug, today)
    },
    async facets(query, today) {
      return (await readRepository()).facets(query, today)
    },
    async listAdmin(query, today) {
      return (await readRepository()).listAdmin(query, today)
    },
    async findAdmin(id, today) {
      return (await readRepository()).findAdmin(id, today)
    },
    async createProject(input, mutation, today) {
      return mutateProject(
        (repository) => repository.createProject(input, mutation, today),
        'aggregate',
      )
    },
    async updateProject(id, expectedRevision, input, mutation, today) {
      return mutateProject(
        (repository) =>
          repository.updateProject(
            id,
            expectedRevision,
            input,
            mutation,
            today,
          ),
        'aggregate',
      )
    },
    async publishProject(id, expectedRevision, mutation, today) {
      return mutateProject(
        (repository) =>
          repository.publishProject(id, expectedRevision, mutation, today),
        'lifecycle',
      )
    },
    async unpublishProject(id, expectedRevision, mutation, today) {
      return mutateProject(
        (repository) =>
          repository.unpublishProject(id, expectedRevision, mutation, today),
        'lifecycle',
      )
    },
    async archiveProject(id, expectedRevision, mutation, today) {
      return mutateProject(
        (repository) =>
          repository.archiveProject(id, expectedRevision, mutation, today),
        'lifecycle',
      )
    },
    async restoreProject(id, expectedRevision, mutation, today) {
      return mutateProject(
        (repository) =>
          repository.restoreProject(id, expectedRevision, mutation, today),
        'lifecycle',
      )
    },
    async listCategories(includeInactive) {
      return (await readRepository()).listCategories(includeInactive)
    },
    async createCategory(input, mutation) {
      return mutateDictionary(
        mutation,
        (repository) => repository.createCategory(input, mutation),
        persistCategory,
      )
    },
    async updateCategory(input, mutation) {
      return mutateDictionary(
        mutation,
        (repository) => repository.updateCategory(input, mutation),
        persistCategory,
      )
    },
    async deactivateCategory(id, expectedRevision, mutation) {
      return mutateDictionary(
        mutation,
        (repository) =>
          repository.deactivateCategory(id, expectedRevision, mutation),
        persistCategory,
      )
    },
    async reactivateCategory(id, expectedRevision, mutation) {
      return mutateDictionary(
        mutation,
        (repository) =>
          repository.reactivateCategory(id, expectedRevision, mutation),
        persistCategory,
      )
    },
    async listFundingSources(includeInactive) {
      return (await readRepository()).listFundingSources(includeInactive)
    },
    async createFundingSource(input, mutation) {
      return mutateDictionary(
        mutation,
        (repository) => repository.createFundingSource(input, mutation),
        persistFundingSource,
      )
    },
    async updateFundingSource(input, mutation) {
      return mutateDictionary(
        mutation,
        (repository) => repository.updateFundingSource(input, mutation),
        persistFundingSource,
      )
    },
    async deactivateFundingSource(id, expectedRevision, mutation) {
      return mutateDictionary(
        mutation,
        (repository) =>
          repository.deactivateFundingSource(id, expectedRevision, mutation),
        persistFundingSource,
      )
    },
    async reactivateFundingSource(id, expectedRevision, mutation) {
      return mutateDictionary(
        mutation,
        (repository) =>
          repository.reactivateFundingSource(id, expectedRevision, mutation),
        persistFundingSource,
      )
    },
    async searchTags(query, limit) {
      return (await readRepository()).searchTags(query, limit)
    },
    async createTag(input, mutation) {
      return mutateTag(mutation, (repository) =>
        repository.createTag(input, mutation),
      )
    },
    async updateTag(input, mutation) {
      return mutateTag(mutation, (repository) =>
        repository.updateTag(input, mutation),
      )
    },
    async statistics(includeZeroCountActiveDictionaries, today) {
      return (await readRepository()).statistics(
        includeZeroCountActiveDictionaries,
        today,
      )
    },
  }
}
