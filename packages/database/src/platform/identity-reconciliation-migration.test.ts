import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

describe('identity reconciliation journal migration', () => {
  it('stores only checksum and sanitized outcome metadata', () => {
    const sql = readFileSync(
      join(
        dirname(fileURLToPath(import.meta.url)),
        '../../../../migrations/platform/0008_abnormal_daredevil.sql',
      ),
      'utf8',
    )
    expect(sql).toContain('CREATE TABLE "identity_reconciliation_journal"')
    expect(sql).toContain('"checksum" varchar(64) PRIMARY KEY NOT NULL')
    expect(sql).toContain("in ('changed', 'unchanged')")
    expect(sql).not.toMatch(/secret|token|subject|email/i)
  })
})
