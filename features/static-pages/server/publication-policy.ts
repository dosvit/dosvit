import type { StaticPageAdminDetail } from '@dosvit/contracts/static-pages'

/**
 * A future publication remains an index candidate so the trusted search
 * filter can reveal it no earlier than the PostgreSQL public read. Search
 * visibility is rounded forward to the next whole second when necessary.
 */
export const isStaticPageSearchCandidate = (
  page: StaticPageAdminDetail,
): boolean =>
  page.state === 'published' && (page.group === null || page.group.isActive)

export const isStaticPagePublicAt = (
  page: StaticPageAdminDetail,
  now: Date,
): boolean => {
  if (!isStaticPageSearchCandidate(page)) {
    return false
  }
  return page.publishedAt === null || new Date(page.publishedAt) <= now
}
