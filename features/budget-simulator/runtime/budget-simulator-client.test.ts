import { describe, expect, it, vi } from 'vitest'

import { createBudgetSimulatorClientFacade } from './budget-simulator-client'

describe('Budget Simulator client facade', () => {
  it('copies the contract procedures without exposing server modules', () => {
    const page = vi.fn()
    const overview = vi.fn()
    const updateSettings = vi.fn()
    const facade = createBudgetSimulatorClientFacade({
      budgetSimulator: {
        public: { page },
        admin: { overview, updateSettings },
      },
    })

    expect(facade.public.page).not.toBe(page)
    expect(facade.admin.overview).not.toBe(overview)
    expect(facade.admin.updateSettings).not.toBe(updateSettings)
  })
})
