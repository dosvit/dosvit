import { afterEach, describe, expect, it } from 'vitest'
import { z } from 'zod'

import { configureUkrainianValidation } from '../validation/configure-ukrainian-validation'

afterEach(() => {
  z.config(z.locales.en())
})

describe('Ukrainian form validation', () => {
  it('uses Ukrainian messages for contract-first browser forms', () => {
    configureUkrainianValidation()

    const result = z.string().min(5).safeParse('x')

    expect(result.error?.issues[0]?.message).toMatch(/[А-Яа-яІіЇїЄє]/u)
    expect(result.error?.issues[0]?.message).not.toContain('Too small')
  })
})
