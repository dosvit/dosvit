import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const adminPageSource = readFileSync(
  new URL('./runtime/app/pages/AdminBudgetSimulatorPage.vue', import.meta.url),
  'utf8',
)

const providerPathPattern = adminPageSource.match(/pattern="([^"]+)"/u)?.[1]

describe('Budget Simulator provider path input', () => {
  it('uses a browser-compatible Unicode Sets pattern', () => {
    if (!providerPathPattern) {
      throw new Error('Budget Simulator provider path pattern is missing.')
    }
    const browserPattern = new RegExp(`^(?:${providerPathPattern})$`, 'v')

    expect(browserPattern.test('nazva-hromady')).toBe(true)
    expect(browserPattern.test('nazva_hromady')).toBe(true)
    expect(browserPattern.test('h')).toBe(true)
    expect(browserPattern.test('Nazva-hromady')).toBe(false)
    expect(browserPattern.test('nazva/hromady')).toBe(false)
    expect(browserPattern.test(`a${'b'.repeat(49)}z`)).toBe(false)
  })
})
