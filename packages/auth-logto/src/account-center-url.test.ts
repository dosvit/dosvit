import { describe, expect, it } from 'vitest'

import { createLogtoAccountCenterUrl } from './account-center-url'

describe('Logto Account Center URL', () => {
  it('builds a Ukrainian security deep link with an exact return URL', () => {
    const url = new URL(
      createLogtoAccountCenterUrl(
        'https://identity.example.test/',
        'security',
        'https://hromada.example.test/profile?tab=identity',
      ),
    )

    expect(url.origin).toBe('https://identity.example.test')
    expect(url.pathname).toBe('/account/security')
    expect(url.searchParams.get('redirect')).toBe(
      'https://hromada.example.test/profile?tab=identity',
    )
    expect(url.searchParams.get('show_success')).toBe('true')
    expect(url.searchParams.get('ui_locales')).toBe('uk')
  })

  it('rejects non-HTTP endpoints and return URLs', () => {
    expect(() =>
      createLogtoAccountCenterUrl(
        'file:///identity',
        'security',
        'https://hromada.example.test/profile',
      ),
    ).toThrow('Logto endpoint')
    expect(() =>
      createLogtoAccountCenterUrl(
        'https://identity.example.test',
        'security',
        'javascript:alert(1)',
      ),
    ).toThrow('return URL')
  })
})
