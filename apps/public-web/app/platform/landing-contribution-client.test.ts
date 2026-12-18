import { describe, expect, it, vi } from 'vitest'

import { createLandingContributionClientFacade } from './landing-contribution-client'

describe('Landing host contribution client', () => {
  it('binds the Survey and Participation Budget widgets to existing public procedures', async () => {
    const surveyOverview = vi.fn().mockResolvedValue({ latest: [] })
    const participationBudgetPage = vi.fn().mockResolvedValue({
      presentation: { status: 'unconfigured' },
    })
    const client = createLandingContributionClientFacade({
      survey: { public: { overview: surveyOverview } },
      participationBudget: { public: { page: participationBudgetPage } },
    })

    await client.surveyOverview({})
    await client.participationBudgetPage({})

    expect(surveyOverview).toHaveBeenCalledOnce()
    expect(surveyOverview).toHaveBeenCalledWith({})
    expect(participationBudgetPage).toHaveBeenCalledOnce()
    expect(participationBudgetPage).toHaveBeenCalledWith({})
  })
})
