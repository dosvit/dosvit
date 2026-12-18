import { describe, expect, it } from 'vitest'

import { loadAdminSupportUrl } from './support-config'

describe('admin support configuration', () => {
  it('allows an absent helpdesk while keeping the copy-report workflow', () => {
    expect(loadAdminSupportUrl({})).toBe('')
    expect(loadAdminSupportUrl({ NUXT_PUBLIC_DOSVIT_SUPPORT_URL: '  ' })).toBe(
      '',
    )
  })

  it('normalizes one external HTTPS helpdesk URL', () => {
    expect(
      loadAdminSupportUrl({
        NUXT_PUBLIC_DOSVIT_SUPPORT_URL: 'https://support.example.test/new',
      }),
    ).toBe('https://support.example.test/new')
  })

  it.each([
    'http://support.example.test',
    'mailto:support@example.test',
    'https://user:secret@support.example.test',
    'https://support.example.test/new#token',
    'not a URL',
  ])('rejects unsafe support destination %s', (value) => {
    expect(() =>
      loadAdminSupportUrl({ NUXT_PUBLIC_DOSVIT_SUPPORT_URL: value }),
    ).toThrow()
  })
})
