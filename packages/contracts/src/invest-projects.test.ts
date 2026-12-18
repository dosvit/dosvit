import { describe, expect, it } from 'vitest'

import {
  investmentProjectAddressWriteSchema,
  investmentProjectBudgetRangeSchema,
  investmentProjectCreateSchema,
  investmentProjectDateOnlySchema,
  investmentProjectPublicListInputSchema,
  investmentProjectSlugSchema,
} from './invest-projects'

const validWrite = {
  slug: 'soniachna-elektrostantsiia',
  projectNumber: 'IP-42',
  title: 'Вигадана сонячна електростанція',
  introduction: 'Повністю синтетичний проєкт для автоматизованих тестів.',
  description: {
    type: 'doc' as const,
    content: [
      {
        type: 'paragraph' as const,
        content: [{ type: 'text' as const, text: 'Тестовий опис.' }],
      },
    ],
  },
  keySteps: null,
  categoryId: '81000000-0000-4000-8000-000000000001',
  fundingSourceId: null,
  budgetAmount: '3000000000',
  profitabilityPercent: 12,
  paybackMonths: 48,
  author: 'Вигадана проєктна команда',
  creationOn: '2026-01-10',
  implementationOn: '2026-02-01',
  completionOn: '2027-12-31',
  coverObjectId: null,
  tagIds: ['81000000-0000-4000-8000-000000000021'],
  addresses: [
    {
      position: 0,
      postcode: null,
      country: 'Україна',
      countryCode: 'UA',
      city: 'Тестове',
      territorialUnitId: null,
      region: null,
      district: null,
      street: 'вулиця Вигадана',
      building: '1',
      apartment: null,
      latitude: 49.123,
      longitude: 31.456,
    },
  ],
  galleryItems: [],
  documents: [],
}

describe('Investment Projects contract schemas', () => {
  it('keeps budget values above GraphQL Int lossless', () => {
    expect(investmentProjectCreateSchema.parse(validWrite).budgetAmount).toBe(
      '3000000000',
    )
    expect(
      investmentProjectBudgetRangeSchema.safeParse({
        min: '3000000000',
        max: '2999999999',
      }).success,
    ).toBe(false)
    expect(
      investmentProjectBudgetRangeSchema.safeParse({ min: '01' }).success,
    ).toBe(false)
    expect(
      investmentProjectBudgetRangeSchema.safeParse({
        max: '9223372036854775808',
      }).success,
    ).toBe(false)
  })

  it('accepts valid date-only values and rejects impossible dates', () => {
    expect(investmentProjectDateOnlySchema.parse('2024-02-29')).toBe(
      '2024-02-29',
    )
    expect(
      investmentProjectDateOnlySchema.safeParse('2026-02-29').success,
    ).toBe(false)
    expect(
      investmentProjectCreateSchema.safeParse({
        ...validWrite,
        implementationOn: '2025-12-31',
      }).success,
    ).toBe(false)
    expect(
      investmentProjectCreateSchema.safeParse({
        ...validWrite,
        completionOn: '2026-01-31',
      }).success,
    ).toBe(false)
  })

  it('normalizes new slugs without accepting route fragments', () => {
    expect(investmentProjectSlugSchema.parse('  Test_Project-1  ')).toBe(
      'test_project-1',
    )
    expect(investmentProjectSlugSchema.parse('_legacy--slug_')).toBe(
      '_legacy--slug_',
    )
    expect(investmentProjectSlugSchema.safeParse('../admin').success).toBe(
      false,
    )
    expect(investmentProjectSlugSchema.safeParse('проєкт').success).toBe(false)
  })

  it('requires coordinate pairs and accepts zero coordinates', () => {
    expect(
      investmentProjectAddressWriteSchema.safeParse({
        ...validWrite.addresses[0],
        latitude: 0,
        longitude: 0,
      }).success,
    ).toBe(true)
    expect(
      investmentProjectAddressWriteSchema.safeParse({
        ...validWrite.addresses[0],
        longitude: null,
      }).success,
    ).toBe(false)
  })

  it('enforces unique nested identities and positions', () => {
    expect(
      investmentProjectCreateSchema.safeParse({
        ...validWrite,
        tagIds: [validWrite.tagIds[0], validWrite.tagIds[0]],
      }).success,
    ).toBe(false)
    expect(
      investmentProjectCreateSchema.safeParse({
        ...validWrite,
        galleryItems: [
          {
            objectId: '81000000-0000-4000-8000-000000000091',
            caption: null,
            position: 0,
          },
          {
            objectId: '81000000-0000-4000-8000-000000000092',
            caption: null,
            position: 0,
          },
        ],
      }).success,
    ).toBe(false)
  })

  it('allows one stored object to serve multiple explicit attachment roles', () => {
    const objectId = '81000000-0000-4000-8000-000000000091'
    expect(
      investmentProjectCreateSchema.safeParse({
        ...validWrite,
        coverObjectId: objectId,
        galleryItems: [{ objectId, caption: null, position: 0 }],
        documents: [
          {
            objectId,
            title: 'Повторно використаний тестовий об’єкт',
            position: 0,
          },
        ],
      }).success,
    ).toBe(true)
  })

  it('defaults bounded public pagination and keeps dimensions independent', () => {
    expect(investmentProjectPublicListInputSchema.parse({})).toEqual({
      page: 1,
      perPage: 50,
      categoryIds: [],
      territorialUnitIds: [],
      fundingSourceIds: [],
      progress: [],
      tagIds: [],
    })
    expect(
      investmentProjectPublicListInputSchema.parse({
        q: 'сонячна',
        progress: ['implementing', 'completed'],
      }),
    ).toMatchObject({
      q: 'сонячна',
      progress: ['implementing', 'completed'],
    })
  })

  it('rejects raw HTML and undeclared rich-text nodes at the contract boundary', () => {
    expect(
      investmentProjectCreateSchema.safeParse({
        ...validWrite,
        description: {
          type: 'doc',
          content: [{ type: 'rawHtml', html: '<script>alert(1)</script>' }],
        },
      }).success,
    ).toBe(false)
  })
})
