import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, realpath, stat } from 'node:fs/promises'
import { isAbsolute, relative, resolve } from 'node:path'

import { z } from 'zod'

import {
  assertRetainedFeatureMigrationManifest,
  getRetainedFeatureMigration,
  type RetainedFeatureMigrationKey,
} from './migration-catalog'
import { parseMigrationManifest } from './migration-manifest'
import type {
  MunicipalityFeatureImporter,
  MunicipalityFeatureImportInvocation,
  MunicipalityFeatureImportResult,
} from './municipality-blue-green-orchestrator'
import {
  type MunicipalityFeatureImportProcess,
  runMunicipalityFeatureImportProcess,
} from './municipality-feature-import-process'
import { createMunicipalityFeatureImportResult } from './municipality-feature-import-receipt'
import type { MunicipalityFreshTargetAttemptLease } from './municipality-fresh-target-attempt-lease'

const checksumSchema = z.string().regex(/^[a-f0-9]{64}$/u)
const comparisonSchema = z
  .object({
    name: z.string().min(1).max(240),
    expected: z.union([z.string(), z.number().finite()]),
    actual: z.union([z.string(), z.number().finite()]),
    matches: z.literal(true),
  })
  .strict()
const cliResultSchema = z
  .object({
    status: z.enum(['completed', 'dry-run']),
    manifestChecksum: checksumSchema,
    failure: z.null(),
    sourceChecksum: checksumSchema,
    evidence: z
      .object({
        extractedRecordCount: z.number().int().nonnegative(),
        loadedRecordCount: z.number().int().nonnegative(),
        sourceChecksum: checksumSchema,
        targetChecksum: checksumSchema,
      })
      .strict(),
    load: z
      .object({
        inserted: z.number().int().nonnegative(),
        updated: z.number().int().nonnegative(),
        unchanged: z.number().int().nonnegative(),
      })
      .strict(),
    reconciliation: z
      .object({
        verdict: z.enum(['matched', 'preview']),
        comparisons: z.array(comparisonSchema).min(1).max(100_000),
      })
      .strict(),
  })
  .loose()

const decisionFeatures = new Set<RetainedFeatureMigrationKey>([
  'appeals',
  'broadcasts',
  'calendar',
  'community-structure',
  'enterprises-registry',
  'gender-equality',
  'jobs',
  'landing',
  'news',
  'petitions',
  'prozorro-tenders',
  'public-discussions',
  'survey',
])
const systemEnvironmentNames = new Set([
  'LANG',
  'LC_ALL',
  'PATH',
  'SSL_CERT_DIR',
  'SSL_CERT_FILE',
  'TMPDIR',
  'TZ',
])

const hasControlCharacter = (value: string): boolean =>
  [...value].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0
    return codePoint <= 31 || codePoint === 127
  })

const hasNullOrLineBreak = (value: string): boolean =>
  [...value].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0
    return codePoint === 0 || codePoint === 10 || codePoint === 13
  })

export type MunicipalityFeatureWorkspaceEntry = {
  readonly featureKey: RetainedFeatureMigrationKey
  readonly manifestPath: string
  readonly sourcePath: string
  readonly decisionsPath?: string | undefined
  /** Explicit feature credentials/adapters; inherited process.env is ignored. */
  readonly environment: Readonly<Record<string, string>>
}

export type ReviewedWorkspaceMunicipalityFeatureImporterOptions = {
  readonly workspaceRoot: string
  readonly bunExecutable: string
  readonly features: readonly MunicipalityFeatureWorkspaceEntry[]
  readonly attemptLease: MunicipalityFreshTargetAttemptLease
  readonly systemEnvironment?: Readonly<Record<string, string>> | undefined
  readonly maximumManifestBytes?: number | undefined
  readonly maximumSourceBytes?: number | undefined
  readonly maximumOutputBytes?: number | undefined
  readonly timeoutMs?: number | undefined
  readonly execute?: MunicipalityFeatureImportProcess | undefined
  /** Aborted by the continuous platform attempt lease on session loss. */
  readonly attemptSignal?: AbortSignal | undefined
}

export type MunicipalityFeatureImporterAdapterErrorCode =
  | 'FEATURE_IMPORT_WORKSPACE_INVALID'
  | 'FEATURE_IMPORT_INVOCATION_DRIFT'
  | 'FEATURE_IMPORT_MANIFEST_DRIFT'
  | 'FEATURE_IMPORT_SOURCE_DRIFT'
  | 'FEATURE_IMPORT_PROCESS_FAILED'
  | 'FEATURE_IMPORT_OUTPUT_INVALID'

export class MunicipalityFeatureImporterAdapterError extends Error {
  readonly code: MunicipalityFeatureImporterAdapterErrorCode

  constructor(
    code: MunicipalityFeatureImporterAdapterErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'MunicipalityFeatureImporterAdapterError'
    this.code = code
  }
}

const fail = (
  code: MunicipalityFeatureImporterAdapterErrorCode,
  message: string,
): never => {
  throw new MunicipalityFeatureImporterAdapterError(code, message)
}

const featureEnvironmentPrefix = (featureKey: string): string =>
  featureKey.replaceAll('-', '_').toUpperCase()

const isInside = (root: string, path: string): boolean => {
  const pathFromRoot = relative(root, path)
  return (
    pathFromRoot !== '' &&
    pathFromRoot !== '..' &&
    !pathFromRoot.startsWith(
      `..${process.platform === 'win32' ? '\\' : '/'}`,
    ) &&
    !isAbsolute(pathFromRoot)
  )
}

const readWorkspaceFile = async (input: {
  readonly path: string
  readonly root: string
  readonly maximumBytes: number
  readonly description: string
}): Promise<{ readonly path: string; readonly bytes: Buffer }> => {
  if (!isAbsolute(input.path)) {
    fail(
      'FEATURE_IMPORT_WORKSPACE_INVALID',
      `${input.description} path must be absolute`,
    )
  }
  const path = await realpath(input.path).catch(() =>
    fail(
      'FEATURE_IMPORT_WORKSPACE_INVALID',
      `${input.description} file is not readable`,
    ),
  )
  const metadata = await stat(path)
  if (
    !metadata.isFile() ||
    metadata.size < 1 ||
    metadata.size > input.maximumBytes ||
    !isInside(input.root, path)
  ) {
    fail(
      'FEATURE_IMPORT_WORKSPACE_INVALID',
      `${input.description} file is outside its reviewed workspace or bound`,
    )
  }
  return { path, bytes: await readFile(path) }
}

const checksumWorkspaceSource = async (input: {
  readonly path: string
  readonly root: string
  readonly maximumBytes: number
}): Promise<{ readonly path: string; readonly checksum: string }> => {
  if (!isAbsolute(input.path)) {
    fail('FEATURE_IMPORT_WORKSPACE_INVALID', 'Source path must be absolute')
  }
  const path = await realpath(input.path).catch(() =>
    fail('FEATURE_IMPORT_WORKSPACE_INVALID', 'Source export is not readable'),
  )
  const metadata = await stat(path)
  if (
    !metadata.isFile() ||
    metadata.size < 1 ||
    metadata.size > input.maximumBytes ||
    !isInside(input.root, path)
  ) {
    fail(
      'FEATURE_IMPORT_WORKSPACE_INVALID',
      'Source export is outside its reviewed workspace or byte bound',
    )
  }
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return { path, checksum: hash.digest('hex') }
}

const parseJson = (bytes: Buffer, description: string): unknown => {
  try {
    return JSON.parse(bytes.toString('utf8')) as unknown
  } catch {
    return fail(
      'FEATURE_IMPORT_WORKSPACE_INVALID',
      `${description} must contain one valid JSON document`,
    )
  }
}

const validateEnvironment = (
  environment: Readonly<Record<string, string>>,
  reserved: ReadonlySet<string>,
  root: string,
): Record<string, string> => {
  const result: Record<string, string> = {}
  for (const [name, value] of Object.entries(environment)) {
    if (
      !/^DOSVIT_[A-Z0-9_]+$/u.test(name) ||
      reserved.has(name) ||
      value.length < 1 ||
      value.length > 16_384 ||
      value !== value.trim() ||
      hasControlCharacter(value)
    ) {
      fail(
        'FEATURE_IMPORT_WORKSPACE_INVALID',
        `Feature environment contains unsafe or reserved variable ${name}`,
      )
    }
    if (name.endsWith('_MODULE_PATH')) {
      const modulePath = resolve(value)
      if (!isAbsolute(value) || !isInside(root, modulePath)) {
        fail(
          'FEATURE_IMPORT_WORKSPACE_INVALID',
          `Feature module variable ${name} must stay inside the workspace`,
        )
      }
    }
    result[name] = value
  }
  return result
}

const validateSystemEnvironment = (
  environment: Readonly<Record<string, string>> | undefined,
): Record<string, string> => {
  const result: Record<string, string> = {}
  for (const [name, value] of Object.entries(environment ?? {})) {
    if (
      !systemEnvironmentNames.has(name) ||
      value.length < 1 ||
      value.length > 8_192 ||
      hasNullOrLineBreak(value)
    ) {
      fail(
        'FEATURE_IMPORT_WORKSPACE_INVALID',
        `System environment contains unsafe variable ${name}`,
      )
    }
    result[name] = value
  }
  return result
}

const assertCandidateDatabaseUrl = (
  rawUrl: string | undefined,
  expectedDatabaseName: string,
): void => {
  const candidateUrl =
    rawUrl ??
    fail(
      'FEATURE_IMPORT_WORKSPACE_INVALID',
      'Feature workspace omits its candidate tenant database URL',
    )
  try {
    const url = new URL(candidateUrl)
    const databaseName = decodeURIComponent(url.pathname.slice(1))
    if (
      (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') ||
      databaseName !== expectedDatabaseName ||
      databaseName.includes('/')
    ) {
      throw new Error('candidate mismatch')
    }
  } catch {
    fail(
      'FEATURE_IMPORT_INVOCATION_DRIFT',
      'Feature tenant URL does not name the admitted candidate database',
    )
  }
}

const parseCliOutput = (input: {
  readonly invocation: MunicipalityFeatureImportInvocation
  readonly manifestSourceChecksum: string
  readonly raw: string
  readonly status: 'completed' | 'dry-run'
  readonly verdict: 'matched' | 'preview'
}): z.infer<typeof cliResultSchema> => {
  let parsed: unknown
  try {
    parsed = JSON.parse(input.raw) as unknown
  } catch {
    return fail(
      'FEATURE_IMPORT_OUTPUT_INVALID',
      `Importer ${input.invocation.featureKey} did not return one JSON result`,
    )
  }
  const output = cliResultSchema.safeParse(parsed)
  if (
    !output.success ||
    output.data.status !== input.status ||
    output.data.reconciliation.verdict !== input.verdict ||
    output.data.sourceChecksum !== input.manifestSourceChecksum
  ) {
    return fail(
      'FEATURE_IMPORT_OUTPUT_INVALID',
      `Importer ${input.invocation.featureKey} returned a drifted ${input.status} result`,
    )
  }
  return output.data
}

const bounds = (
  options: ReviewedWorkspaceMunicipalityFeatureImporterOptions,
) => ({
  maximumManifestBytes: options.maximumManifestBytes ?? 2 * 1024 * 1024,
  maximumSourceBytes: options.maximumSourceBytes ?? 4 * 1024 * 1024 * 1024,
  maximumOutputBytes: options.maximumOutputBytes ?? 32 * 1024 * 1024,
  timeoutMs: options.timeoutMs ?? 6 * 60 * 60 * 1_000,
})

const assertAttemptActive = (signal: AbortSignal | undefined): void => {
  if (signal?.aborted) {
    fail(
      'FEATURE_IMPORT_PROCESS_FAILED',
      'Municipality import attempt was cancelled after lease loss',
    )
  }
}

/**
 * Builds a stateful one-bundle importer. Recreate it after any refusal; once a
 * process fails, this instance will not execute later catalog entries.
 */
export const createReviewedWorkspaceMunicipalityFeatureImporter = (
  options: ReviewedWorkspaceMunicipalityFeatureImporterOptions,
): MunicipalityFeatureImporter => {
  if (
    !isAbsolute(options.workspaceRoot) ||
    !isAbsolute(options.bunExecutable)
  ) {
    fail(
      'FEATURE_IMPORT_WORKSPACE_INVALID',
      'Workspace root and Bun executable must be absolute paths',
    )
  }
  const entries = new Map<
    RetainedFeatureMigrationKey,
    MunicipalityFeatureWorkspaceEntry
  >()
  for (const entry of options.features) {
    if (entries.has(entry.featureKey)) {
      fail(
        'FEATURE_IMPORT_WORKSPACE_INVALID',
        `Workspace repeats feature ${entry.featureKey}`,
      )
    }
    entries.set(entry.featureKey, entry)
  }
  const execute = options.execute ?? runMunicipalityFeatureImportProcess
  const limits = bounds(options)
  let active = false
  let halted = false
  let bundleChecksum: string | null = null
  let leaseInput:
    | {
        readonly municipalityId: string
        readonly bundleChecksum: string
        readonly candidateDatabaseName: string
      }
    | undefined
  let lastImportOrder = -1
  const completed = new Set<string>()

  return {
    run: async (invocation) => {
      if (active || halted) {
        fail(
          'FEATURE_IMPORT_PROCESS_FAILED',
          'Feature importer is active or halted after an earlier refusal',
        )
      }
      active = true
      try {
        assertAttemptActive(options.attemptSignal)
        const catalog = getRetainedFeatureMigration(invocation.featureKey)
        const entry = entries.get(catalog.featureKey)
        if (!entry) {
          return fail(
            'FEATURE_IMPORT_INVOCATION_DRIFT',
            `Importer invocation for ${invocation.featureKey} has no reviewed workspace entry`,
          )
        }
        if (
          invocation.catalogCommand !== catalog.importer.command ||
          invocation.importerVersion !== catalog.importer.version ||
          catalog.importOrder <= lastImportOrder ||
          completed.has(invocation.featureKey) ||
          (bundleChecksum !== null &&
            bundleChecksum !== invocation.bundleChecksum)
        ) {
          fail(
            'FEATURE_IMPORT_INVOCATION_DRIFT',
            `Importer invocation for ${invocation.featureKey} drifted from its reviewed catalog order`,
          )
        }
        checksumSchema.parse(invocation.bundleChecksum)
        const invocationLease = {
          municipalityId: invocation.municipalityId,
          bundleChecksum: invocation.bundleChecksum,
          candidateDatabaseName: invocation.candidateDatabaseName,
        }
        await options.attemptLease.holdImportAttempt(invocationLease)
        leaseInput = invocationLease
        const root = await realpath(options.workspaceRoot)
        const relativeScript = catalog.importer.command.slice('bun '.length)
        const scriptPath = await realpath(resolve(root, relativeScript))
        if (!isInside(root, scriptPath)) {
          fail(
            'FEATURE_IMPORT_INVOCATION_DRIFT',
            'Catalog importer script escaped the reviewed workspace',
          )
        }
        const manifestFile = await readWorkspaceFile({
          path: entry.manifestPath,
          root,
          maximumBytes: limits.maximumManifestBytes,
          description: 'Manifest',
        })
        const manifest = parseMigrationManifest(
          parseJson(manifestFile.bytes, 'Manifest'),
        )
        assertRetainedFeatureMigrationManifest(manifest)
        if (
          manifest.municipalityId !== invocation.municipalityId ||
          manifest.municipalityKey !== invocation.municipalityKey ||
          manifest.featureKey !== invocation.featureKey ||
          manifest.importerVersion !== invocation.importerVersion ||
          manifest.executionIdentity !== undefined
        ) {
          fail(
            'FEATURE_IMPORT_MANIFEST_DRIFT',
            `Raw manifest for ${invocation.featureKey} differs from its reviewed scope`,
          )
        }
        const source = await checksumWorkspaceSource({
          path: entry.sourcePath,
          root,
          maximumBytes: limits.maximumSourceBytes,
        })
        if (source.checksum !== manifest.source.exportChecksum) {
          fail(
            'FEATURE_IMPORT_SOURCE_DRIFT',
            `Source export for ${invocation.featureKey} differs from its manifest`,
          )
        }
        const prefix = featureEnvironmentPrefix(invocation.featureKey)
        const derivedNames = new Set([
          `DOSVIT_${prefix}_MIGRATION_MODE`,
          `DOSVIT_${prefix}_APPLY_CONFIRM`,
          `DOSVIT_${prefix}_MANIFEST_PATH`,
          `DOSVIT_${prefix}_EXPORT_PATH`,
          `DOSVIT_${prefix}_DECISIONS_PATH`,
        ])
        const featureEnvironment = validateEnvironment(
          entry.environment,
          derivedNames,
          root,
        )
        const tenantUrlName = `DOSVIT_${prefix}_TENANT_DATABASE_URL`
        assertCandidateDatabaseUrl(
          featureEnvironment[tenantUrlName],
          invocation.candidateDatabaseName,
        )
        let decisionsPath: string | undefined
        if (entry.decisionsPath) {
          const decisions = await readWorkspaceFile({
            path: entry.decisionsPath,
            root,
            maximumBytes: limits.maximumManifestBytes,
            description: 'Decisions',
          })
          parseJson(decisions.bytes, 'Decisions')
          decisionsPath = decisions.path
        }
        if (
          decisionFeatures.has(catalog.featureKey) !== Boolean(decisionsPath)
        ) {
          fail(
            'FEATURE_IMPORT_WORKSPACE_INVALID',
            `Workspace decisions path does not match ${invocation.featureKey} importer requirements`,
          )
        }
        const commonEnvironment = {
          ...validateSystemEnvironment(options.systemEnvironment),
          ...featureEnvironment,
          [`DOSVIT_${prefix}_MANIFEST_PATH`]: manifestFile.path,
          [`DOSVIT_${prefix}_EXPORT_PATH`]: source.path,
          ...(decisionsPath
            ? { [`DOSVIT_${prefix}_DECISIONS_PATH`]: decisionsPath }
            : {}),
        }
        const dryRunResult = await execute({
          executable: options.bunExecutable,
          scriptPath,
          cwd: root,
          environment: {
            ...commonEnvironment,
            [`DOSVIT_${prefix}_MIGRATION_MODE`]: 'dry-run',
          },
          maximumOutputBytes: limits.maximumOutputBytes,
          timeoutMs: limits.timeoutMs,
          signal: options.attemptSignal,
        })
        if (
          dryRunResult.exitCode !== 0 ||
          Buffer.byteLength(dryRunResult.stdout) +
            Buffer.byteLength(dryRunResult.stderr) >
            limits.maximumOutputBytes
        ) {
          fail(
            'FEATURE_IMPORT_PROCESS_FAILED',
            `Importer ${invocation.featureKey} dry-run exited without a bounded successful result`,
          )
        }
        const dryRun = parseCliOutput({
          invocation,
          manifestSourceChecksum: manifest.source.exportChecksum,
          raw: dryRunResult.stdout,
          status: 'dry-run',
          verdict: 'preview',
        })
        if (dryRun.manifestChecksum !== invocation.manifestChecksum) {
          fail(
            'FEATURE_IMPORT_MANIFEST_DRIFT',
            `Derived manifest for ${invocation.featureKey} differs from the municipality bundle`,
          )
        }
        await options.attemptLease.assertImportAttemptHeld(invocationLease)
        assertAttemptActive(options.attemptSignal)
        const applyResult = await execute({
          executable: options.bunExecutable,
          scriptPath,
          cwd: root,
          environment: {
            ...commonEnvironment,
            [`DOSVIT_${prefix}_MIGRATION_MODE`]: 'apply',
            [`DOSVIT_${prefix}_APPLY_CONFIRM`]: `IMPORT_ONE_MUNICIPALITY_${prefix}`,
          },
          maximumOutputBytes: limits.maximumOutputBytes,
          timeoutMs: limits.timeoutMs,
          signal: options.attemptSignal,
        })
        if (
          applyResult.exitCode !== 0 ||
          Buffer.byteLength(applyResult.stdout) +
            Buffer.byteLength(applyResult.stderr) >
            limits.maximumOutputBytes
        ) {
          fail(
            'FEATURE_IMPORT_PROCESS_FAILED',
            `Importer ${invocation.featureKey} apply exited without a bounded successful result`,
          )
        }
        const apply = parseCliOutput({
          invocation,
          manifestSourceChecksum: manifest.source.exportChecksum,
          raw: applyResult.stdout,
          status: 'completed',
          verdict: 'matched',
        })
        if (apply.manifestChecksum !== dryRun.manifestChecksum) {
          fail(
            'FEATURE_IMPORT_OUTPUT_INVALID',
            `Importer ${invocation.featureKey} changed its effective manifest during apply`,
          )
        }
        const result: MunicipalityFeatureImportResult =
          createMunicipalityFeatureImportResult({
            invocation,
            evidence: apply.evidence,
          })
        bundleChecksum = invocation.bundleChecksum
        lastImportOrder = catalog.importOrder
        completed.add(invocation.featureKey)
        return result
      } catch (error) {
        halted = true
        if (leaseInput) {
          const heldLease = leaseInput
          leaseInput = undefined
          await options.attemptLease
            .releaseImportAttempt(heldLease)
            .catch(() => undefined)
        }
        if (error instanceof MunicipalityFeatureImporterAdapterError)
          throw error
        throw new MunicipalityFeatureImporterAdapterError(
          'FEATURE_IMPORT_PROCESS_FAILED',
          'Municipality feature importer refused an invalid external boundary',
        )
      } finally {
        active = false
      }
    },
  }
}
