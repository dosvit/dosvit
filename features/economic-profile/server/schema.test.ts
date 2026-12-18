import { getTableConfig, PgDialect } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import { economicProfileAssets, economicProfileSections } from './schema'

describe('Economic Profile Drizzle schema', () => {
  it('stores one versioned payload for each fixed section key', () => {
    const config = getTableConfig(economicProfileSections)

    expect(config.primaryKeys).toHaveLength(0)
    expect(economicProfileSections.key.primary).toBe(true)
    expect(config.checks.map((value) => value.name)).toEqual(
      expect.arrayContaining([
        'economic_profile_sections_payload_version_check',
        'economic_profile_sections_payload_object_check',
        'economic_profile_sections_payload_kind_check',
        'economic_profile_sections_revision_check',
      ]),
    )
    const kindCheck = config.checks.find(
      (value) => value.name === 'economic_profile_sections_payload_kind_check',
    )
    if (!kindCheck) {
      throw new Error('Payload kind constraint is missing.')
    }
    const kindSql = new PgDialect().sqlToQuery(kindCheck.value).sql
    expect(kindSql).toContain(`? 'kind'`)
    expect(kindSql).toContain('jsonb_typeof')
  })

  it('binds ordered assets to a section and a shared stored object', () => {
    const config = getTableConfig(economicProfileAssets)

    expect(config.foreignKeys).toHaveLength(2)
    expect(config.indexes.map((value) => value.config.name)).toEqual(
      expect.arrayContaining([
        'economic_profile_assets_slot_unique',
        'economic_profile_assets_section_item_index',
        'economic_profile_assets_object_index',
      ]),
    )
    expect(config.checks.map((value) => value.name)).toEqual(
      expect.arrayContaining([
        'economic_profile_assets_item_key_check',
        'economic_profile_assets_role_check',
        'economic_profile_assets_position_check',
      ]),
    )
  })
})
