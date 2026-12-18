import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const projectRoot = resolve(
  fileURLToPath(new URL('.', import.meta.url)),
  '../..',
)

describe('production deployment baseline', () => {
  it('passes the executable structural validator', () => {
    const result = spawnSync('bun', ['infra/k8s/validate-production-base.ts'], {
      cwd: projectRoot,
      encoding: 'utf8',
    })

    expect(result.stderr).toBe('')
    expect(result.stdout).toContain(
      'Production deployment baseline is structurally valid.',
    )
    expect(result.status).toBe(0)
  })

  it('keeps promotion disabled until an explicit municipality cohort is set', () => {
    const migrationJob = readFileSync(
      resolve(projectRoot, 'infra/k8s/base/fleet-migration-job.yaml'),
      'utf8',
    )
    const migrationConfig = readFileSync(
      resolve(projectRoot, 'infra/k8s/base/configmaps.yaml'),
      'utf8',
    )

    expect(migrationJob).toContain('suspend: true')
    expect(migrationJob).toContain('backoffLimit: 0')
    expect(migrationConfig).toContain(
      'DOSVIT_MIGRATION_MUNICIPALITY_IDS: REPLACE_WITH_EXPLICIT_MUNICIPALITY_UUIDS',
    )
  })
})
