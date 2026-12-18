import { genderEqualitySectionKeys } from '@dosvit/contracts/gender-equality'
import { getTableConfig, PgDialect } from 'drizzle-orm/pg-core'
import { describe, expect, it } from 'vitest'

import { genderEqualitySections } from './schema'

describe('Gender Equality Drizzle schema', () => {
  it('stores every section key in bounded text with an exact allowlist', () => {
    const config = getTableConfig(genderEqualitySections)
    expect(genderEqualitySections.key.getSQLType()).toBe('varchar(96)')

    const keyCheck = config.checks.find(
      ({ name }) => name === 'gender_equality_sections_key_check',
    )
    expect(keyCheck).toBeDefined()
    if (!keyCheck) return

    const compiled = new PgDialect().sqlToQuery(keyCheck.value)
    expect(compiled.params).toEqual([])
    for (const key of genderEqualitySectionKeys) {
      expect(compiled.sql).toContain(`'${key}'`)
    }
  })
})
