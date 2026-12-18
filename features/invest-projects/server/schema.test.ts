import { getTableConfig } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import {
  investmentProjectAddresses,
  investmentProjectCategories,
  investmentProjectDocuments,
  investmentProjectGalleryItems,
  investmentProjectLifecycle,
  investmentProjectProjectTags,
  investmentProjects,
} from './schema'

describe('Investment Projects Drizzle schema', () => {
  it('keeps lifecycle, money, rich text, and date rules in PostgreSQL', () => {
    const config = getTableConfig(investmentProjects)

    expect(investmentProjectLifecycle.enumValues).toEqual([
      'draft',
      'published',
      'archived',
    ])
    expect(config.checks.map((value) => value.name)).toEqual(
      expect.arrayContaining([
        'investment_projects_description_object_check',
        'investment_projects_key_steps_projection_check',
        'investment_projects_budget_check',
        'investment_projects_date_order_check',
      ]),
    )
    expect(
      config.columns.find((column) => column.name === 'budgetAmount'),
    ).toMatchObject({
      dataType: 'bigint',
    })
  })

  it('uses one database per municipality and has no tenant discriminator', () => {
    for (const table of [
      investmentProjectCategories,
      investmentProjects,
      investmentProjectAddresses,
      investmentProjectGalleryItems,
      investmentProjectDocuments,
    ]) {
      expect(
        getTableConfig(table).columns.map((column) => column.name),
      ).not.toContain('municipality_id')
    }
  })

  it('models ordered addresses, media, documents, and tags explicitly', () => {
    expect(
      getTableConfig(investmentProjectAddresses).indexes.map(
        (value) => value.config.name,
      ),
    ).toContain('investment_project_addresses_position_unique')
    expect(
      getTableConfig(investmentProjectGalleryItems).indexes.map(
        (value) => value.config.name,
      ),
    ).toContain('investment_project_gallery_items_position_unique')
    expect(
      getTableConfig(investmentProjectDocuments).indexes.map(
        (value) => value.config.name,
      ),
    ).toContain('investment_project_documents_position_unique')
    expect(
      getTableConfig(investmentProjectProjectTags).primaryKeys,
    ).toHaveLength(1)
  })

  it('enforces coordinate pairing and bounded coordinates', () => {
    expect(
      getTableConfig(investmentProjectAddresses).checks.map(
        (value) => value.name,
      ),
    ).toEqual(
      expect.arrayContaining([
        'investment_project_addresses_coordinate_pair_check',
        'investment_project_addresses_latitude_check',
        'investment_project_addresses_longitude_check',
      ]),
    )
  })
})
