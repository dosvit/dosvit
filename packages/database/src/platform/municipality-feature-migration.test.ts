import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { platformMigrationsFolder } from '../migration-paths'

describe('municipality feature administration platform migration', () => {
  it('keeps revisioning, audit storage, and append-only guards together', async () => {
    const sql = await readFile(
      join(platformMigrationsFolder, '0003_strange_paper_doll.sql'),
      'utf8',
    )

    expect(sql).toContain(
      'ALTER TABLE "municipality_features" ADD COLUMN "revision"',
    )
    expect(sql).toContain('CREATE TABLE "platform_audit_events"')
    expect(sql).toContain('platform_audit_events_no_update_or_delete')
    expect(sql).toContain('platform_audit_events_no_truncate')
  })
})
