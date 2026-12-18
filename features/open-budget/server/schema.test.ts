import { getTableConfig } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import {
  openBudgetAttachments,
  openBudgetClassifiers,
  openBudgetClassifierType,
  openBudgetEntries,
  openBudgetMode,
  openBudgetOfficialProjections,
  openBudgetPeriods,
  openBudgetSettings,
  openBudgetValues,
} from './schema'

const checkNames = (
  table: Parameters<typeof getTableConfig>[0],
): readonly string[] => getTableConfig(table).checks.map((check) => check.name)

describe('Open Budget Drizzle schema', () => {
  it('freezes the two retained product modes and fiscal directions', () => {
    expect(openBudgetMode.enumValues).toEqual(['local', 'official'])
    expect(openBudgetClassifierType.enumValues).toEqual([
      'income',
      'expenditure',
    ])
  })

  it('keeps exact plan and fact values behind period and entry foreign keys', () => {
    const config = getTableConfig(openBudgetValues)
    expect(config.primaryKeys).toHaveLength(1)
    expect(config.foreignKeys).toHaveLength(2)
    expect(checkNames(openBudgetValues)).toContain(
      'open_budget_values_money_check',
    )
    expect(config.columns.find(({ name }) => name === 'plan')?.dataType).toBe(
      'string',
    )
  })

  it('links at most ten ordered settings attachments to stored objects', () => {
    const config = getTableConfig(openBudgetAttachments)
    expect(config.foreignKeys).toHaveLength(1)
    expect(config.indexes.some(({ config }) => config.unique)).toBe(true)
    expect(checkNames(openBudgetAttachments)).toEqual(
      expect.arrayContaining([
        'open_budget_attachments_sort_check',
        'open_budget_attachments_timestamps_check',
      ]),
    )
  })

  it('constrains singleton settings, periods, strings, links, and provenance', () => {
    expect(checkNames(openBudgetSettings)).toEqual(
      expect.arrayContaining([
        'open_budget_settings_singleton_check',
        'open_budget_settings_mode_check',
        'open_budget_settings_revision_check',
      ]),
    )
    expect(checkNames(openBudgetPeriods)).toEqual(
      expect.arrayContaining([
        'open_budget_periods_year_check',
        'open_budget_periods_quarter_check',
        'open_budget_periods_revision_check',
      ]),
    )
    expect(checkNames(openBudgetOfficialProjections)).toEqual(
      expect.arrayContaining([
        'open_budget_official_projections_money_check',
        'open_budget_official_projections_url_check',
        'open_budget_official_projections_sha_check',
      ]),
    )
  })

  it('uses database-per-municipality isolation with no tenant discriminator', () => {
    for (const table of [
      openBudgetSettings,
      openBudgetAttachments,
      openBudgetClassifiers,
      openBudgetEntries,
      openBudgetPeriods,
      openBudgetValues,
      openBudgetOfficialProjections,
    ]) {
      expect(
        getTableConfig(table).columns.map((column) => column.name),
      ).not.toContain('municipality_id')
    }
  })
})
