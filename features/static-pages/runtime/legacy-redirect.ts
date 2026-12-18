import { staticPagesFeatureDefinition } from '../definition'

const legacyBasePath = '/static-pages'
const slugPattern = '[a-z0-9]+(?:[-_][a-z0-9]+)*'
const legacyGroupPattern = new RegExp(
  `^${legacyBasePath}/group/(${slugPattern})/?$`,
  'u',
)
const legacyPagePattern = new RegExp(
  `^${legacyBasePath}/(${slugPattern})/?$`,
  'u',
)

/**
 * Static Pages had only two serving bases in the client inventory. New links
 * always use `/useful-info`; the former `/static-pages` base remains a
 * permanent inbound alias for migrated bookmarks and search results.
 */
export const resolveStaticPagesLegacyRedirect = (
  path: string,
): string | null => {
  if (path === legacyBasePath || path === `${legacyBasePath}/`) {
    return staticPagesFeatureDefinition.publicPath
  }

  const groupMatch = legacyGroupPattern.exec(path)
  if (groupMatch?.[1]) {
    return `${staticPagesFeatureDefinition.publicPath}/group/${groupMatch[1]}`
  }

  const pageMatch = legacyPagePattern.exec(path)
  if (pageMatch?.[1]) {
    return `${staticPagesFeatureDefinition.publicPath}/${pageMatch[1]}`
  }

  return null
}
