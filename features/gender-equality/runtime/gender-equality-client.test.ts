import { describe, expect, it, vi } from 'vitest'

import { createGenderEqualityClientFacade } from './gender-equality-client'

describe('Gender Equality client facade', () => {
  it('copies every contract procedure from the dynamic client', async () => {
    const content = vi.fn(async () => ({ sections: [] }))
    const overview = vi.fn(async () => ({ sections: [] }))
    const updateSection = vi.fn(async () => ({ key: 'videos' }))
    const updateSettings = vi.fn(async () => ({ revision: 2 }))
    const client = createGenderEqualityClientFacade({
      genderEquality: {
        public: { content },
        admin: { overview, updateSection, updateSettings },
      } as never,
    })
    await client.public.content({})
    await client.admin.overview({})
    expect(content).toHaveBeenCalledOnce()
    expect(overview).toHaveBeenCalledOnce()
    expect(client.admin.updateSection).not.toBe(updateSection)
    expect(client.admin.updateSettings).not.toBe(updateSettings)
  })
})
