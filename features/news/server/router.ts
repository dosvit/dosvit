import {
  type NewsCategory,
  type NewsTag,
  newsContract,
} from '@dosvit/contracts/news'
import { implement, ORPCError } from '@orpc/server'

import { newsFeatureDefinition } from '../definition'
import type { NewsServerContext } from './context'
import type {
  NewsDictionaryMutationResult,
  NewsDictionaryRemoveResult,
  NewsMutation,
  NewsMutationResult,
  NewsRemoveResult,
  NewsTagMergeResult,
} from './repository'

const os = implement(newsContract).$context<NewsServerContext>()

const assertFeatureEnabled = (context: NewsServerContext): void => {
  if (
    context.municipality.enabledFeatureKeys.includes(newsFeatureDefinition.key)
  ) {
    return
  }
  throw new ORPCError('NOT_FOUND', {
    message: 'News is not enabled for this municipality.',
  })
}

const assertPermission = (
  context: NewsServerContext,
  permission: string,
): void => {
  if (!context.actor) {
    throw new ORPCError('UNAUTHORIZED')
  }
  const belongsToMunicipality =
    context.municipality.organizationId !== null &&
    context.actor.organizationId === context.municipality.organizationId
  if (!belongsToMunicipality || !context.actor.scopes.includes(permission)) {
    throw new ORPCError('FORBIDDEN', {
      message: `Permission ${permission} is required.`,
    })
  }
}

const hasPermission = (
  context: NewsServerContext,
  permission: string,
): boolean =>
  context.actor !== null &&
  context.municipality.organizationId !== null &&
  context.actor.organizationId === context.municipality.organizationId &&
  context.actor.scopes.includes(permission)

const createMutation = (context: NewsServerContext): NewsMutation => {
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

const requestArticleProjection = async (
  context: NewsServerContext,
  action:
    | 'create'
    | 'update'
    | 'publish'
    | 'unpublish'
    | 'archive'
    | 'restore'
    | 'remove',
  targetId: string,
): Promise<void> => {
  await context.newsSearchPublisher?.requestArticleProjection({
    municipalityId: context.municipality.id,
    requestId: context.requestId,
    action,
    targetId,
  })
}

const requestFullRebuild = async (
  context: NewsServerContext,
  action:
    | 'create-category'
    | 'update-category'
    | 'set-category-active'
    | 'remove-category'
    | 'create-tag'
    | 'update-tag'
    | 'merge-tag'
    | 'remove-tag',
  targetId: string,
): Promise<void> => {
  await context.newsSearchPublisher?.requestFullRebuild({
    municipalityId: context.municipality.id,
    requestId: context.requestId,
    action,
    targetId,
  })
}

const returnSavedArticle = (
  result: NewsMutationResult,
): Extract<NewsMutationResult, { readonly kind: 'saved' }>['article'] => {
  switch (result.kind) {
    case 'saved':
      return result.article
    case 'not-found':
    case 'reference-not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'News article or reference was not found.',
      })
    case 'object-not-ready':
      throw new ORPCError('CONFLICT', {
        message:
          'A News image is missing, not ready, not an image, or belongs to another feature.',
      })
    case 'nested-id-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A News gallery row belongs to another article.',
      })
    case 'slug-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A News article with this slug already exists.',
      })
    case 'inactive-category':
      throw new ORPCError('CONFLICT', {
        message: 'An article in an inactive category cannot be published.',
      })
    case 'editorial-permission-required':
      throw new ORPCError('FORBIDDEN', {
        message: 'News publish permission is required for editorial flags.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'The News article lifecycle transition is not allowed.',
      })
  }
}

const returnRemovedArticle = (
  result: NewsRemoveResult,
): { readonly id: string } => {
  switch (result.kind) {
    case 'removed':
      return { id: result.id }
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'News article was not found.',
      })
    case 'invalid-state':
      throw new ORPCError('CONFLICT', {
        message: 'Only an archived News article can be removed.',
      })
  }
}

const returnSavedDictionary = <Value extends NewsCategory | NewsTag>(
  result: NewsDictionaryMutationResult<Value>,
): Value => {
  switch (result.kind) {
    case 'saved':
      return result.value
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'News dictionary value was not found.',
      })
    case 'slug-conflict':
      throw new ORPCError('CONFLICT', {
        message: 'A News dictionary value with this slug already exists.',
      })
    case 'in-use':
      throw new ORPCError('CONFLICT', {
        message: 'News dictionary value is still in use.',
      })
  }
}

const returnRemovedDictionary = (
  result: NewsDictionaryRemoveResult,
): { readonly id: string } => {
  switch (result.kind) {
    case 'removed':
      return { id: result.id }
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'News dictionary value was not found.',
      })
    case 'in-use':
      throw new ORPCError('CONFLICT', {
        message: 'News dictionary value is still in use.',
      })
  }
}

const returnMergedTag = (result: NewsTagMergeResult): NewsTag => {
  switch (result.kind) {
    case 'merged':
      return result.tag
    case 'not-found':
      throw new ORPCError('NOT_FOUND', {
        message: 'News tag was not found.',
      })
    case 'same-tag':
      throw new ORPCError('CONFLICT', {
        message: 'A News tag cannot be merged into itself.',
      })
  }
}

const listPublic = os.list.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  return context.newsRepository.listPublic(input, context.now)
})

const getPublic = os.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  const article = await context.newsRepository.findPublic(
    input.slug,
    context.now,
  )
  if (!article) {
    throw new ORPCError('NOT_FOUND', {
      message: 'News article was not found.',
    })
  }
  return article
})

const listRelated = os.related.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  return context.newsRepository.listRelated(input, context.now)
})

const listReferences = os.references.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  return context.newsRepository.listPublicReferences(context.now)
})

const listAdminReferences = os.admin.references.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(context, newsFeatureDefinition.permissions.read)
  return context.newsRepository.listAdminReferences()
})

const listAdmin = os.admin.list.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, newsFeatureDefinition.permissions.read)
  return context.newsRepository.listAdmin(input)
})

const getAdmin = os.admin.get.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, newsFeatureDefinition.permissions.read)
  const article = await context.newsRepository.findAdmin(input.id)
  if (!article) {
    throw new ORPCError('NOT_FOUND', {
      message: 'News article was not found.',
    })
  }
  return article
})

const createAdmin = os.admin.create.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, newsFeatureDefinition.permissions.write)
  if (input.isPinned || input.isHighlighted) {
    assertPermission(context, newsFeatureDefinition.permissions.publish)
  }
  const saved = returnSavedArticle(
    await context.newsRepository.create(input, createMutation(context)),
  )
  await requestArticleProjection(context, 'create', saved.id)
  return saved
})

const updateAdmin = os.admin.update.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, newsFeatureDefinition.permissions.write)
  const { id, ...article } = input
  const saved = returnSavedArticle(
    await context.newsRepository.update(
      id,
      article,
      createMutation(context),
      hasPermission(context, newsFeatureDefinition.permissions.publish),
    ),
  )
  await requestArticleProjection(context, 'update', saved.id)
  return saved
})

const publishAdmin = os.admin.publish.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, newsFeatureDefinition.permissions.publish)
  const saved = returnSavedArticle(
    await context.newsRepository.publish(input, createMutation(context)),
  )
  await requestArticleProjection(context, 'publish', saved.id)
  return saved
})

const unpublishAdmin = os.admin.unpublish.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, newsFeatureDefinition.permissions.publish)
    const saved = returnSavedArticle(
      await context.newsRepository.unpublish(input.id, createMutation(context)),
    )
    await requestArticleProjection(context, 'unpublish', saved.id)
    return saved
  },
)

const archiveAdmin = os.admin.archive.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, newsFeatureDefinition.permissions.write)
  const saved = returnSavedArticle(
    await context.newsRepository.archive(input.id, createMutation(context)),
  )
  await requestArticleProjection(context, 'archive', saved.id)
  return saved
})

const restoreAdmin = os.admin.restore.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, newsFeatureDefinition.permissions.write)
  const saved = returnSavedArticle(
    await context.newsRepository.restore(input.id, createMutation(context)),
  )
  await requestArticleProjection(context, 'restore', saved.id)
  return saved
})

const removeAdmin = os.admin.remove.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, newsFeatureDefinition.permissions.write)
  const removed = returnRemovedArticle(
    await context.newsRepository.remove(input.id, createMutation(context)),
  )
  await requestArticleProjection(context, 'remove', removed.id)
  return removed
})

const listCategories = os.admin.categories.list.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(context, newsFeatureDefinition.permissions.read)
  return context.newsRepository.listCategories()
})

const createCategory = os.admin.categories.create.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, newsFeatureDefinition.permissions.dictionaries)
    const saved = returnSavedDictionary(
      await context.newsRepository.createCategory(
        input,
        createMutation(context),
      ),
    )
    await requestFullRebuild(context, 'create-category', saved.id)
    return saved
  },
)

const updateCategory = os.admin.categories.update.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, newsFeatureDefinition.permissions.dictionaries)
    const { id, ...value } = input
    const saved = returnSavedDictionary(
      await context.newsRepository.updateCategory(
        id,
        value,
        createMutation(context),
      ),
    )
    await requestFullRebuild(context, 'update-category', saved.id)
    return saved
  },
)

const setCategoryActive = os.admin.categories.setActive.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, newsFeatureDefinition.permissions.dictionaries)
    const saved = returnSavedDictionary(
      await context.newsRepository.setCategoryActive(
        input.id,
        input.isActive,
        createMutation(context),
      ),
    )
    await requestFullRebuild(context, 'set-category-active', saved.id)
    return saved
  },
)

const removeCategory = os.admin.categories.remove.handler(
  async ({ context, input }) => {
    assertFeatureEnabled(context)
    assertPermission(context, newsFeatureDefinition.permissions.dictionaries)
    const removed = returnRemovedDictionary(
      await context.newsRepository.removeCategory(
        input.id,
        createMutation(context),
      ),
    )
    await requestFullRebuild(context, 'remove-category', removed.id)
    return removed
  },
)

const listTags = os.admin.tags.list.handler(async ({ context }) => {
  assertFeatureEnabled(context)
  assertPermission(context, newsFeatureDefinition.permissions.read)
  return context.newsRepository.listTags()
})

const createTag = os.admin.tags.create.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, newsFeatureDefinition.permissions.dictionaries)
  const saved = returnSavedDictionary(
    await context.newsRepository.createTag(input, createMutation(context)),
  )
  await requestFullRebuild(context, 'create-tag', saved.id)
  return saved
})

const updateTag = os.admin.tags.update.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, newsFeatureDefinition.permissions.dictionaries)
  const { id, ...value } = input
  const saved = returnSavedDictionary(
    await context.newsRepository.updateTag(id, value, createMutation(context)),
  )
  await requestFullRebuild(context, 'update-tag', saved.id)
  return saved
})

const mergeTag = os.admin.tags.merge.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, newsFeatureDefinition.permissions.dictionaries)
  const saved = returnMergedTag(
    await context.newsRepository.mergeTag(
      input.sourceId,
      input.targetId,
      createMutation(context),
    ),
  )
  await requestFullRebuild(context, 'merge-tag', saved.id)
  return saved
})

const removeTag = os.admin.tags.remove.handler(async ({ context, input }) => {
  assertFeatureEnabled(context)
  assertPermission(context, newsFeatureDefinition.permissions.dictionaries)
  const removed = returnRemovedDictionary(
    await context.newsRepository.removeTag(input.id, createMutation(context)),
  )
  await requestFullRebuild(context, 'remove-tag', removed.id)
  return removed
})

export const newsRouter = os.router({
  list: listPublic,
  related: listRelated,
  get: getPublic,
  references: listReferences,
  admin: {
    references: listAdminReferences,
    list: listAdmin,
    get: getAdmin,
    create: createAdmin,
    update: updateAdmin,
    publish: publishAdmin,
    unpublish: unpublishAdmin,
    archive: archiveAdmin,
    restore: restoreAdmin,
    remove: removeAdmin,
    categories: {
      list: listCategories,
      create: createCategory,
      update: updateCategory,
      setActive: setCategoryActive,
      remove: removeCategory,
    },
    tags: {
      list: listTags,
      create: createTag,
      update: updateTag,
      merge: mergeTag,
      remove: removeTag,
    },
  },
})
