import type { DocumentReference } from '@dosvit/contracts/documents'
import type {
  NewsAdminArticle,
  NewsAdminList,
  NewsAdminListInput,
  NewsAdminReferences,
  NewsArticleCard,
  NewsArticleWrite,
  NewsCategory,
  NewsCategoryWrite,
  NewsPublicArticle,
  NewsPublicList,
  NewsPublicListInput,
  NewsPublish,
  NewsReferences,
  NewsRelatedInput,
  NewsStoredObject,
  NewsTag,
  NewsTagWrite,
} from '@dosvit/contracts/news'
import type { TiptapManagedDocument } from '@dosvit/contracts/rich-text'
import { collectManagedImageObjectIds } from '@dosvit/rich-text'

export type PreparedNewsArticleWrite = Omit<
  NewsArticleWrite,
  'body' | 'coverObjectId' | 'gallery' | 'documentIds'
> & {
  readonly body: TiptapManagedDocument
  readonly coverObjectId?: string | null
  readonly gallery?: NewsArticleWrite['gallery']
  readonly documentIds?: readonly string[]
}

export type NewsMutation = {
  readonly actor: {
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly occurredAt: Date
}

export type NewsAuditEvent = {
  readonly actor: {
    readonly kind: 'authenticated'
    readonly id: string
    readonly municipalityId: string
    readonly subject: string
    readonly organizationId: string
    readonly displayName: string | null
  }
  readonly requestId: string
  readonly featureKey: 'news'
  readonly action:
    | 'news.article.created'
    | 'news.article.updated'
    | 'news.article.published'
    | 'news.article.scheduled'
    | 'news.article.unpublished'
    | 'news.article.archived'
    | 'news.article.restored'
    | 'news.article.removed'
    | 'news.category.created'
    | 'news.category.updated'
    | 'news.category.activated'
    | 'news.category.deactivated'
    | 'news.category.removed'
    | 'news.tag.created'
    | 'news.tag.updated'
    | 'news.tag.merged'
    | 'news.tag.removed'
  readonly target: {
    readonly type: 'news-article' | 'news-category' | 'news-tag'
    readonly id: string
  }
  readonly details: {
    readonly slug: string
    readonly previousState: NewsAdminArticle['state'] | null
    readonly state: NewsAdminArticle['state'] | null
    readonly publishedAt: string | null
    readonly isPinned: boolean
    readonly isHighlighted: boolean
    readonly displacedPinnedArticleId: string | null
    readonly mergedIntoTagId: string | null
    readonly objectIds: readonly string[]
    readonly inlineImageObjectIds: readonly string[]
    readonly documentIds: readonly string[]
  }
  readonly occurredAt: Date
}

export type NewsAuditWriter = {
  readonly append: (event: NewsAuditEvent) => Promise<unknown>
}

export type NewsMutationResult =
  | {
      readonly kind: 'saved'
      readonly article: NewsAdminArticle
      readonly displacedPinnedArticleId: string | null
    }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'slug-conflict' }
  | { readonly kind: 'reference-not-found' }
  | { readonly kind: 'object-not-ready' }
  | { readonly kind: 'nested-id-conflict' }
  | { readonly kind: 'inactive-category' }
  | { readonly kind: 'editorial-permission-required' }
  | { readonly kind: 'invalid-state' }

export type NewsRemoveResult =
  | { readonly kind: 'removed'; readonly id: string }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'invalid-state' }

export type NewsDictionaryMutationResult<Value extends NewsCategory | NewsTag> =
  | { readonly kind: 'saved'; readonly value: Value }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'slug-conflict' }
  | { readonly kind: 'in-use' }

export type NewsDictionaryRemoveResult =
  | { readonly kind: 'removed'; readonly id: string }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'in-use' }

export type NewsTagMergeResult =
  | {
      readonly kind: 'merged'
      readonly sourceId: string
      readonly tag: NewsTag
    }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'same-tag' }

export type NewsRepository = {
  listPublic(query: NewsPublicListInput, now: Date): Promise<NewsPublicList>
  findPublic(slug: string, now: Date): Promise<NewsPublicArticle | null>
  listRelated(input: NewsRelatedInput, now: Date): Promise<NewsArticleCard[]>
  listPublicReferences(now: Date): Promise<NewsReferences>
  listAdminReferences(): Promise<NewsAdminReferences>
  listAdmin(query: NewsAdminListInput): Promise<NewsAdminList>
  findAdmin(id: string): Promise<NewsAdminArticle | null>
  create(
    input: PreparedNewsArticleWrite,
    mutation: NewsMutation,
  ): Promise<NewsMutationResult>
  update(
    id: string,
    input: PreparedNewsArticleWrite,
    mutation: NewsMutation,
    canManageEditorialFlags: boolean,
  ): Promise<NewsMutationResult>
  publish(
    input: NewsPublish,
    mutation: NewsMutation,
  ): Promise<NewsMutationResult>
  unpublish(id: string, mutation: NewsMutation): Promise<NewsMutationResult>
  archive(id: string, mutation: NewsMutation): Promise<NewsMutationResult>
  restore(id: string, mutation: NewsMutation): Promise<NewsMutationResult>
  remove(id: string, mutation: NewsMutation): Promise<NewsRemoveResult>
  listCategories(): Promise<NewsCategory[]>
  createCategory(
    input: NewsCategoryWrite,
    mutation: NewsMutation,
  ): Promise<NewsDictionaryMutationResult<NewsCategory>>
  updateCategory(
    id: string,
    input: NewsCategoryWrite,
    mutation: NewsMutation,
  ): Promise<NewsDictionaryMutationResult<NewsCategory>>
  setCategoryActive(
    id: string,
    isActive: boolean,
    mutation: NewsMutation,
  ): Promise<NewsDictionaryMutationResult<NewsCategory>>
  removeCategory(
    id: string,
    mutation: NewsMutation,
  ): Promise<NewsDictionaryRemoveResult>
  listTags(): Promise<NewsTag[]>
  createTag(
    input: NewsTagWrite,
    mutation: NewsMutation,
  ): Promise<NewsDictionaryMutationResult<NewsTag>>
  updateTag(
    id: string,
    input: NewsTagWrite,
    mutation: NewsMutation,
  ): Promise<NewsDictionaryMutationResult<NewsTag>>
  mergeTag(
    sourceId: string,
    targetId: string,
    mutation: NewsMutation,
  ): Promise<NewsTagMergeResult>
  removeTag(
    id: string,
    mutation: NewsMutation,
  ): Promise<NewsDictionaryRemoveResult>
}

export type NewsRepositorySeed = {
  readonly municipalityId?: string
  readonly categories: readonly NewsCategory[]
  readonly tags: readonly NewsTag[]
  readonly storedObjects?: readonly NewsStoredObjectSeed[]
  readonly documents?: readonly NewsDocumentSeed[]
  readonly articles?: readonly NewsAdminArticle[]
}

export type NewsDocumentSeed = DocumentReference & {
  readonly isPublic: boolean
}

export type NewsStoredObjectSeed = NewsStoredObject & {
  readonly municipalityId: string
  readonly ownerFeature: string
  readonly state: 'pending' | 'ready' | 'retired' | 'deleted'
}

export type InMemoryNewsRepository = NewsRepository & {
  readonly listAuditEvents: () => readonly NewsAuditEvent[]
}

export const createNewsAuditEvent = (
  action: NewsAuditEvent['action'],
  previous: NewsAdminArticle | null,
  article: NewsAdminArticle,
  mutation: NewsMutation,
  displacedPinnedArticleId: string | null = null,
): NewsAuditEvent => {
  const inlineImageObjectIds = collectManagedImageObjectIds(article.body)
  const objectIds = [
    ...(article.cover ? [article.cover.id] : []),
    ...article.gallery.map((item) => item.object.id),
    ...inlineImageObjectIds,
  ]
  return {
    actor: {
      kind: 'authenticated',
      ...mutation.actor,
    },
    requestId: mutation.requestId,
    featureKey: 'news',
    action,
    target: {
      type: 'news-article',
      id: article.id,
    },
    details: {
      slug: article.slug,
      previousState: previous?.state ?? null,
      state: article.state,
      publishedAt: article.publishedAt,
      isPinned: article.isPinned,
      isHighlighted: article.isHighlighted,
      displacedPinnedArticleId,
      mergedIntoTagId: null,
      objectIds: [...new Set(objectIds)],
      inlineImageObjectIds,
      documentIds: article.documents.map((document) => document.id),
    },
    occurredAt: mutation.occurredAt,
  }
}

export const createNewsDictionaryAuditEvent = (
  action: Exclude<NewsAuditEvent['action'], `news.article.${string}`>,
  kind: 'category' | 'tag',
  value: NewsCategory | NewsTag,
  mutation: NewsMutation,
  mergedIntoTagId: string | null = null,
): NewsAuditEvent => ({
  actor: {
    kind: 'authenticated',
    ...mutation.actor,
  },
  requestId: mutation.requestId,
  featureKey: 'news',
  action,
  target: {
    type: kind === 'category' ? 'news-category' : 'news-tag',
    id: value.id,
  },
  details: {
    slug: value.slug,
    previousState: null,
    state: null,
    publishedAt: null,
    isPinned: false,
    isHighlighted: false,
    displacedPinnedArticleId: null,
    mergedIntoTagId,
    objectIds: [],
    inlineImageObjectIds: [],
    documentIds: [],
  },
  occurredAt: mutation.occurredAt,
})

export const cloneNewsArticle = (
  article: NewsAdminArticle,
): NewsAdminArticle => ({
  ...article,
  category: { ...article.category },
  tags: article.tags.map((tag) => ({ ...tag })),
  body: structuredClone(article.body),
  cover: article.cover ? { ...article.cover } : null,
  gallery: article.gallery.map((item) => ({
    ...item,
    object: { ...item.object },
  })),
  documents: article.documents.map((document) => ({
    ...document,
    type: { ...document.type },
  })),
})
