import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { platformMigrationsFolder } from '../migration-paths'

describe('Logto membership operation migration', () => {
  it('keeps the dispatch and outcome invariants in PostgreSQL', () => {
    const sql = readFileSync(
      join(platformMigrationsFolder, '0006_serious_wallow.sql'),
      'utf8',
    )

    expect(sql).toContain('CREATE TABLE "logto_membership_operations"')
    expect(sql).toContain('logto_membership_operations_input_shape_check')
    expect(sql).toContain('logto_membership_operations_outcome_shape_check')
    expect(sql).toContain('input_digest')
    expect(sql).not.toContain('invitee_email')
  })
})
