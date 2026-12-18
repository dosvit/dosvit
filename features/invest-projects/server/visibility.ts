import type {
  InvestmentProjectCategory,
  InvestmentProjectFundingSource,
  InvestmentProjectLifecycle,
} from '@dosvit/contracts/invest-projects'

export type InvestmentProjectVisibilityInput = {
  readonly lifecycle: InvestmentProjectLifecycle
  readonly category: Pick<InvestmentProjectCategory, 'isActive'>
  readonly fundingSource: Pick<
    InvestmentProjectFundingSource,
    'isActive'
  > | null
}

/**
 * List, detail, facets, maps, and search must all start from this exact base
 * predicate. A null funding source is public; an inactive referenced
 * dictionary hides the project without rewriting its lifecycle.
 */
export const isInvestmentProjectPublic = (
  project: InvestmentProjectVisibilityInput,
): boolean =>
  project.lifecycle === 'published' &&
  project.category.isActive &&
  (project.fundingSource === null || project.fundingSource.isActive)
