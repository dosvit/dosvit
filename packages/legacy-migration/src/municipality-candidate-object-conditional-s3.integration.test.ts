import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

describe('Versity conditional candidate reset boundary', () => {
  it('proves stale If-Match refusal in the real Bun + local Versity stack', () => {
    const script = fileURLToPath(
      new URL('./verify-local-versity-conditional-delete.ts', import.meta.url),
    )
    const result = spawnSync('bun', [script], {
      encoding: 'utf8',
      timeout: 30_000,
      maxBuffer: 1_024 * 1_024,
    })
    expect(result.status, result.stderr).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({
      kind: 'dosvit-local-versity-conditional-delete-proof/v1',
      capabilityProbe: 'matched',
      staleEtagStatus: 412,
      changedObjectRetained: true,
      exactObjectDeleted: true,
    })
  })
})
