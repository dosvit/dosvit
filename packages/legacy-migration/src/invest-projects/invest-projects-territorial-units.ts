import { InvestmentProjectsImportError } from './invest-projects-error'

export type InvestmentProjectsTerritorialUnitValidator = {
  readonly findMissing: (input: {
    readonly municipalityId: string
    readonly territorialUnitIds: readonly string[]
  }) => Promise<readonly string[]>
}

export const validateInvestmentProjectsTerritorialUnits = async (options: {
  readonly municipalityId: string
  readonly territorialUnitIds: readonly string[]
  readonly validator?: InvestmentProjectsTerritorialUnitValidator | undefined
}): Promise<void> => {
  const expected = [...new Set(options.territorialUnitIds)].sort()
  if (expected.length === 0) {
    return
  }
  if (!options.validator) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_TERRITORIAL_VALIDATOR_REQUIRED',
      'Investment Projects apply requires a platform territorial-unit validator',
    )
  }
  let missing: readonly string[]
  try {
    missing = await options.validator.findMissing({
      municipalityId: options.municipalityId,
      territorialUnitIds: expected,
    })
  } catch (error) {
    if (error instanceof InvestmentProjectsImportError) {
      throw error
    }
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_TERRITORIAL_VALIDATION_FAILED',
      'Investment Projects platform territorial-unit validation failed',
    )
  }
  if (
    !Array.isArray(missing) ||
    missing.some((id) => typeof id !== 'string' || !expected.includes(id)) ||
    new Set(missing).size !== missing.length
  ) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_TERRITORIAL_VALIDATOR_INVALID',
      'Investment Projects territorial-unit validator returned invalid evidence',
    )
  }
  if (missing.length > 0) {
    throw new InvestmentProjectsImportError(
      'INVEST_PROJECTS_TARGET_TERRITORIAL_UNIT_MISSING',
      `Investment Projects target is missing ${missing.length} reviewed territorial unit(s)`,
    )
  }
}
