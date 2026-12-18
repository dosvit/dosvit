import {
  type InvestmentProjectDateOnly,
  type InvestmentProjectProgress,
  investmentProjectDateOnlySchema,
} from '@dosvit/contracts/invest-projects'

export type InvestmentProjectProgressDates = {
  readonly implementationOn: InvestmentProjectDateOnly | null
  readonly completionOn: InvestmentProjectDateOnly | null
}

/**
 * Product dates are evaluated in the municipality's Ukrainian business day,
 * not against UTC instants. Date-only strings can therefore be compared
 * lexicographically after contract parsing.
 */
export const calculateInvestmentProjectProgress = (
  dates: InvestmentProjectProgressDates,
  today: InvestmentProjectDateOnly,
): InvestmentProjectProgress => {
  if (dates.completionOn !== null && dates.completionOn <= today) {
    return 'completed'
  }
  if (
    dates.implementationOn !== null &&
    dates.implementationOn <= today &&
    (dates.completionOn === null || dates.completionOn > today)
  ) {
    return 'implementing'
  }
  return 'not_started'
}

const kyivDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Kyiv',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export const toUkrainianBusinessDate = (
  instant: Date,
): InvestmentProjectDateOnly => {
  const parts = Object.fromEntries(
    kyivDateFormatter
      .formatToParts(instant)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value]),
  )
  return investmentProjectDateOnlySchema.parse(
    `${parts.year}-${parts.month}-${parts.day}`,
  )
}
