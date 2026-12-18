import { describe, expect, it } from 'vitest'

import { resolveIdentityMigrationCliMode } from './run-identity-migration'

describe('identity migration CLI guard', () => {
  it('defaults to write-free dry-run mode', () => {
    expect(resolveIdentityMigrationCliMode({})).toBe('dry-run')
  })

  it('requires the exact apply mode and confirmation', () => {
    expect(() =>
      resolveIdentityMigrationCliMode({
        DOSVIT_IDENTITY_MIGRATION_MODE: 'apply',
      }),
    ).toThrow(/exact one-municipality/)
    expect(
      resolveIdentityMigrationCliMode({
        DOSVIT_IDENTITY_MIGRATION_MODE: 'apply',
        DOSVIT_IDENTITY_APPLY_CONFIRM: 'IMPORT_ONE_MUNICIPALITY_IDENTITY',
      }),
    ).toBe('apply')
    expect(() =>
      resolveIdentityMigrationCliMode({
        DOSVIT_IDENTITY_MIGRATION_MODE: 'preview',
      }),
    ).toThrow(/dry-run or apply/)
  })
})
