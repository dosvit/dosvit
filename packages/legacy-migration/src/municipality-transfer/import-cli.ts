import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { Client } from 'pg'
import { z } from 'zod'
import { retainedFeatureMigrationImportOrder } from '../migration-catalog'
import { runMunicipalityFeatureImportProcess } from '../municipality-feature-import-process'
import { nativeObjectCoordinates } from './archived-objects'
import {
  assertNoPersonalFields,
  createNativeManifest,
  verifyNativeSource,
} from './native-source'
import { readArchive } from './tar-archive'
import {
  type ArchivedFeature,
  type ArchiveManifest,
  archiveAttachmentTimeoutMs,
  decisionsPath,
  failTransferCli,
  maximumArchiveEntryBytes,
  nativePath,
  objectCoordinateKey,
  readJson,
  requiredEnvironment,
  TransferError,
} from './transfer-model'

const repositoryRoot = resolve(import.meta.dir, '../../../..')
const featureResult = z.object({
  status: z.enum(['dry-run', 'completed']),
  manifestChecksum: z.string().regex(/^[0-9a-f]{64}$/u),
  sourceChecksum: z.string(),
  reconciliation: z.object({ verdict: z.enum(['preview', 'matched']) }),
})

const prepareFeature = async (
  directory: string,
  archive: ArchiveManifest,
  entry: ArchivedFeature,
) => {
  const raw = await readFile(join(directory, nativePath(entry.feature)), 'utf8')
  const source = verifyNativeSource(raw, archive.municipalityId, entry)
  const attachments = new Map(
    entry.objects.map((object) => [objectCoordinateKey(object), object]),
  )
  for (const expected of nativeObjectCoordinates(source.source)) {
    const object = attachments.get(objectCoordinateKey(expected))
    if (
      object?.sha256 !== expected.sha256 ||
      object.byteSize !== expected.byteSize
    ) {
      throw new TransferError(
        `Archive attachment inventory differs from the native envelope for ${entry.feature}`,
      )
    }
  }
  const migrationManifestPath = join(
    directory,
    `${entry.feature}.migration.json`,
  )
  await writeFile(
    migrationManifestPath,
    JSON.stringify(createNativeManifest(archive, entry, source.rawChecksum)),
    {
      mode: 0o600,
      flag: 'wx',
    },
  )
  const decisions = entry.decisions
    ? join(directory, decisionsPath(entry.feature))
    : undefined
  if (decisions) assertNoPersonalFields(await readJson(decisions))
  return {
    entry,
    sourceChecksum: source.rawChecksum,
    migrationManifestPath,
    decisions,
  }
}
type ImportFeature = Awaited<ReturnType<typeof prepareFeature>>

const runFeature = async (
  directory: string,
  prepared: ImportFeature,
  tenantUrl?: string,
  signal?: AbortSignal,
): Promise<string> => {
  const key = prepared.entry.feature
  const prefix = `DOSVIT_${key.replaceAll('-', '_').toUpperCase()}`
  const mode = tenantUrl ? 'apply' : 'dry-run'
  const inheritedEnvironment = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name, value]) =>
        value !== undefined &&
        (/^DOSVIT_MIGRATION_(?:TARGET_S3_|S3_)/u.test(name) ||
          [
            'DOSVIT_PLATFORM_DATABASE_URL',
            'LANG',
            'LC_ALL',
            'PATH',
            'SSL_CERT_DIR',
            'SSL_CERT_FILE',
            'TMPDIR',
            'TZ',
            'NODE_EXTRA_CA_CERTS',
          ].includes(name)),
    ),
  ) as Record<string, string>
  const result = await runMunicipalityFeatureImportProcess({
    executable: process.execPath,
    scriptPath: join(
      repositoryRoot,
      'packages',
      'legacy-migration',
      'src',
      `run-${key}-migration.ts`,
    ),
    cwd: repositoryRoot,
    noEnvFile: true,
    environment: {
      DOSVIT_MIGRATION_S3_MAX_OBJECT_BYTES: String(maximumArchiveEntryBytes),
      DOSVIT_MIGRATION_S3_OPERATION_TIMEOUT_MS: String(
        archiveAttachmentTimeoutMs,
      ),
      ...inheritedEnvironment,
      DOSVIT_MIGRATION_ARCHIVE_DIRECTORY: directory,
      DOSVIT_MIGRATION_ARCHIVE_FEATURE: key,
      DOSVIT_MIGRATION_ARCHIVE_MODE: mode,
      [`${prefix}_EXPORT_PATH`]: join(directory, nativePath(key)),
      [`${prefix}_MANIFEST_PATH`]: prepared.migrationManifestPath,
      [`${prefix}_MIGRATION_MODE`]: mode,
      ...(prepared.decisions
        ? { [`${prefix}_DECISIONS_PATH`]: prepared.decisions }
        : {}),
      ...(tenantUrl
        ? {
            [`${prefix}_TENANT_DATABASE_URL`]: tenantUrl,
            [`${prefix}_APPLY_CONFIRM`]: `IMPORT_ONE_MUNICIPALITY_${key.replaceAll('-', '_').toUpperCase()}`,
          }
        : {}),
    },
    maximumOutputBytes: 32 * 1024 * 1024,
    timeoutMs: 6 * 60 * 60 * 1_000,
    signal,
  })
  const parsed = featureResult.safeParse(
    JSON.parse(result.stdout || 'null') as unknown,
  )
  if (
    result.exitCode !== 0 ||
    !parsed.success ||
    parsed.data.sourceChecksum !== prepared.sourceChecksum ||
    parsed.data.status !== (tenantUrl ? 'completed' : 'dry-run') ||
    parsed.data.reconciliation.verdict !== (tenantUrl ? 'matched' : 'preview')
  ) {
    throw new TransferError(
      `${key} ${mode} failed. Check its source records, decision inputs, and target prerequisites`,
    )
  }
  return parsed.data.manifestChecksum
}

const lockMunicipalityTarget = async (
  client: Client,
  municipalityId: string,
): Promise<void> => {
  const identity = await client.query<{
    municipality_id: string
    database_matches: boolean
  }>(
    'select municipality_id::text, database_name = current_database() as database_matches from public.dosvit_tenant_identity',
  )
  if (
    identity.rows.length !== 1 ||
    identity.rows[0]?.municipality_id !== municipalityId ||
    !identity.rows[0].database_matches
  ) {
    throw new TransferError(
      'Target database identity does not match the archive municipality',
    )
  }
  const lock = await client.query<{ acquired: boolean }>(
    'select pg_try_advisory_lock(hashtextextended($1, 0)) as acquired',
    [`dosvit-municipality-transfer:${municipalityId}`],
  )
  if (lock.rows[0]?.acquired !== true)
    throw new TransferError(
      'Another archive import holds this municipality target',
    )
}

const main = async (): Promise<void> => {
  const { values } = parseArgs({
    options: {
      archive: { type: 'string' },
      municipality: { type: 'string' },
      feature: { type: 'string', multiple: true },
      apply: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  })
  if (values.help) {
    console.log(
      'Usage: bun run migration:municipality:import --archive INPUT.tar --municipality KEY [--feature KEY] [--apply]',
    )
    return
  }
  if (!values.archive || !values.municipality)
    throw new TransferError(
      'Specify --archive and --municipality. Use --help for usage',
    )
  const directory = await mkdtemp(join(tmpdir(), 'dosvit-import-'))
  try {
    const archive = await readArchive(directory, resolve(values.archive))
    if (archive.municipalityKey !== values.municipality)
      throw new TransferError('Requested municipality differs from the archive')
    const features = new Map(
      archive.features.map((entry) => [entry.feature as string, entry]),
    )
    const selected = new Set(values.feature ?? features.keys())
    if (!selected.size || [...selected].some((key) => !features.has(key))) {
      throw new TransferError(
        'One or more requested features are absent from the archive',
      )
    }
    const missing = [...selected].filter((key) => !features.get(key)?.native)
    if (missing.length)
      throw new TransferError(
        `Import-ready source envelopes are missing for ${missing.join(', ')}`,
      )
    const prepared = []
    for (const key of retainedFeatureMigrationImportOrder) {
      const entry = features.get(key)
      if (selected.has(key) && entry)
        prepared.push(await prepareFeature(directory, archive, entry))
    }
    const previews = new Map<string, string>()
    for (const entry of prepared) {
      previews.set(entry.entry.feature, await runFeature(directory, entry))
    }
    if (!values.apply) {
      console.log(
        JSON.stringify({
          municipality: archive.municipalityKey,
          status: 'dry-run',
          features: [...previews.keys()],
        }),
      )
      return
    }
    const tenantUrl = requiredEnvironment(
      'DOSVIT_MIGRATION_TENANT_DATABASE_URL',
    )
    const client = new Client({
      connectionString: tenantUrl,
      connectionTimeoutMillis: 10_000,
    })
    const attempt = new AbortController()
    client.on('error', () => attempt.abort())
    try {
      await client.connect()
      await lockMunicipalityTarget(client, archive.municipalityId)
      for (const entry of prepared) {
        const checksum = await runFeature(
          directory,
          entry,
          tenantUrl,
          attempt.signal,
        )
        if (checksum !== previews.get(entry.entry.feature)) {
          throw new TransferError(
            `Effective manifest changed between dry run and apply for ${entry.entry.feature}`,
          )
        }
        console.log(
          JSON.stringify({
            municipality: archive.municipalityKey,
            status: 'completed',
            feature: entry.entry.feature,
          }),
        )
      }
    } finally {
      await client.end()
    }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

if (import.meta.main) await main().catch(failTransferCli)
