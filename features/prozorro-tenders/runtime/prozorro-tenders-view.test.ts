import { describe, expect, it } from 'vitest'

import {
  createProzorroTenderListInput,
  formatProzorroMoney,
  prozorroProcurementTypeLabel,
  prozorroStatusLabel,
} from './prozorro-tenders-view'

describe('Prozorro Tenders browser view policy', () => {
  it('keeps the known legacy labels and preserves unknown upstream codes', () => {
    expect(prozorroStatusLabel('active.tendering')).toBe('Подання пропозицій')
    expect(prozorroStatusLabel('future.status')).toBe('future.status')
    expect(prozorroProcurementTypeLabel('reporting')).toBe(
      'Звіт про укладений договір',
    )
  })

  it('builds stable list filters without empty optional text', () => {
    expect(
      createProzorroTenderListInput({
        query: '  освітлення ',
        statusGroup: 'active',
      }),
    ).toMatchObject({
      search: 'освітлення',
      statusGroups: ['active'],
      ownerIds: [],
      page: 1,
      pageSize: 50,
    })
    expect(createProzorroTenderListInput({ query: ' ' })).not.toHaveProperty(
      'search',
    )
  })

  it('formats decimal strings without converting them to Number', () => {
    expect(formatProzorroMoney('999999999999999999.01', 'UAH')).toBe(
      '999 999 999 999 999 999,01 UAH',
    )
  })
})
