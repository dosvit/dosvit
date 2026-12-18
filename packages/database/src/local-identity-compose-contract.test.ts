import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterEach, describe, expect, it } from 'vitest'

const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url))
const readRepositoryFile = (path: string): string =>
  readFileSync(join(repositoryRoot, path), 'utf8')
const temporaryDirectories: string[] = []

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

const serviceBlock = (compose: string, name: string): string => {
  const start = compose.indexOf(`  ${name}:\n`)
  if (start < 0) throw new Error(`Missing Compose service ${name}.`)
  const contentStart = start + `  ${name}:\n`.length
  const next = compose.slice(contentStart).search(/^ {2}[a-z0-9-]+:/mu)
  return next < 0
    ? compose.slice(contentStart)
    : compose.slice(contentStart, contentStart + next)
}

describe('local identity Compose command contract', () => {
  it('exposes the exact root command and an ordered convergence graph', () => {
    const packageJson = JSON.parse(readRepositoryFile('package.json')) as {
      readonly scripts: Readonly<Record<string, string>>
    }
    expect(packageJson.scripts['identity:provision']).toBe(
      'sh infra/provision-local-identity.sh',
    )

    const compose = readRepositoryFile('infra/compose.identity.local.yaml')
    const dependencies = [
      ['identity-platform-bootstrap', 'postgres', 'service_healthy'],
      [
        'identity-logto-database-bootstrap',
        'identity-platform-bootstrap',
        'service_completed_successfully',
      ],
      [
        'identity-logto-migration',
        'identity-logto-database-bootstrap',
        'service_completed_successfully',
      ],
      [
        'identity-logto-database-lockdown',
        'identity-logto-migration',
        'service_completed_successfully',
      ],
      [
        'logto',
        'identity-logto-database-lockdown',
        'service_completed_successfully',
      ],
      ['identity-apply-local', 'logto', 'service_healthy'],
      [
        'identity-verify-local',
        'identity-apply-local',
        'service_completed_successfully',
      ],
      [
        'identity-unchanged-local',
        'identity-verify-local',
        'service_completed_successfully',
      ],
    ] as const

    for (const [dependent, prerequisite, condition] of dependencies) {
      const block = serviceBlock(compose, dependent)
      expect(block).toContain(`${prerequisite}:`)
      expect(block).toContain(`condition: ${condition}`)
    }
    expect(serviceBlock(compose, 'identity-logto-migration')).toContain(
      'image: svhd/logto:1.39.0',
    )
    expect(
      serviceBlock(compose, 'identity-logto-database-bootstrap'),
    ).toContain('./logto-database-lifecycle.sh:')
    expect(serviceBlock(compose, 'identity-unchanged-local')).toContain(
      'bun packages/database/src/provision-local-logto-identity.ts',
    )
    expect(serviceBlock(compose, 'identity-unchanged-local')).toContain(
      '"outcome":"unchanged"',
    )
  })

  it('fails the preflight with redacted canonical credential requirements', () => {
    const directory = mkdtempSync(join(tmpdir(), 'dosvit-identity-preflight-'))
    temporaryDirectories.push(directory)
    const envPath = join(directory, '.env')
    writeFileSync(envPath, '# deliberately empty\n')

    const result = spawnSync('sh', ['infra/provision-local-identity.sh'], {
      cwd: repositoryRoot,
      env: {
        ...process.env,
        DOSVIT_IDENTITY_ENV_FILE: envPath,
        DOSVIT_IDENTITY_PROVISION_PREFLIGHT_ONLY: '1',
        DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID: '',
        DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET: '',
      },
      encoding: 'utf8',
    })
    const stderr = result.stderr

    expect(result.status).toBe(2)
    expect(stderr).toContain('DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID')
    expect(stderr).toContain('DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET')
    expect(stderr).not.toContain('client-secret-value')
  })

  it('accepts the canonical pair from the ignored env file without echoing it', () => {
    const directory = mkdtempSync(join(tmpdir(), 'dosvit-identity-preflight-'))
    temporaryDirectories.push(directory)
    const envPath = join(directory, '.env')
    writeFileSync(
      envPath,
      'DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID=local-client\nDOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET=client-secret-value\n',
    )

    const result = spawnSync('sh', ['infra/provision-local-identity.sh'], {
      cwd: repositoryRoot,
      env: {
        ...process.env,
        DOSVIT_IDENTITY_ENV_FILE: envPath,
        DOSVIT_IDENTITY_PROVISION_PREFLIGHT_ONLY: '1',
        DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID: '',
        DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET: '',
      },
      encoding: 'utf8',
    })
    const output = `${result.stdout}${result.stderr}`

    expect(result.status).toBe(0)
    expect(output).not.toContain('local-client')
    expect(output).not.toContain('client-secret-value')
  })

  it('keeps the root README authoritative and accurate', () => {
    const readme = readRepositoryFile('README.md')
    const envExample = readRepositoryFile('.env.example')

    expect(readme).toContain('bun run identity:provision')
    expect(readme).toContain('DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID')
    expect(readme).toContain('DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET')
    expect(readme).toContain('outcome: "unchanged"')
    expect(readme).toContain('bun run identity:provision:logs')
    expect(envExample).toContain('DOSVIT_LOGTO_MANAGEMENT_CLIENT_ID=')
    expect(envExample).toContain('DOSVIT_LOGTO_MANAGEMENT_CLIENT_SECRET=')
  })
})
