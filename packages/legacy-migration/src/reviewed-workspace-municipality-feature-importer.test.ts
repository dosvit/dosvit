import { createHash } from 'node:crypto'
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { getRetainedFeatureMigration } from './migration-catalog'
import {
  createMigrationScope,
  type MigrationManifest,
} from './migration-manifest'
import type { MunicipalityFeatureImportInvocation } from './municipality-blue-green-orchestrator'
import { runMunicipalityFeatureImportProcess } from './municipality-feature-import-process'
import {
  createReviewedWorkspaceMunicipalityFeatureImporter,
  MunicipalityFeatureImporterAdapterError,
} from './reviewed-workspace-municipality-feature-importer'

const municipalityId = '01944f19-7ac0-7000-8000-000000000001'
const municipalityKey = 'sontseve-test'
const candidateDatabaseName = 'dosvit_sontseve_candidate'
const checksum = (value: string): string =>
  createHash('sha256').update(value).digest('hex')
const temporaryDirectories: string[] = []
const attemptLease = () => ({
  withImportAttempt: async <Result>(
    _input: {
      readonly municipalityId: string
      readonly bundleChecksum: string
      readonly candidateDatabaseName: string
    },
    run: (client: never) => Promise<Result>,
  ): Promise<Result> => run(undefined as never),
  holdImportAttempt: vi.fn(async () => undefined),
  assertImportAttemptHeld: vi.fn(async () => undefined),
  releaseImportAttempt: vi.fn(async () => undefined),
  withResetAttempt: async <Result>(
    _input: {
      readonly municipalityId: string
      readonly bundleChecksum: string
      readonly candidateDatabaseName: string
    },
    reset: () => Promise<Result>,
  ): Promise<Result> => reset(),
})

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((path) => rm(path, { recursive: true, force: true })),
  )
})

const fixture = async () => {
  const root = await realpath(
    await mkdtemp(join(tmpdir(), 'dosvit-reviewed-importer-')),
  )
  temporaryDirectories.push(root)
  const catalog = getRetainedFeatureMigration('links')
  const scriptPath = join(
    root,
    'packages/legacy-migration/src/run-links-migration.ts',
  )
  const artifactDirectory = join(root, 'operator/links')
  await Promise.all([
    mkdir(join(root, 'packages/legacy-migration/src'), { recursive: true }),
    mkdir(artifactDirectory, { recursive: true }),
  ])
  await writeFile(scriptPath, 'throw new Error("test boundary only")\n')
  const sourcePath = join(artifactDirectory, 'source.json')
  const source = '{"kind":"reviewed-source"}\n'
  await writeFile(sourcePath, source)
  const manifest: MigrationManifest = {
    municipalityId,
    municipalityKey,
    featureKey: 'links',
    source: {
      system: 'legacy-links',
      database: 'legacy_sontseve',
      version: catalog.sourceVersions.values[0] ?? '1',
      exportChecksum: checksum(source),
    },
    importerVersion: catalog.importer.version,
    batchSize: 100,
  }
  const manifestPath = join(artifactDirectory, 'manifest.json')
  await writeFile(manifestPath, JSON.stringify(manifest))
  const invocation: MunicipalityFeatureImportInvocation = {
    municipalityId,
    municipalityKey,
    featureKey: 'links',
    catalogCommand: catalog.importer.command,
    importerVersion: catalog.importer.version,
    manifestChecksum: checksum('derived-effective-links-manifest'),
    candidateDatabaseName,
    bundleChecksum: checksum('bundle'),
  }
  return { root, sourcePath, manifestPath, manifest, invocation, scriptPath }
}

const successfulStdout = (input: {
  readonly invocation: MunicipalityFeatureImportInvocation
  readonly sourceChecksum: string
  readonly status: 'completed' | 'dry-run'
  readonly verdict: 'matched' | 'preview'
  readonly manifestChecksum?: string | undefined
}): string =>
  JSON.stringify({
    status: input.status,
    manifestChecksum:
      input.manifestChecksum ?? input.invocation.manifestChecksum,
    failure: null,
    sourceChecksum: input.sourceChecksum,
    evidence: {
      extractedRecordCount: 3,
      loadedRecordCount: 3,
      sourceChecksum: checksum('evidence-source'),
      targetChecksum: checksum('evidence-target'),
    },
    load: { inserted: 3, updated: 0, unchanged: 0 },
    reconciliation: {
      verdict: input.verdict,
      comparisons: [
        { name: 'target-links', expected: 3, actual: 3, matches: true },
      ],
    },
    featureSpecificSafeEvidence: { rows: 3 },
  })

describe('reviewed workspace municipality feature importer', () => {
  it('verifies immutable inputs and invokes one exact catalog argv with an explicit environment', async () => {
    const value = await fixture()
    const calls: Parameters<
      NonNullable<
        Parameters<
          typeof createReviewedWorkspaceMunicipalityFeatureImporter
        >[0]['execute']
      >
    >[0][] = []
    const importer = createReviewedWorkspaceMunicipalityFeatureImporter({
      workspaceRoot: value.root,
      bunExecutable: '/opt/bun/bin/bun',
      attemptLease: attemptLease(),
      features: [
        {
          featureKey: 'links',
          manifestPath: value.manifestPath,
          sourcePath: value.sourcePath,
          environment: {
            DOSVIT_LINKS_TENANT_DATABASE_URL: `postgresql://operator:secret@candidate/${candidateDatabaseName}`,
          },
        },
      ],
      systemEnvironment: { LANG: 'C.UTF-8' },
      execute: async (processInput) => {
        calls.push(processInput)
        const dryRun = calls.length === 1
        return {
          exitCode: 0,
          stdout: successfulStdout({
            invocation: value.invocation,
            sourceChecksum: value.manifest.source.exportChecksum,
            status: dryRun ? 'dry-run' : 'completed',
            verdict: dryRun ? 'preview' : 'matched',
          }),
          stderr: '',
        }
      },
    })

    const result = await importer.run(value.invocation)

    expect(result).toMatchObject({
      featureKey: 'links',
      status: 'completed',
      manifestChecksum: value.invocation.manifestChecksum,
      reconciliationVerdict: 'matched',
    })
    expect(result.resultChecksum).toMatch(/^[a-f0-9]{64}$/u)
    expect(createMigrationScope(value.manifest).manifestChecksum).not.toBe(
      value.invocation.manifestChecksum,
    )
    expect(calls).toHaveLength(2)
    expect(calls[0]).toMatchObject({
      executable: '/opt/bun/bin/bun',
      scriptPath: value.scriptPath,
      cwd: value.root,
    })
    expect(calls[0]?.environment).toEqual({
      LANG: 'C.UTF-8',
      DOSVIT_LINKS_TENANT_DATABASE_URL: `postgresql://operator:secret@candidate/${candidateDatabaseName}`,
      DOSVIT_LINKS_MIGRATION_MODE: 'dry-run',
      DOSVIT_LINKS_MANIFEST_PATH: value.manifestPath,
      DOSVIT_LINKS_EXPORT_PATH: value.sourcePath,
    })
    expect(calls[1]?.environment).toEqual({
      LANG: 'C.UTF-8',
      DOSVIT_LINKS_TENANT_DATABASE_URL: `postgresql://operator:secret@candidate/${candidateDatabaseName}`,
      DOSVIT_LINKS_MIGRATION_MODE: 'apply',
      DOSVIT_LINKS_APPLY_CONFIRM: 'IMPORT_ONE_MUNICIPALITY_LINKS',
      DOSVIT_LINKS_MANIFEST_PATH: value.manifestPath,
      DOSVIT_LINKS_EXPORT_PATH: value.sourcePath,
    })
  })

  it('fails before process execution when the effective source or manifest drifts', async () => {
    const value = await fixture()
    await writeFile(value.sourcePath, '{"changed":true}\n')
    let executed = false
    const importer = createReviewedWorkspaceMunicipalityFeatureImporter({
      workspaceRoot: value.root,
      bunExecutable: '/opt/bun/bin/bun',
      attemptLease: attemptLease(),
      features: [
        {
          featureKey: 'links',
          manifestPath: value.manifestPath,
          sourcePath: value.sourcePath,
          environment: {
            DOSVIT_LINKS_TENANT_DATABASE_URL: `postgresql://operator:secret@candidate/${candidateDatabaseName}`,
          },
        },
      ],
      execute: async () => {
        executed = true
        throw new Error('must not run')
      },
    })

    await expect(importer.run(value.invocation)).rejects.toMatchObject({
      code: 'FEATURE_IMPORT_SOURCE_DRIFT',
    })
    expect(executed).toBe(false)
    await expect(importer.run(value.invocation)).rejects.toBeInstanceOf(
      MunicipalityFeatureImporterAdapterError,
    )
  })

  it('rejects a successful exit whose strict result drifts from the reviewed manifest', async () => {
    const value = await fixture()
    const importer = createReviewedWorkspaceMunicipalityFeatureImporter({
      workspaceRoot: value.root,
      bunExecutable: '/opt/bun/bin/bun',
      attemptLease: attemptLease(),
      features: [
        {
          featureKey: 'links',
          manifestPath: value.manifestPath,
          sourcePath: value.sourcePath,
          environment: {
            DOSVIT_LINKS_TENANT_DATABASE_URL: `postgresql://operator:secret@candidate/${candidateDatabaseName}`,
          },
        },
      ],
      execute: async (processInput) => ({
        exitCode: 0,
        stdout: successfulStdout({
          invocation: value.invocation,
          sourceChecksum: value.manifest.source.exportChecksum,
          status:
            processInput.environment.DOSVIT_LINKS_MIGRATION_MODE === 'dry-run'
              ? 'dry-run'
              : 'completed',
          verdict:
            processInput.environment.DOSVIT_LINKS_MIGRATION_MODE === 'dry-run'
              ? 'preview'
              : 'matched',
          ...(processInput.environment.DOSVIT_LINKS_MIGRATION_MODE === 'apply'
            ? { manifestChecksum: checksum('apply-drift') }
            : {}),
        }),
        stderr: '',
      }),
    })

    await expect(importer.run(value.invocation)).rejects.toMatchObject({
      code: 'FEATURE_IMPORT_OUTPUT_INVALID',
    })
  })

  it('refuses an unreviewed dry-run effective checksum before invoking apply', async () => {
    const value = await fixture()
    const modes: string[] = []
    const importer = createReviewedWorkspaceMunicipalityFeatureImporter({
      workspaceRoot: value.root,
      bunExecutable: '/opt/bun/bin/bun',
      attemptLease: attemptLease(),
      features: [
        {
          featureKey: 'links',
          manifestPath: value.manifestPath,
          sourcePath: value.sourcePath,
          environment: {
            DOSVIT_LINKS_TENANT_DATABASE_URL: `postgresql://operator:secret@candidate/${candidateDatabaseName}`,
          },
        },
      ],
      execute: async (processInput) => {
        modes.push(
          processInput.environment.DOSVIT_LINKS_MIGRATION_MODE ?? 'missing',
        )
        return {
          exitCode: 0,
          stdout: successfulStdout({
            invocation: value.invocation,
            sourceChecksum: value.manifest.source.exportChecksum,
            status: 'dry-run',
            verdict: 'preview',
            manifestChecksum: checksum('unreviewed-effective-manifest'),
          }),
          stderr: '',
        }
      },
    })

    await expect(importer.run(value.invocation)).rejects.toMatchObject({
      code: 'FEATURE_IMPORT_MANIFEST_DRIFT',
    })
    expect(modes).toEqual(['dry-run'])
  })

  it('passes a suspicious script argument literally instead of interpreting it in a shell', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'dosvit-no-shell-'))
    temporaryDirectories.push(directory)
    const result = await runMunicipalityFeatureImportProcess({
      executable: '/bin/echo',
      scriptPath: 'migration; printf INJECTED',
      cwd: directory,
      environment: { LANG: 'C' },
      maximumOutputBytes: 1_024,
      timeoutMs: 2_000,
    })

    expect(result.exitCode).toBe(0)
    expect(result.stdout.trim()).toBe('migration; printf INJECTED')
  })

  it('kills the importer process group and waits for close on lease cancellation', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'dosvit-import-cancel-'))
    temporaryDirectories.push(directory)
    const scriptPath = join(directory, 'importer.sh')
    const pidPath = join(directory, 'pids')
    await writeFile(
      scriptPath,
      `#!/bin/sh
sleep 300 &
child_pid=$!
printf '%s %s' "$$" "$child_pid" > "$DOSVIT_TEST_PID_PATH"
wait "$child_pid"
`,
    )
    const controller = new AbortController()
    const running = runMunicipalityFeatureImportProcess({
      executable: '/bin/sh',
      scriptPath,
      cwd: directory,
      environment: { DOSVIT_TEST_PID_PATH: pidPath, LANG: 'C' },
      maximumOutputBytes: 1_024,
      timeoutMs: 10_000,
      signal: controller.signal,
    })
    let rawPids = ''
    for (let attempt = 0; attempt < 100; attempt += 1) {
      rawPids = await readFile(pidPath, 'utf8').catch(() => '')
      if (rawPids) break
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    const pids = rawPids.split(' ').map(Number)
    expect(pids).toHaveLength(2)
    expect(pids.every(Number.isSafeInteger)).toBe(true)

    controller.abort()
    await expect(running).rejects.toThrow('was cancelled')

    const exists = (pid: number): boolean => {
      try {
        process.kill(pid, 0)
        return true
      } catch {
        return false
      }
    }
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (pids.every((pid) => !exists(pid))) break
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    expect(pids.map(exists)).toEqual([false, false])
  })
})
