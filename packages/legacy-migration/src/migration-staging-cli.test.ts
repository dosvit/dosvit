import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  loadMigrationStagingTenantDatabaseUrl,
  MigrationStagingCliError,
  migrationStagingCliFailure,
  parseMigrationStagingArguments,
  readMigrationStagingManifest,
} from './migration-staging-cli'
import {
  assertMigrationStagingResetGuards,
  MigrationStagingOperatorError,
  migrationStagingResetConfirmation,
} from './migration-staging-operator'

const manifestPath = resolve(
  import.meta.dirname,
  '../fixtures/links/fictional-beta3.migration.json',
)
const checksum = 'a'.repeat(64)
const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  )
})

describe('migration staging operator CLI boundary', () => {
  it('defaults to read-only inspection and requires every reset guard', () => {
    expect(
      parseMigrationStagingArguments(['--manifest-path', manifestPath]),
    ).toEqual({ mode: 'inspect', manifestPath })
    expect(
      parseMigrationStagingArguments([
        '--manifest-path',
        manifestPath,
        '--reset',
        '--expected-revision',
        '7',
        '--prior-manifest-checksum',
        checksum,
        '--confirm',
        'RESET:test-veselka:links:7',
      ]),
    ).toEqual({
      mode: 'reset',
      manifestPath,
      expectedRevision: 7,
      priorManifestChecksum: checksum,
      confirmation: 'RESET:test-veselka:links:7',
    })

    expect(() =>
      parseMigrationStagingArguments([
        '--manifest-path',
        manifestPath,
        '--reset',
      ]),
    ).toThrow(/every strict guard/u)
    expect(() =>
      parseMigrationStagingArguments([
        '--manifest-path',
        manifestPath,
        '--expected-revision',
        '7',
      ]),
    ).toThrow(/does not accept reset guards/u)
  })

  it('rejects relative, unknown, repeated, and malformed arguments', () => {
    expect(() =>
      parseMigrationStagingArguments(['--manifest-path', 'relative.json']),
    ).toThrow(/absolute/u)
    expect(() =>
      parseMigrationStagingArguments([
        '--manifest-path',
        manifestPath,
        '--unknown',
        'value',
      ]),
    ).toThrow(/invalid/u)
    expect(() =>
      parseMigrationStagingArguments([
        '--manifest-path',
        manifestPath,
        '--manifest-path',
        manifestPath,
      ]),
    ).toThrow(/invalid/u)
    expect(() =>
      parseMigrationStagingArguments([
        '--manifest-path',
        manifestPath,
        '--reset',
        '--expected-revision',
        '0',
        '--prior-manifest-checksum',
        checksum,
        '--confirm',
        'wrong',
      ]),
    ).toThrow(/every strict guard/u)
    expect(() =>
      parseMigrationStagingArguments([
        '--manifest-path',
        manifestPath,
        '--reset',
        '--expected-revision',
        '1e2',
        '--prior-manifest-checksum',
        checksum,
        '--confirm',
        'RESET:test-veselka:links:100',
      ]),
    ).toThrow(/every strict guard/u)
  })

  it('reads only an absolute strict retained-feature manifest', async () => {
    await expect(
      readMigrationStagingManifest(manifestPath),
    ).resolves.toMatchObject({
      municipalityKey: 'test-veselka',
      featureKey: 'links',
    })

    const directory = await mkdtemp(resolve(tmpdir(), 'dosvit-staging-cli-'))
    temporaryDirectories.push(directory)
    const invalidPath = resolve(directory, 'manifest.json')
    const raw = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<
      string,
      unknown
    >
    await writeFile(
      invalidPath,
      JSON.stringify({ ...raw, unexpectedPrivateField: 'must-not-pass' }),
      { mode: 0o600 },
    )
    await expect(
      readMigrationStagingManifest(invalidPath),
    ).rejects.toMatchObject({ code: 'MIGRATION_STAGING_MANIFEST_INVALID' })
  })

  it('requires one explicit PostgreSQL tenant URL without exposing it', () => {
    const privateUrl =
      'postgresql://tenant-user:private-secret@db.example.test/tenant_db?sslmode=require'
    expect(
      loadMigrationStagingTenantDatabaseUrl({
        DOSVIT_MIGRATION_STAGING_TENANT_DATABASE_URL: privateUrl,
      }),
    ).toBe(privateUrl)
    expect(() => loadMigrationStagingTenantDatabaseUrl({})).toThrow(
      /explicit tenant database URL/u,
    )
    expect(() =>
      loadMigrationStagingTenantDatabaseUrl({
        DOSVIT_MIGRATION_STAGING_TENANT_DATABASE_URL:
          'mysql://tenant-user:private-secret@db.example.test/tenant_db',
      }),
    ).toThrow(/invalid/u)

    const failure = migrationStagingCliFailure(
      new MigrationStagingCliError(
        'MIGRATION_STAGING_TENANT_DATABASE_URL_INVALID',
        privateUrl,
      ),
      { mode: 'inspect', municipalityKey: 'test-veselka', featureKey: 'links' },
    )
    expect(JSON.stringify(failure)).not.toContain('private-secret')
    expect(failure.code).toBe('MIGRATION_STAGING_TENANT_DATABASE_URL_INVALID')
  })

  it('derives the exact dynamic reset confirmation and emits code-only failures', async () => {
    expect(
      migrationStagingResetConfirmation(
        { municipalityKey: 'test-veselka', featureKey: 'links' },
        7,
      ),
    ).toBe('RESET:test-veselka:links:7')
    const manifest = await readMigrationStagingManifest(manifestPath)
    expect(() =>
      assertMigrationStagingResetGuards({
        manifest,
        expectedRevision: 7,
        priorManifestChecksum: checksum,
        confirmation: 'RESET:test-veselka:links:wrong',
      }),
    ).toThrow(/exact reviewed guards/u)

    const privateMarker = 'legacy-private-record-and-cursor'
    const failure = migrationStagingCliFailure(
      new MigrationStagingOperatorError(
        'MIGRATION_STAGING_REVISION_CONFLICT',
        privateMarker,
      ),
      { mode: 'reset', municipalityKey: 'test-veselka', featureKey: 'links' },
    )
    expect(failure).toEqual({
      type: 'migration-staging',
      status: 'failed',
      code: 'MIGRATION_STAGING_REVISION_CONFLICT',
      mode: 'reset',
      municipalityKey: 'test-veselka',
      featureKey: 'links',
    })
    expect(JSON.stringify(failure)).not.toContain(privateMarker)

    const unexpected = migrationStagingCliFailure(
      new Error(`raw PostgreSQL failure: ${privateMarker}`),
      { mode: 'inspect', municipalityKey: 'test-veselka', featureKey: 'links' },
    )
    expect(unexpected.code).toBe('MIGRATION_STAGING_OPERATOR_FAILED')
    expect(JSON.stringify(unexpected)).not.toContain(privateMarker)
  })
})
