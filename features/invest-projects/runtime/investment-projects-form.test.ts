import {
  emptyInvestmentProjectDocument,
  type InvestmentProjectAdminDetail,
} from '@dosvit/contracts/invest-projects'
import { describe, expect, it } from 'vitest'

import {
  applyInvestmentProjectAddressSuggestion,
  createEmptyInvestmentProject,
  formatInvestmentProjectAddress,
  investmentProjectDetailToDraft,
  isMappableInvestmentProjectCoordinate,
  moveInvestmentProjectGalleryItem,
} from './investment-projects-form'

describe('Investment Projects form mapping', () => {
  it('creates a stable editable blank', () => {
    expect(createEmptyInvestmentProject('2026-01-20')).toMatchObject({
      creationOn: '2026-01-20',
      budgetAmount: '0',
      tagIds: [],
      addresses: [],
    })
  })

  it('preserves nested identities and lossless budget from detail', () => {
    const project = {
      slug: 'tsentr-misto',
      projectNumber: 'IP-001',
      title: 'Тестовий центр',
      introduction: 'Короткий опис',
      description: emptyInvestmentProjectDocument,
      keySteps: emptyInvestmentProjectDocument,
      category: { id: '81000000-0000-4000-8000-000000000001' },
      fundingSource: { id: '81000000-0000-4000-8000-000000000002' },
      budgetAmount: '9223372036854775807',
      profitabilityPercent: 12,
      paybackMonths: 48,
      author: 'Відділ розвитку',
      creationOn: '2026-01-01',
      implementationOn: '2026-03-01',
      completionOn: '2028-01-01',
      cover: { id: '81000000-0000-4000-8000-000000000003' },
      tags: [{ id: '81000000-0000-4000-8000-000000000004' }],
      addresses: [
        {
          id: '81000000-0000-4000-8000-000000000005',
          position: 0,
          city: 'Тестове',
        },
      ],
      galleryItems: [
        {
          id: '81000000-0000-4000-8000-000000000006',
          object: { id: '81000000-0000-4000-8000-000000000007' },
          caption: 'Галерея',
          position: 0,
        },
      ],
      documents: [
        {
          id: '81000000-0000-4000-8000-000000000008',
          object: { id: '81000000-0000-4000-8000-000000000009' },
          title: 'Паспорт проєкту',
          position: 0,
        },
      ],
    } as unknown as InvestmentProjectAdminDetail
    const draft = investmentProjectDetailToDraft(project)

    expect(draft.budgetAmount).toBe(project.budgetAmount)
    expect(draft.addresses.map((item) => item.id)).toEqual(
      project.addresses.map((item) => item.id),
    )
    expect(draft.galleryItems.map((item) => item.objectId)).toEqual(
      project.galleryItems.map((item) => item.object.id),
    )
  })

  it('applies a Photon suggestion without replacing the address identity', () => {
    const address = {
      id: '81000000-0000-4000-8000-000000000005',
      position: 20,
      postcode: null,
      country: 'Україна',
      countryCode: 'UA',
      city: null,
      territorialUnitId: '81000000-0000-4000-8000-000000000010',
      region: null,
      district: null,
      street: null,
      building: null,
      apartment: 'Попередній офіс',
      latitude: null,
      longitude: null,
    }

    applyInvestmentProjectAddressSuggestion(address, {
      reference: 'osm:way:123',
      displayLabel: 'вул. Мрій, 7, Вигадане',
      postcode: '12345',
      country: 'Україна',
      countryCode: 'UA',
      locality: 'Вигадане',
      region: 'Тестова область',
      district: 'Тестовий район',
      street: 'вул. Мрій',
      building: '7',
      latitude: 49.123,
      longitude: 31.456,
    })

    expect(address).toMatchObject({
      id: '81000000-0000-4000-8000-000000000005',
      position: 20,
      postcode: '12345',
      city: 'Вигадане',
      territorialUnitId: null,
      street: 'вул. Мрій',
      building: '7',
      apartment: null,
      latitude: 49.123,
      longitude: 31.456,
    })
    expect(formatInvestmentProjectAddress(address)).toBe(
      '12345 Вигадане, вул. Мрій 7, Тестовий район, Тестова область',
    )
  })

  it('keeps null-island placeholders off project maps', () => {
    expect(isMappableInvestmentProjectCoordinate(49.123, 31.456)).toBe(true)
    expect(isMappableInvestmentProjectCoordinate(0, 31.456)).toBe(true)
    expect(isMappableInvestmentProjectCoordinate(0, 0)).toBe(false)
    expect(isMappableInvestmentProjectCoordinate(null, 31.456)).toBe(false)
    expect(isMappableInvestmentProjectCoordinate(91, 31.456)).toBe(false)
  })

  it('moves gallery media and rewrites deterministic positions', () => {
    const items = [
      {
        objectId: '81000000-0000-4000-8000-000000000001',
        caption: 'A',
        position: 0,
      },
      {
        objectId: '81000000-0000-4000-8000-000000000002',
        caption: 'B',
        position: 20,
      },
      {
        objectId: '81000000-0000-4000-8000-000000000003',
        caption: 'C',
        position: 40,
      },
    ]

    expect(moveInvestmentProjectGalleryItem(items, 1, -1)).toEqual([
      { ...items[1], position: 0 },
      { ...items[0], position: 10 },
      { ...items[2], position: 20 },
    ])
    expect(moveInvestmentProjectGalleryItem(items, 0, -1)).toEqual(items)
  })
})
