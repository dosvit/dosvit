import { describe, expect, it, vi } from 'vitest'

import { createParticipationBudgetClientFacade } from './participation-budget-client'

describe('Participation Budget client facade', () => {
  it('copies each contract procedure from the dynamic client', () => {
    const page = vi.fn()
    const overview = vi.fn()
    const updateSettings = vi.fn()
    const client = createParticipationBudgetClientFacade({
      participationBudget: {
        public: { page },
        admin: { overview, updateSettings },
      },
    })

    expect(client.public.page).not.toBe(page)
    expect(client.admin.overview).not.toBe(overview)
    expect(client.admin.updateSettings).not.toBe(updateSettings)
  })
})
