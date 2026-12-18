import { describe, expect, it } from 'vitest'

import {
  publicSearchInputSchema,
  publicSearchItemSchema,
  publicSearchOutputSchema,
} from './search'

const item = {
  id: '31000000-0000-4000-8000-000000000001',
  featureKey: 'static-pages',
  title: 'Центр надання адміністративних послуг',
  summary: 'Послуги громади',
  path: '/pages/administrative-services',
} as const

describe('public search contract', () => {
  it('normalizes a bounded query and supplies conservative pagination', () => {
    expect(
      publicSearchInputSchema.parse({
        query: '  адміністративні послуги  ',
      }),
    ).toEqual({
      query: 'адміністративні послуги',
      page: 1,
      pageSize: 10,
    })
  })

  it('rejects unbounded queries, pagination, and unknown input fields', () => {
    expect(publicSearchInputSchema.safeParse({ query: 'a' }).success).toBe(
      false,
    )
    expect(
      publicSearchInputSchema.safeParse({
        query: 'послуги',
        pageSize: 21,
      }).success,
    ).toBe(false)
    expect(
      publicSearchInputSchema.safeParse({
        query: 'послуги',
        municipalityId: '31000000-0000-4000-8000-000000000001',
      }).success,
    ).toBe(false)
  })

  it('accepts only safe same-origin result paths', () => {
    expect(publicSearchItemSchema.parse(item)).toEqual(item)

    for (const path of [
      'https://example.test/pages/a',
      '//example.test/pages/a',
      '/pages/a?draft=true',
      '/pages/a#private',
      '/pages/%2e%2e/private',
      '/pages/%zz',
    ]) {
      expect(
        publicSearchItemSchema.safeParse({
          ...item,
          path,
        }).success,
      ).toBe(false)
    }
  })

  it('keeps upstream failure explicit and data-free', () => {
    expect(
      publicSearchOutputSchema.parse({
        status: 'ok',
        query: 'послуги',
        items: [item],
        page: 1,
        pageSize: 10,
        total: 1,
      }),
    ).toMatchObject({ status: 'ok', total: 1 })
    expect(publicSearchOutputSchema.parse({ status: 'unavailable' })).toEqual({
      status: 'unavailable',
    })
    expect(
      publicSearchOutputSchema.safeParse({
        status: 'unavailable',
        reason: 'credential-failed',
      }).success,
    ).toBe(false)
  })
})
