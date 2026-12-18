import { describe, expect, it } from 'vitest'

import {
  linksAdminItemSchema,
  linksColorTokenSchema,
  linksColorTokens,
  linksCreateInputSchema,
  linksPublicItemSchema,
  linksUpdateInputSchema,
  linksUrlSchema,
} from './links'

const linkContent = {
  label: '  Портал тестових послуг  ',
  url: ' https://services.example.test/catalogue?q=one#details ',
  colorToken: 'BlueGreen' as const,
}

describe('Links contract schemas', () => {
  it('preserves the complete beta.2/beta.3 semantic color palette', () => {
    expect(linksColorTokens).toHaveLength(20)
    expect(linksColorTokenSchema.parse('GreyLight')).toBe('GreyLight')
    expect(linksColorTokenSchema.parse('OrangeDark')).toBe('OrangeDark')
    expect(linksColorTokenSchema.safeParse('#24798a').success).toBe(false)
  })

  it('accepts safe absolute HTTP and HTTPS destinations', () => {
    expect(linksUrlSchema.parse(' http://legacy.example.test/path ')).toBe(
      'http://legacy.example.test/path',
    )
    expect(
      linksUrlSchema.parse(
        'https://services.example.test/catalogue?q=one#details',
      ),
    ).toBe('https://services.example.test/catalogue?q=one#details')
  })

  it.each([
    '//example.test/path',
    'javascript:alert(1)',
    'data:text/html,test',
    'file:///tmp/test',
    'blob:https://example.test/id',
    '/relative/path',
    'not a url',
    'https://user:secret@example.test/path',
    'https:///path-without-host',
  ])('rejects unsafe or malformed destination %s', (url) => {
    expect(linksUrlSchema.safeParse(url).success).toBe(false)
  })

  it('keeps activation explicit on create and outside content updates', () => {
    expect(
      linksCreateInputSchema.parse({ ...linkContent, isActive: false }),
    ).toEqual({
      label: 'Портал тестових послуг',
      url: 'https://services.example.test/catalogue?q=one#details',
      colorToken: 'BlueGreen',
      isActive: false,
    })
    expect(linksCreateInputSchema.safeParse(linkContent).success).toBe(false)
    expect(
      linksUpdateInputSchema.safeParse({
        id: '61000000-0000-4000-8000-000000000001',
        ...linkContent,
        isActive: true,
      }).success,
    ).toBe(false)
  })

  it('keeps lifecycle and timestamps out of the public projection', () => {
    const adminItem = {
      id: '61000000-0000-4000-8000-000000000001',
      label: 'Тестове посилання',
      url: 'https://links.example.test',
      colorToken: 'Green',
      isActive: true,
      createdAt: '2026-01-01T08:00:00.000Z',
      updatedAt: '2026-01-01T08:00:00.000Z',
    } as const

    expect(linksAdminItemSchema.parse(adminItem)).toEqual(adminItem)
    expect(linksPublicItemSchema.safeParse(adminItem).success).toBe(false)
  })
})
