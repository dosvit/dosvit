import type { NewsArticleCard, NewsPublicList } from '@dosvit/contracts/news'

export const selectLandingNewsArticles = (
  result: Pick<NewsPublicList, 'items' | 'pinned'> | null | undefined,
  limit = 4,
): readonly NewsArticleCard[] => {
  if (!result || limit < 1) return []
  const selected: NewsArticleCard[] = []
  const seen = new Set<string>()
  for (const article of [
    ...(result.pinned ? [result.pinned] : []),
    ...result.items,
  ]) {
    if (seen.has(article.id)) continue
    seen.add(article.id)
    selected.push(article)
    if (selected.length === limit) break
  }
  return selected
}
