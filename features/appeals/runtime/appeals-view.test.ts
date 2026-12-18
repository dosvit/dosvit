import { describe, expect, it } from 'vitest'

import {
  appealBehaviorLabels,
  appealIsoDateTime,
  appealLocalDateTime,
  createAdminAppealListInput,
  createEmptyAppealDocument,
  createPublicAppealListInput,
  formatAppealBytes,
  formatAppealDate,
} from './appeals-view'

describe('Appeals view helpers', () => {
  it('uses Ukrainian labels and Europe/Kyiv dates', () => {
    expect(appealBehaviorLabels['in-review']).toBe('На розгляді')
    expect(formatAppealDate('2026-01-03T23:30:00.000Z')).toContain('04')
    expect(appealLocalDateTime('2026-04-12T15:30:00.000Z')).toBe(
      '2026-04-12T18:30',
    )
    expect(appealIsoDateTime('2026-04-12T18:30')).toMatch(/^2026-04-12T/u)
  })

  it('creates fresh editor documents and normalized list inputs', () => {
    const first = createEmptyAppealDocument()
    const second = createEmptyAppealDocument()
    expect(first).toEqual(second)
    expect(first).not.toBe(second)
    expect(createPublicAppealListInput({ query: '  вода  ' })).toMatchObject({
      query: 'вода',
      page: 1,
      pageSize: 24,
    })
    expect(createAdminAppealListInput({ privacy: 'private' })).toMatchObject({
      privacy: 'private',
      pageSize: 50,
    })
  })

  it('formats stored object sizes without false precision', () => {
    expect(formatAppealBytes(850)).toBe('850 Б')
    expect(formatAppealBytes(2_048)).toBe('2 КБ')
    expect(formatAppealBytes(1_572_864)).toBe('1.5 МБ')
  })
})
