import { InvestmentProjectsImportError } from './invest-projects-error'

export const supportedInvestmentProjectsSourceVersions = [
  '2.1.2-beta.5',
  '2.1.2-beta.7',
] as const

export type InvestmentProjectsSourceVersion =
  (typeof supportedInvestmentProjectsSourceVersions)[number]

export type InvestmentProjectsSourceAdapter =
  | 'prisma-2.1.2-beta.5'
  | 'prisma-2.1.2-beta.7'

/**
 * Version selection is deliberately exact. The two current serving versions
 * share a reviewed schema, but neither a semver range nor a nearby tag may
 * select that schema implicitly.
 */
export const selectInvestmentProjectsSourceAdapter = (
  version: string,
): InvestmentProjectsSourceAdapter => {
  switch (version) {
    case '2.1.2-beta.5':
      return 'prisma-2.1.2-beta.5'
    case '2.1.2-beta.7':
      return 'prisma-2.1.2-beta.7'
    default:
      throw new InvestmentProjectsImportError(
        'INVEST_PROJECTS_SOURCE_VERSION_UNKNOWN',
        `Investment Projects source version has no reviewed adapter: ${version}`,
      )
  }
}
