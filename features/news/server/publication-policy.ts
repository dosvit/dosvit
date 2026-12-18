import type { NewsAdminArticle, NewsArticleCard } from '@dosvit/contracts/news'

type NewsPublicationCandidate = Pick<
  NewsAdminArticle,
  'publishedAt' | 'state'
> & {
  readonly category: Pick<NewsAdminArticle['category'], 'isActive'>
}

export const isNewsSearchCandidate = (
  article: NewsPublicationCandidate,
): boolean =>
  article.state === 'published' &&
  article.publishedAt !== null &&
  article.category.isActive

export const isNewsPublicAt = (
  article: NewsPublicationCandidate,
  now: Date,
): boolean =>
  isNewsSearchCandidate(article) &&
  new Date(article.publishedAt as string).getTime() <= now.getTime()

export const isNewsCardPublicAt = (
  article: Pick<NewsArticleCard, 'category' | 'publishedAt'>,
  now: Date,
): boolean =>
  article.category.isActive &&
  new Date(article.publishedAt).getTime() <= now.getTime()
