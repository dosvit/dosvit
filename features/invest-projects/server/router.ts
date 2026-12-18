import {
  type InvestmentProjectAdminDetail,
  type InvestmentProjectCategory,
  type InvestmentProjectFundingSource,
  type InvestmentProjectTag,
  investmentProjectsContract,
} from '@dosvit/contracts/invest-projects'
import { implement, ORPCError } from '@orpc/server'

import { investmentProjectsFeatureDefinition } from '../definition'
import type { InvestmentProjectsServerContext } from './context'
import { toUkrainianBusinessDate } from './progress'
import type {
  InvestmentProjectDictionaryMutationResult,
  InvestmentProjectMutation,
  InvestmentProjectMutationResult,
  InvestmentProjectTagMutationResult,
} from './repository'
import { prepareInvestmentProjectWrite } from './rich-text-policy'

const os = implement(
  investmentProjectsContract,
).$context<InvestmentProjectsServerContext>()

const featureEnabled = (context: InvestmentProjectsServerContext): boolean =>
  context.municipality.enabledFeatureKeys.includes(
    investmentProjectsFeatureDefinition.key,
  )

const assertPublicFeatureEnabled = (
  context: InvestmentProjectsServerContext,
): void => {
  if (!featureEnabled(context)) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Investment Projects is unavailable.',
    })
  }
}

const assertAdminFeatureEnabled = (
  context: InvestmentProjectsServerContext,
): void => {
  if (!featureEnabled(context)) {
    throw new ORPCError('FEATURE_DISABLED', {
      message: 'Investment Projects is disabled for this municipality.',
    })
  }
}

const assertPermission = (
  context: InvestmentProjectsServerContext,
  permission: string,
): void => {
  if (!context.actor) {
    throw new ORPCError('UNAUTHORIZED')
  }
  const correctOrganization =
    context.municipality.organizationId !== null &&
    context.actor.organizationId === context.municipality.organizationId
  if (!correctOrganization || !context.actor.scopes.includes(permission)) {
    throw new ORPCError('FORBIDDEN', {
      message: `Permission ${permission} is required.`,
    })
  }
}

const createMutation = (
  context: InvestmentProjectsServerContext,
): InvestmentProjectMutation => {
  if (!context.actor) {
    throw new ORPCError('UNAUTHORIZED')
  }
  return {
    actor: {
      id: context.actor.actorId,
      municipalityId: context.municipality.id,
      subject: context.actor.subject,
      organizationId: context.actor.organizationId,
      displayName: context.actor.displayName,
    },
    requestId: context.requestId,
    occurredAt: context.now,
  }
}

const requestProjectProjection = async (
  context: InvestmentProjectsServerContext,
  action: 'create-project' | 'update-project' | 'transition-project',
  targetId: string,
): Promise<void> => {
  await context.investmentProjectsSearchPublisher?.requestProjectProjection({
    municipalityId: context.municipality.id,
    requestId: context.requestId,
    action,
    targetId,
  })
}

const requestSearchRebuild = async (
  context: InvestmentProjectsServerContext,
  action:
    | 'create-category'
    | 'update-category'
    | 'set-category-active'
    | 'create-funding-source'
    | 'update-funding-source'
    | 'set-funding-source-active'
    | 'create-tag'
    | 'update-tag',
  targetId: string,
): Promise<void> => {
  await context.investmentProjectsSearchPublisher?.requestInvestmentProjectsRebuild(
    {
      municipalityId: context.municipality.id,
      requestId: context.requestId,
      action,
      targetId,
    },
  )
}

const returnSavedProject = (
  result: InvestmentProjectMutationResult,
): InvestmentProjectAdminDetail => {
  switch (result.kind) {
    case 'saved':
      return result.project
    case 'not-found':
    case 'reference-not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Investment Project or municipality reference was not found.',
      })
    case 'slug-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'Another Investment Project already uses this slug.',
      })
    case 'revision-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'The Investment Project was changed by another editor.',
      })
    case 'object-not-ready':
      throw new ORPCError('CONFLICT', {
        message:
          'An attachment is not ready or belongs to another municipality or feature.',
      })
    case 'inactive-reference':
      throw new ORPCError('CONFLICT', {
        message:
          'A Project with an inactive Category or Funding source cannot be published.',
      })
    case 'nested-id-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A nested Project item belongs to another Project.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'The Investment Project lifecycle transition is not allowed.',
      })
  }
}

const returnSavedDictionary = <
  Item extends InvestmentProjectCategory | InvestmentProjectFundingSource,
>(
  result: InvestmentProjectDictionaryMutationResult<Item>,
): {
  readonly item: Item
  readonly affectedPublishedProjects: number
} => {
  switch (result.kind) {
    case 'saved':
      return {
        item: result.item,
        affectedPublishedProjects: result.affectedPublishedProjects,
      }
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Investment Projects dictionary item was not found.',
      })
    case 'revision-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'The dictionary item was changed by another editor.',
      })
    case 'slug-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'Another Category already uses this slug.',
      })
    case 'name-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'Another dictionary item already uses this name.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'The dictionary item already has the requested state.',
      })
  }
}

const returnSavedTag = (
  result: InvestmentProjectTagMutationResult,
): InvestmentProjectTag => {
  switch (result.kind) {
    case 'saved':
      return result.item
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'Investment Project Tag was not found.',
      })
    case 'name-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'Another Tag already uses this name.',
      })
    case 'revision-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'The Tag was changed by another editor.',
      })
  }
}

const listPublic = os.list.handler(async ({ context, input }) => {
  assertPublicFeatureEnabled(context)
  return context.investmentProjectsRepository.listPublic(
    input,
    toUkrainianBusinessDate(context.now),
  )
})

const getPublic = os.getBySlug.handler(async ({ context, input }) => {
  assertPublicFeatureEnabled(context)
  const project = await context.investmentProjectsRepository.findPublic(
    input.slug,
    toUkrainianBusinessDate(context.now),
  )
  if (!project) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Investment Project was not found.',
    })
  }
  return project
})

const facetsPublic = os.facets.handler(async ({ context, input }) => {
  assertPublicFeatureEnabled(context)
  return context.investmentProjectsRepository.facets(
    input,
    toUkrainianBusinessDate(context.now),
  )
})

const listAdmin = os.admin.list.handler(async ({ context, input }) => {
  assertAdminFeatureEnabled(context)
  assertPermission(
    context,
    investmentProjectsFeatureDefinition.permissions.read,
  )
  return context.investmentProjectsRepository.listAdmin(
    input,
    toUkrainianBusinessDate(context.now),
  )
})

const getAdmin = os.admin.get.handler(async ({ context, input }) => {
  assertAdminFeatureEnabled(context)
  assertPermission(
    context,
    investmentProjectsFeatureDefinition.permissions.read,
  )
  const project = await context.investmentProjectsRepository.findAdmin(
    input.id,
    toUkrainianBusinessDate(context.now),
  )
  if (!project) {
    throw new ORPCError('NOT_FOUND', {
      message: 'Investment Project was not found.',
    })
  }
  return project
})

const createAdmin = os.admin.create.handler(async ({ context, input }) => {
  assertAdminFeatureEnabled(context)
  assertPermission(
    context,
    investmentProjectsFeatureDefinition.permissions.write,
  )
  const saved = returnSavedProject(
    await context.investmentProjectsRepository.createProject(
      prepareInvestmentProjectWrite(input),
      createMutation(context),
      toUkrainianBusinessDate(context.now),
    ),
  )
  await requestProjectProjection(context, 'create-project', saved.id)
  return saved
})

const updateAdmin = os.admin.update.handler(async ({ context, input }) => {
  assertAdminFeatureEnabled(context)
  assertPermission(
    context,
    investmentProjectsFeatureDefinition.permissions.write,
  )
  const { id, expectedRevision, ...submitted } = input
  const saved = returnSavedProject(
    await context.investmentProjectsRepository.updateProject(
      id,
      expectedRevision,
      prepareInvestmentProjectWrite(submitted),
      createMutation(context),
      toUkrainianBusinessDate(context.now),
    ),
  )
  await requestProjectProjection(context, 'update-project', saved.id)
  return saved
})

const lifecycle =
  (
    operation:
      | 'publishProject'
      | 'unpublishProject'
      | 'archiveProject'
      | 'restoreProject',
  ) =>
  async (
    context: InvestmentProjectsServerContext,
    input: { readonly id: string; readonly expectedRevision: number },
  ): Promise<InvestmentProjectAdminDetail> => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      investmentProjectsFeatureDefinition.permissions.publish,
    )
    const saved = returnSavedProject(
      await context.investmentProjectsRepository[operation](
        input.id,
        input.expectedRevision,
        createMutation(context),
        toUkrainianBusinessDate(context.now),
      ),
    )
    await requestProjectProjection(context, 'transition-project', saved.id)
    return saved
  }

const publishAdmin = os.admin.publish.handler(({ context, input }) =>
  lifecycle('publishProject')(context, input),
)
const unpublishAdmin = os.admin.unpublish.handler(({ context, input }) =>
  lifecycle('unpublishProject')(context, input),
)
const archiveAdmin = os.admin.archive.handler(({ context, input }) =>
  lifecycle('archiveProject')(context, input),
)
const restoreAdmin = os.admin.restore.handler(({ context, input }) =>
  lifecycle('restoreProject')(context, input),
)

const listCategoriesAdmin = os.admin.categories.list.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      investmentProjectsFeatureDefinition.permissions.read,
    )
    return context.investmentProjectsRepository.listCategories(
      input.includeInactive,
    )
  },
)

const createCategoryAdmin = os.admin.categories.create.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      investmentProjectsFeatureDefinition.permissions.dictionaries,
    )
    const result = await context.investmentProjectsRepository.createCategory(
      input,
      createMutation(context),
    )
    const saved = returnSavedDictionary(result)
    await requestSearchRebuild(context, 'create-category', saved.item.id)
    return saved.item
  },
)

const updateCategoryAdmin = os.admin.categories.update.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      investmentProjectsFeatureDefinition.permissions.dictionaries,
    )
    const result = await context.investmentProjectsRepository.updateCategory(
      input,
      createMutation(context),
    )
    const saved = returnSavedDictionary(result)
    await requestSearchRebuild(context, 'update-category', saved.item.id)
    return saved.item
  },
)

const deactivateCategoryAdmin = os.admin.categories.deactivate.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      investmentProjectsFeatureDefinition.permissions.dictionaries,
    )
    const saved = returnSavedDictionary(
      await context.investmentProjectsRepository.deactivateCategory(
        input.id,
        input.expectedRevision,
        createMutation(context),
      ),
    )
    await requestSearchRebuild(context, 'set-category-active', saved.item.id)
    return saved
  },
)

const reactivateCategoryAdmin = os.admin.categories.reactivate.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      investmentProjectsFeatureDefinition.permissions.dictionaries,
    )
    const saved = returnSavedDictionary(
      await context.investmentProjectsRepository.reactivateCategory(
        input.id,
        input.expectedRevision,
        createMutation(context),
      ),
    )
    await requestSearchRebuild(context, 'set-category-active', saved.item.id)
    return saved
  },
)

const listFundingSourcesAdmin = os.admin.fundingSources.list.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      investmentProjectsFeatureDefinition.permissions.read,
    )
    return context.investmentProjectsRepository.listFundingSources(
      input.includeInactive,
    )
  },
)

const createFundingSourceAdmin = os.admin.fundingSources.create.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      investmentProjectsFeatureDefinition.permissions.dictionaries,
    )
    const result =
      await context.investmentProjectsRepository.createFundingSource(
        input,
        createMutation(context),
      )
    const saved = returnSavedDictionary(result)
    await requestSearchRebuild(context, 'create-funding-source', saved.item.id)
    return saved.item
  },
)

const updateFundingSourceAdmin = os.admin.fundingSources.update.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      investmentProjectsFeatureDefinition.permissions.dictionaries,
    )
    const result =
      await context.investmentProjectsRepository.updateFundingSource(
        input,
        createMutation(context),
      )
    const saved = returnSavedDictionary(result)
    await requestSearchRebuild(context, 'update-funding-source', saved.item.id)
    return saved.item
  },
)

const deactivateFundingSourceAdmin = os.admin.fundingSources.deactivate.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      investmentProjectsFeatureDefinition.permissions.dictionaries,
    )
    const saved = returnSavedDictionary(
      await context.investmentProjectsRepository.deactivateFundingSource(
        input.id,
        input.expectedRevision,
        createMutation(context),
      ),
    )
    await requestSearchRebuild(
      context,
      'set-funding-source-active',
      saved.item.id,
    )
    return saved
  },
)

const reactivateFundingSourceAdmin = os.admin.fundingSources.reactivate.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      investmentProjectsFeatureDefinition.permissions.dictionaries,
    )
    const saved = returnSavedDictionary(
      await context.investmentProjectsRepository.reactivateFundingSource(
        input.id,
        input.expectedRevision,
        createMutation(context),
      ),
    )
    await requestSearchRebuild(
      context,
      'set-funding-source-active',
      saved.item.id,
    )
    return saved
  },
)

const searchTagsAdmin = os.admin.tags.search.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      investmentProjectsFeatureDefinition.permissions.read,
    )
    return context.investmentProjectsRepository.searchTags(input.q, input.limit)
  },
)

const createTagAdmin = os.admin.tags.create.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      investmentProjectsFeatureDefinition.permissions.write,
    )
    const saved = returnSavedTag(
      await context.investmentProjectsRepository.createTag(
        input,
        createMutation(context),
      ),
    )
    await requestSearchRebuild(context, 'create-tag', saved.id)
    return saved
  },
)

const updateTagAdmin = os.admin.tags.update.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      investmentProjectsFeatureDefinition.permissions.write,
    )
    const saved = returnSavedTag(
      await context.investmentProjectsRepository.updateTag(
        input,
        createMutation(context),
      ),
    )
    await requestSearchRebuild(context, 'update-tag', saved.id)
    return saved
  },
)

const statisticsAdmin = os.admin.statistics.handler(
  async ({ context, input }) => {
    assertAdminFeatureEnabled(context)
    assertPermission(
      context,
      investmentProjectsFeatureDefinition.permissions.read,
    )
    return context.investmentProjectsRepository.statistics(
      input.includeZeroCountActiveDictionaries,
      toUkrainianBusinessDate(context.now),
    )
  },
)

export const investmentProjectsRouter = os.router({
  list: listPublic,
  getBySlug: getPublic,
  facets: facetsPublic,
  admin: {
    list: listAdmin,
    get: getAdmin,
    create: createAdmin,
    update: updateAdmin,
    publish: publishAdmin,
    unpublish: unpublishAdmin,
    archive: archiveAdmin,
    restore: restoreAdmin,
    categories: {
      list: listCategoriesAdmin,
      create: createCategoryAdmin,
      update: updateCategoryAdmin,
      deactivate: deactivateCategoryAdmin,
      reactivate: reactivateCategoryAdmin,
    },
    fundingSources: {
      list: listFundingSourcesAdmin,
      create: createFundingSourceAdmin,
      update: updateFundingSourceAdmin,
      deactivate: deactivateFundingSourceAdmin,
      reactivate: reactivateFundingSourceAdmin,
    },
    tags: {
      search: searchTagsAdmin,
      create: createTagAdmin,
      update: updateTagAdmin,
    },
    statistics: statisticsAdmin,
  },
})
