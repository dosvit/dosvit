import type {
  NewsAdminArticle,
  NewsAdminArticleItem,
  NewsArticleCard,
  NewsCategory,
  NewsPublicArticle,
  NewsPublicListInput,
  NewsStoredObject,
  NewsTag,
} from '@dosvit/contracts/news'
import {
  collectManagedImageObjectIds,
  sanitizeManagedRichText,
} from '@dosvit/rich-text'
import { isNewsPublicAt } from './publication-policy'
import type {
  InMemoryNewsRepository,
  NewsAuditEvent,
  NewsAuditWriter,
  NewsDocumentSeed,
  NewsMutation,
  NewsMutationResult,
  NewsRepositorySeed,
} from './repository'
import {
  cloneNewsArticle,
  createNewsAuditEvent,
  createNewsDictionaryAuditEvent,
} from './repository'

const ukrainianCollator = new Intl.Collator('uk-UA', {
  sensitivity: 'base',
  numeric: true,
})

const compareReferences = (
  left: NewsCategory | NewsTag,
  right: NewsCategory | NewsTag,
): number =>
  ukrainianCollator.compare(left.label, right.label) ||
  left.id.localeCompare(right.id)

const compareArticlesNewestFirst = (
  left: NewsAdminArticle,
  right: NewsAdminArticle,
): number =>
  (right.publishedAt ?? right.updatedAt).localeCompare(
    left.publishedAt ?? left.updatedAt,
  ) ||
  right.updatedAt.localeCompare(left.updatedAt) ||
  left.id.localeCompare(right.id)

const toAdminItem = (article: NewsAdminArticle): NewsAdminArticleItem => ({
  id: article.id,
  slug: article.slug,
  title: article.title,
  teaser: article.teaser,
  state: article.state,
  publishedAt: article.publishedAt,
  category: { ...article.category },
  tags: article.tags.map((tag) => ({ ...tag })),
  cover: article.cover ? { ...article.cover } : null,
  isPinned: article.isPinned,
  isHighlighted: article.isHighlighted,
  createdAt: article.createdAt,
  updatedAt: article.updatedAt,
})

const toCard = (article: NewsAdminArticle): NewsArticleCard => {
  if (!article.publishedAt) {
    throw new Error(
      `Published News article ${article.id} has no publication timestamp.`,
    )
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

const toPublicArticle = (
  article: NewsAdminArticle,
  publicDocumentIds: ReadonlySet<string>,
): NewsPublicArticle => ({
  ...toCard(article),
  bodyHtml: article.bodyHtml,
  gallery: article.gallery.map((item) => ({
    ...item,
    object: { ...item.object },
  })),
  documents: article.documents
    .filter((document) => publicDocumentIds.has(document.id))
    .map((document) => ({ ...document, type: { ...document.type } })),
  createdAt: article.createdAt,
})

const normalizeSearch = (value: string | undefined): string | null => {
  const normalized = value?.trim().toLocaleLowerCase('uk-UA')
  return normalized && normalized.length > 0 ? normalized : null
}

const matchesPublicQuery = (
  article: NewsAdminArticle,
  query: NewsPublicListInput,
): boolean => {
  const search = normalizeSearch(query.search)
  const haystack = [
    article.title,
    article.teaser,
    article.bodyHtml.replaceAll(/<[^>]*>/g, ' '),
    ...article.tags.map((tag) => tag.label),
  ]
    .join(' ')
    .toLocaleLowerCase('uk-UA')
  return (
    (!search || haystack.includes(search)) &&
    (query.categoryIds.length === 0 ||
      query.categoryIds.includes(article.category.id)) &&
    (query.tagIds.length === 0 ||
      article.tags.some((tag) => query.tagIds.includes(tag.id))) &&
    isWithinPublicationRange(
      article.publishedAt,
      query.publishedFrom,
      query.publishedTo,
    )
  )
}

const hasPublicFilters = (query: NewsPublicListInput): boolean =>
  Boolean(
    query.search ||
      query.categoryIds.length > 0 ||
      query.tagIds.length > 0 ||
      query.publishedFrom ||
      query.publishedTo,
  )

const isWithinPublicationRange = (
  publishedAt: string | null,
  publishedFrom: string | undefined,
  publishedTo: string | undefined,
): boolean => {
  if (!publishedFrom && !publishedTo) {
    return true
  }
  if (!publishedAt) {
    return false
  }
  const publicationTime = new Date(publishedAt).getTime()
  return (
    (!publishedFrom || publicationTime >= new Date(publishedFrom).getTime()) &&
    (!publishedTo || publicationTime <= new Date(publishedTo).getTime())
  )
}

const matchesAdminQuery = (
  article: NewsAdminArticle,
  query: Parameters<InMemoryNewsRepository['listAdmin']>[0],
): boolean => {
  const search = normalizeSearch(query.search)
  const haystack = [article.title, article.teaser, article.slug]
    .join(' ')
    .toLocaleLowerCase('uk-UA')
  return (
    (!search || haystack.includes(search)) &&
    (!query.state || article.state === query.state) &&
    (!query.categoryId || article.category.id === query.categoryId) &&
    (!query.tagId || article.tags.some((tag) => tag.id === query.tagId)) &&
    isWithinPublicationRange(
      article.publishedAt,
      query.publishedFrom,
      query.publishedTo,
    )
  )
}

/**
 * A complete single-municipality News aggregate. Mutations write audit before
 * swapping state so an audit failure cannot leave in-memory content changed.
 */
export const createInMemoryNewsRepository = (
  seed: NewsRepositorySeed = { categories: [], tags: [] },
  appendAuditEvent?: NewsAuditWriter['append'],
): InMemoryNewsRepository => {
  const categories = new Map(
    seed.categories.map((category) => [category.id, { ...category }]),
  )
  const tags = new Map(seed.tags.map((tag) => [tag.id, { ...tag }]))
  const storedObjects = new Map(
    (seed.storedObjects ?? []).map((object) => [object.id, { ...object }]),
  )
  const documents = new Map(
    (seed.documents ?? []).map((document) => [document.id, { ...document }]),
  )
  const publicDocumentIds = new Set(
    (seed.documents ?? [])
      .filter((document) => document.isPublic)
      .map((document) => document.id),
  )
  const articles = new Map(
    (seed.articles ?? []).map((article) => [
      article.id,
      cloneNewsArticle(article),
    ]),
  )
  const auditEvents: NewsAuditEvent[] = []

  const recordAudit = async (event: NewsAuditEvent): Promise<void> => {
    await appendAuditEvent?.(event)
    auditEvents.push(structuredClone(event))
  }

  const categoryAction = (
    verb: 'created' | 'updated' | 'activated' | 'deactivated' | 'removed',
  ): Exclude<NewsAuditEvent['action'], `news.article.${string}`> =>
    `news.category.${verb}`

  const tagAction = (
    verb: 'created' | 'updated' | 'merged' | 'removed',
  ): Exclude<NewsAuditEvent['action'], `news.article.${string}`> =>
    `news.tag.${verb}`

  const synchronizeCategory = (category: NewsCategory): void => {
    for (const [id, article] of articles) {
      if (article.category.id === category.id) {
        articles.set(id, { ...article, category: { ...category } })
      }
    }
  }

  const synchronizeTag = (tag: NewsTag): void => {
    for (const [id, article] of articles) {
      if (article.tags.some((value) => value.id === tag.id)) {
        articles.set(id, {
          ...article,
          tags: article.tags.map((value) =>
            value.id === tag.id ? { ...tag } : { ...value },
          ),
        })
      }
    }
  }

  const toStoredObject = (
    object: NonNullable<NewsRepositorySeed['storedObjects']>[number],
  ): NewsStoredObject => ({
    id: object.id,
    originalName: object.originalName,
    mediaType: object.mediaType,
    sizeBytes: object.sizeBytes,
    imageUrl: object.imageUrl,
  })

  const nestedIdsBelongToArticle = (
    articleId: string | null,
    input: Parameters<InMemoryNewsRepository['create']>[0],
  ): boolean => {
    const supplied = new Set(
      (input.gallery ?? []).flatMap((item) => (item.id ? [item.id] : [])),
    )
    if (supplied.size === 0) {
      return true
    }
    const owned = new Set(
      articleId
        ? (articles.get(articleId)?.gallery.map((item) => item.id) ?? [])
        : [],
    )
    const other = new Set(
      [...articles.values()]
        .filter((article) => article.id !== articleId)
        .flatMap((article) => article.gallery.map((item) => item.id)),
    )
    return [...supplied].every(
      (nestedId) => owned.has(nestedId) || !other.has(nestedId),
    )
  }

  const validateWrite = (
    id: string | null,
    input: Parameters<InMemoryNewsRepository['create']>[0],
  ):
    | {
        readonly category: NewsCategory
        readonly selectedTags: NewsTag[]
        readonly cover: NewsStoredObject | null
        readonly gallery: NewsAdminArticle['gallery']
        readonly selectedDocuments: NewsAdminArticle['documents']
        readonly body: NewsAdminArticle['body']
        readonly bodyHtml: string
      }
    | Exclude<NewsMutationResult, { readonly kind: 'saved' }> => {
    const galleryInput = input.gallery ?? []
    const documentIds = input.documentIds ?? []
    const coverObjectId = input.coverObjectId ?? null
    const inlineImageObjectIds = collectManagedImageObjectIds(input.body)
    const slugExists = [...articles.values()].some(
      (article) => article.id !== id && article.slug === input.slug,
    )
    if (slugExists) {
      return { kind: 'slug-conflict' }
    }

    const category = categories.get(input.categoryId)
    const selectedTags = input.tagIds.map((tagId) => tags.get(tagId))
    if (!category || selectedTags.some((tag) => !tag)) {
      return { kind: 'reference-not-found' }
    }
    const selectedDocuments = documentIds.map((documentId) =>
      documents.get(documentId),
    )
    if (selectedDocuments.some((document) => !document?.isPublic)) {
      return { kind: 'reference-not-found' }
    }
    if (!nestedIdsBelongToArticle(id, input)) {
      return { kind: 'nested-id-conflict' }
    }
    const objectIds = [
      ...(coverObjectId ? [coverObjectId] : []),
      ...galleryInput.map((item) => item.objectId),
      ...inlineImageObjectIds,
    ]
    const selectedObjects = objectIds.map((objectId) =>
      storedObjects.get(objectId),
    )
    if (
      selectedObjects.some(
        (object) =>
          !object ||
          (seed.municipalityId !== undefined &&
            object.municipalityId !== seed.municipalityId) ||
          object.ownerFeature !== 'news' ||
          object.state !== 'ready' ||
          !object.mediaType.startsWith('image/'),
      )
    ) {
      return { kind: 'object-not-ready' }
    }
    const objectFor = (objectId: string): NewsStoredObject => {
      const object = storedObjects.get(objectId)
      if (!object) {
        throw new Error(`Validated News object ${objectId} is missing.`)
      }
      return toStoredObject(object)
    }
    if (
      inlineImageObjectIds.some(
        (objectId) => objectFor(objectId).imageUrl === null,
      )
    ) {
      return { kind: 'object-not-ready' }
    }
    const body = sanitizeManagedRichText(input.body, {
      resolveManagedImageUrl: (objectId) => objectFor(objectId).imageUrl,
    })
    return {
      category,
      selectedTags: selectedTags.filter((tag): tag is NewsTag => Boolean(tag)),
      cover: coverObjectId ? objectFor(coverObjectId) : null,
      gallery: galleryInput
        .map((item) => ({
          id: item.id ?? crypto.randomUUID(),
          object: objectFor(item.objectId),
          caption: item.caption,
          sortOrder: item.sortOrder,
        }))
        .sort((left, right) => left.sortOrder - right.sortOrder),
      selectedDocuments: selectedDocuments
        .filter((document): document is NewsDocumentSeed => Boolean(document))
        .map(({ isPublic: _isPublic, ...document }) => ({
          ...document,
          type: { ...document.type },
        })),
      body: body.document,
      bodyHtml: body.html,
    }
  }

  const displacedPinFor = (
    id: string,
    shouldPin: boolean,
  ): NewsAdminArticle | null => {
    if (!shouldPin) {
      return null
    }
    return (
      [...articles.values()].find(
        (article) => article.id !== id && article.isPinned,
      ) ?? null
    )
  }

  const saveArticle = async (
    previous: NewsAdminArticle | null,
    article: NewsAdminArticle,
    action: NewsAuditEvent['action'],
    mutation: NewsMutation,
  ): Promise<NewsMutationResult> => {
    const displaced = displacedPinFor(article.id, article.isPinned)
    await recordAudit(
      createNewsAuditEvent(
        action,
        previous,
        article,
        mutation,
        displaced?.id ?? null,
      ),
    )
    if (displaced) {
      articles.set(displaced.id, {
        ...displaced,
        isPinned: false,
        updatedAt: mutation.occurredAt.toISOString(),
      })
    }
    articles.set(article.id, cloneNewsArticle(article))
    return {
      kind: 'saved',
      article: cloneNewsArticle(article),
      displacedPinnedArticleId: displaced?.id ?? null,
    }
  }

  const lifecycle = async (
    id: string,
    allowedState: NewsAdminArticle['state'],
    nextState: NewsAdminArticle['state'],
    action: NewsAuditEvent['action'],
    mutation: NewsMutation,
    publishedAt: string | null,
  ): Promise<NewsMutationResult> => {
    const current = articles.get(id)
    if (!current) {
      return { kind: 'not-found' }
    }
    if (current.state !== allowedState) {
      return { kind: 'invalid-state' }
    }
    const article: NewsAdminArticle = {
      ...current,
      state: nextState,
      publishedAt,
      updatedAt: mutation.occurredAt.toISOString(),
    }
    return saveArticle(current, article, action, mutation)
  }

  return {
    async listPublic(query, now) {
      const visible = [...articles.values()]
        .filter(
          (article) =>
            isNewsPublicAt(article, now) && matchesPublicQuery(article, query),
        )
        .sort(compareArticlesNewestFirst)
      const filtered = hasPublicFilters(query)
      const pinnedArticle = filtered
        ? null
        : (visible.find((article) => article.isPinned) ?? null)
      const ordinary = pinnedArticle
        ? visible.filter((article) => article.id !== pinnedArticle.id)
        : visible
      const offset = (query.page - 1) * query.pageSize
      return {
        pinned: pinnedArticle ? toCard(pinnedArticle) : null,
        items: ordinary.slice(offset, offset + query.pageSize).map(toCard),
        page: query.page,
        pageSize: query.pageSize,
        total: ordinary.length,
      }
    },

    async findPublic(slug, now) {
      const article = [...articles.values()].find(
        (candidate) => candidate.slug === slug,
      )
      return article && isNewsPublicAt(article, now)
        ? toPublicArticle(article, publicDocumentIds)
        : null
    },

    async listRelated(input, now) {
      return [...articles.values()]
        .filter(
          (article) =>
            article.id !== input.excludeArticleId &&
            isNewsPublicAt(article, now) &&
            article.tags.some((tag) => tag.id === input.tagId),
        )
        .sort(compareArticlesNewestFirst)
        .slice(0, input.limit)
        .map(toCard)
    },

    async listPublicReferences(now) {
      const publicArticles = [...articles.values()].filter((article) =>
        isNewsPublicAt(article, now),
      )
      const publicCategoryIds = new Set(
        publicArticles.map((article) => article.category.id),
      )
      const publicTagIds = new Set(
        publicArticles.flatMap((article) => article.tags.map((tag) => tag.id)),
      )
      return {
        categories: [...categories.values()]
          .filter((category) => publicCategoryIds.has(category.id))
          .sort(compareReferences)
          .map((category) => ({ ...category })),
        tags: [...tags.values()]
          .filter((tag) => publicTagIds.has(tag.id))
          .sort(compareReferences)
          .map((tag) => ({ ...tag })),
      }
    },

    async listAdminReferences() {
      return {
        categories: [...categories.values()]
          .sort(compareReferences)
          .map((category) => ({ ...category })),
        tags: [...tags.values()].sort(compareReferences).map((tag) => ({
          ...tag,
        })),
        documents: [...documents.values()]
          .filter((document) => document.isPublic)
          .sort(
            (left, right) =>
              right.publicationDate.localeCompare(left.publicationDate) ||
              ukrainianCollator.compare(left.title, right.title) ||
              left.id.localeCompare(right.id),
          )
          .map(({ isPublic: _isPublic, ...document }) => ({
            ...document,
            type: { ...document.type },
          })),
      }
    },

    async listAdmin(query) {
      const filtered = [...articles.values()]
        .filter((article) => matchesAdminQuery(article, query))
        .sort(compareArticlesNewestFirst)
      const offset = (query.page - 1) * query.pageSize
      return {
        items: filtered.slice(offset, offset + query.pageSize).map(toAdminItem),
        page: query.page,
        pageSize: query.pageSize,
        total: filtered.length,
      }
    },

    async findAdmin(id) {
      const article = articles.get(id)
      return article ? cloneNewsArticle(article) : null
    },

    async create(input, mutation) {
      const resolved = validateWrite(null, input)
      if ('kind' in resolved) {
        return resolved
      }
      const timestamp = mutation.occurredAt.toISOString()
      const article: NewsAdminArticle = {
        id: crypto.randomUUID(),
        slug: input.slug,
        title: input.title,
        teaser: input.teaser,
        state: 'draft',
        publishedAt: null,
        category: { ...resolved.category },
        tags: resolved.selectedTags.map((tag) => ({ ...tag })),
        body: structuredClone(resolved.body),
        bodyHtml: resolved.bodyHtml,
        cover: resolved.cover ? { ...resolved.cover } : null,
        gallery: resolved.gallery,
        documents: resolved.selectedDocuments,
        isPinned: input.isPinned,
        isHighlighted: input.isHighlighted,
        createdAt: timestamp,
        updatedAt: timestamp,
      }
      return saveArticle(null, article, 'news.article.created', mutation)
    },

    async update(id, input, mutation, canManageEditorialFlags) {
      const current = articles.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.state !== 'draft') {
        return { kind: 'invalid-state' }
      }
      if (
        !canManageEditorialFlags &&
        (current.isPinned !== input.isPinned ||
          current.isHighlighted !== input.isHighlighted)
      ) {
        return { kind: 'editorial-permission-required' }
      }
      const resolved = validateWrite(id, input)
      if ('kind' in resolved) {
        return resolved
      }
      const article: NewsAdminArticle = {
        ...current,
        slug: input.slug,
        title: input.title,
        teaser: input.teaser,
        category: { ...resolved.category },
        tags: resolved.selectedTags.map((tag) => ({ ...tag })),
        body: structuredClone(resolved.body),
        bodyHtml: resolved.bodyHtml,
        cover: resolved.cover ? { ...resolved.cover } : null,
        gallery: resolved.gallery,
        documents: resolved.selectedDocuments,
        isPinned: input.isPinned,
        isHighlighted: input.isHighlighted,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      return saveArticle(current, article, 'news.article.updated', mutation)
    },

    async publish(input, mutation) {
      const current = articles.get(input.id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.state !== 'draft') {
        return { kind: 'invalid-state' }
      }
      if (!current.category.isActive) {
        return { kind: 'inactive-category' }
      }
      const publishedAt = input.publishedAt ?? mutation.occurredAt.toISOString()
      const action =
        new Date(publishedAt) > mutation.occurredAt
          ? 'news.article.scheduled'
          : 'news.article.published'
      const article: NewsAdminArticle = {
        ...current,
        state: 'published',
        publishedAt,
        updatedAt: mutation.occurredAt.toISOString(),
      }
      return saveArticle(current, article, action, mutation)
    },

    async unpublish(id, mutation) {
      return lifecycle(
        id,
        'published',
        'draft',
        'news.article.unpublished',
        mutation,
        null,
      )
    },

    async archive(id, mutation) {
      const current = articles.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.state === 'archived') {
        return { kind: 'invalid-state' }
      }
      const article: NewsAdminArticle = {
        ...current,
        state: 'archived',
        updatedAt: mutation.occurredAt.toISOString(),
      }
      return saveArticle(current, article, 'news.article.archived', mutation)
    },

    async restore(id, mutation) {
      return lifecycle(
        id,
        'archived',
        'draft',
        'news.article.restored',
        mutation,
        null,
      )
    },

    async remove(id, mutation) {
      const current = articles.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (current.state !== 'archived') {
        return { kind: 'invalid-state' }
      }
      await recordAudit(
        createNewsAuditEvent(
          'news.article.removed',
          current,
          current,
          mutation,
        ),
      )
      articles.delete(id)
      return { kind: 'removed', id }
    },

    async listCategories() {
      return [...categories.values()]
        .sort(compareReferences)
        .map((value) => ({ ...value }))
    },

    async createCategory(input, mutation) {
      if ([...categories.values()].some((value) => value.slug === input.slug)) {
        return { kind: 'slug-conflict' }
      }
      const value: NewsCategory = {
        id: crypto.randomUUID(),
        ...input,
        isActive: true,
      }
      await recordAudit(
        createNewsDictionaryAuditEvent(
          categoryAction('created'),
          'category',
          value,
          mutation,
        ),
      )
      categories.set(value.id, { ...value })
      return { kind: 'saved', value: { ...value } }
    },

    async updateCategory(id, input, mutation) {
      const current = categories.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (
        [...categories.values()].some(
          (value) => value.id !== id && value.slug === input.slug,
        )
      ) {
        return { kind: 'slug-conflict' }
      }
      const value: NewsCategory = { ...current, ...input }
      await recordAudit(
        createNewsDictionaryAuditEvent(
          categoryAction('updated'),
          'category',
          value,
          mutation,
        ),
      )
      categories.set(id, { ...value })
      synchronizeCategory(value)
      return { kind: 'saved', value: { ...value } }
    },

    async setCategoryActive(id, isActive, mutation) {
      const current = categories.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      const value: NewsCategory = { ...current, isActive }
      await recordAudit(
        createNewsDictionaryAuditEvent(
          categoryAction(isActive ? 'activated' : 'deactivated'),
          'category',
          value,
          mutation,
        ),
      )
      categories.set(id, { ...value })
      synchronizeCategory(value)
      return { kind: 'saved', value: { ...value } }
    },

    async removeCategory(id, mutation) {
      const current = categories.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (
        [...articles.values()].some((article) => article.category.id === id)
      ) {
        return { kind: 'in-use' }
      }
      await recordAudit(
        createNewsDictionaryAuditEvent(
          categoryAction('removed'),
          'category',
          current,
          mutation,
        ),
      )
      categories.delete(id)
      return { kind: 'removed', id }
    },

    async listTags() {
      return [...tags.values()]
        .sort(compareReferences)
        .map((value) => ({ ...value }))
    },

    async createTag(input, mutation) {
      if ([...tags.values()].some((value) => value.slug === input.slug)) {
        return { kind: 'slug-conflict' }
      }
      const value: NewsTag = { id: crypto.randomUUID(), ...input }
      await recordAudit(
        createNewsDictionaryAuditEvent(
          tagAction('created'),
          'tag',
          value,
          mutation,
        ),
      )
      tags.set(value.id, { ...value })
      return { kind: 'saved', value: { ...value } }
    },

    async updateTag(id, input, mutation) {
      const current = tags.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (
        [...tags.values()].some(
          (value) => value.id !== id && value.slug === input.slug,
        )
      ) {
        return { kind: 'slug-conflict' }
      }
      const value: NewsTag = { ...current, ...input }
      await recordAudit(
        createNewsDictionaryAuditEvent(
          tagAction('updated'),
          'tag',
          value,
          mutation,
        ),
      )
      tags.set(id, { ...value })
      synchronizeTag(value)
      return { kind: 'saved', value: { ...value } }
    },

    async mergeTag(sourceId, targetId, mutation) {
      if (sourceId === targetId) {
        return { kind: 'same-tag' }
      }
      const source = tags.get(sourceId)
      const target = tags.get(targetId)
      if (!source || !target) {
        return { kind: 'not-found' }
      }
      const replacements = [...articles.entries()].flatMap(([id, article]) => {
        if (!article.tags.some((value) => value.id === sourceId)) {
          return []
        }
        const retained = article.tags.filter((value) => value.id !== sourceId)
        const mergedTags = retained.some((value) => value.id === targetId)
          ? retained
          : [...retained, { ...target }]
        return [[id, { ...article, tags: mergedTags }] as const]
      })
      await recordAudit(
        createNewsDictionaryAuditEvent(
          tagAction('merged'),
          'tag',
          source,
          mutation,
          targetId,
        ),
      )
      for (const [id, article] of replacements) {
        articles.set(id, cloneNewsArticle(article))
      }
      tags.delete(sourceId)
      return { kind: 'merged', sourceId, tag: { ...target } }
    },

    async removeTag(id, mutation) {
      const current = tags.get(id)
      if (!current) {
        return { kind: 'not-found' }
      }
      if (
        [...articles.values()].some((article) =>
          article.tags.some((value) => value.id === id),
        )
      ) {
        return { kind: 'in-use' }
      }
      await recordAudit(
        createNewsDictionaryAuditEvent(
          tagAction('removed'),
          'tag',
          current,
          mutation,
        ),
      )
      tags.delete(id)
      return { kind: 'removed', id }
    },

    listAuditEvents() {
      return auditEvents.map((event) => structuredClone(event))
    },
  }
}
