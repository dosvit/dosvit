import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { LegacySourceCollectorError } from '../mysql-source-collector/collector-error'
import { legacyApplicationNames } from '../mysql-source-collector/collector-registry'
import { createRepositoryS3SourceReader } from '../s3-object-transfer/repository-s3-object-transfer'
import {
  readLegacyS3Limits,
  readLegacySourceS3Config,
} from '../s3-object-transfer/s3-object-transfer-config'
import { nativeObjectCoordinates } from './archived-objects'
import { captureCoreSnapshot } from './core-snapshot'
import { discoverMunicipalityExport } from './discover-export'
import {
  createExportAttachmentStore,
  downloadAttachments,
} from './export-attachment-store'
import { resumeExportFeature, withExportWorkspace } from './export-workspace'
import { writeFeatureData, writeSnapshotData } from './feature-data'
import { mysqlConfiguration } from './mysql-snapshot'
import { nativeFeatureRecords } from './native-feature-data'
import {
  assertNoPersonalFields,
  loadDiscoveredNativeSource,
  loadNativeSource,
  verifyNativeSource,
} from './native-source'
import {
  createPublicStorageReader,
  PublicAttachmentUnavailableError,
} from './public-storage'
import { captureSnapshot, writeRelationalSnapshot } from './relational-snapshot'
import { writeArchive } from './tar-archive'
import {
  type ArchivedFeature,
  type ArchivedObject,
  archiveAttachmentTimeoutMs,
  corePath,
  dataPath,
  decisionsPath,
  type ExportPlan,
  exportPlanSchema,
  type FeaturePlan,
  failTransferCli,
  maximumArchiveEntryBytes,
  municipalityAliasSchema,
  nativePath,
  objectCoordinateKey,
  readJson,
  sha256,
  snapshotPath,
  TransferError,
  type UnavailableObject,
} from './transfer-model'

const archiveFeature = async (input: {
  directory: string
  planDirectory: string
  plan: Pick<ExportPlan, 'municipalityId' | 'municipalityKey'>
  feature: FeaturePlan
  assignment?: { legacyName: string; status: 'active' | 'inactive' } | undefined
}): Promise<ArchivedFeature> => {
  const { directory, planDirectory, plan, feature } = input
  const key = feature.feature
  const featureDirectory = join(directory, 'features', key)
  const nativeFile = join(directory, nativePath(key))
  const savedSource = await readFile(nativeFile, 'utf8').catch(
    (error: unknown) => {
      if (
        !(error instanceof Error && 'code' in error && error.code === 'ENOENT')
      )
        throw error
      return undefined
    },
  )
  const source =
    savedSource ??
    (input.assignment
      ? await loadDiscoveredNativeSource(
          plan.municipalityId,
          feature,
          input.assignment.status,
        )
      : await loadNativeSource(plan, feature, planDirectory))
  const verified =
    source === undefined
      ? undefined
      : verifyNativeSource(source, plan.municipalityId, feature)
  await mkdir(featureDirectory, {
    recursive: true,
    mode: 0o700,
  })
  if (source !== undefined && savedSource === undefined) {
    const pendingSource = `${nativeFile}.partial`
    await writeFile(pendingSource, source, {
      mode: 0o600,
    })
    await rename(pendingSource, nativeFile)
  }
  if (feature.decisionsPath) {
    if (!verified)
      throw new TransferError('Decisions require a native source envelope')
    const raw = await readFile(
      resolve(planDirectory, feature.decisionsPath),
      'utf8',
    )
    assertNoPersonalFields(JSON.parse(raw) as unknown)
    await writeFile(join(directory, decisionsPath(key)), raw, {
      mode: 0o600,
    })
  }
  const projection =
    feature.snapshot ??
    (input.assignment && source === undefined ? key : undefined)
  const snapshot = join(featureDirectory, 'captured.ndjson')
  const snapshots = projection
    ? await captureSnapshot(
        async (path) =>
          writeRelationalSnapshot(
            await mysqlConfiguration(feature.database, feature.mysqlEnvPrefix),
            projection,
            path,
          ),
        join(directory, snapshotPath(key)),
        snapshot,
        join(directory, 'objects', key),
      )
    : []
  const expected = new Map(
    nativeObjectCoordinates(verified?.source).map((object) => [
      objectCoordinateKey(object),
      object,
    ]),
  )
  const coordinates = new Map(
    snapshots.map((object) => [objectCoordinateKey(object), object]),
  )
  for (const [coordinate, object] of expected) {
    coordinates.set(coordinate, {
      ...object,
      filename: object.filename ?? coordinates.get(coordinate)?.filename,
    })
  }
  const objects: ArchivedObject[] = []
  const unavailableObjects: UnavailableObject[] = []
  const localObjects = new Map(
    feature.localObjects.map((object) => [
      objectCoordinateKey(object),
      resolve(planDirectory, object.path),
    ]),
  )
  if (
    localObjects.size !== feature.localObjects.length ||
    [...localObjects.keys()].some((coordinate) => !coordinates.has(coordinate))
  ) {
    throw new TransferError(
      `Local attachments contain duplicate or unlinked coordinates for ${key}`,
    )
  }
  if (coordinates.size > 0) {
    const scopedMapping =
      process.env[
        `DOSVIT_MIGRATION_SOURCE_S3_${key.replaceAll('-', '_').toUpperCase()}_BUCKETS_JSON`
      ]
    const sourceEnvironment = scopedMapping
      ? {
          ...process.env,
          DOSVIT_MIGRATION_SOURCE_S3_BUCKETS_JSON: scopedMapping,
        }
      : process.env
    const configuredLimits = readLegacyS3Limits({
      ...sourceEnvironment,
      DOSVIT_MIGRATION_S3_MAX_OBJECT_BYTES:
        sourceEnvironment.DOSVIT_MIGRATION_S3_MAX_OBJECT_BYTES ??
        String(maximumArchiveEntryBytes),
      DOSVIT_MIGRATION_S3_OPERATION_TIMEOUT_MS:
        sourceEnvironment.DOSVIT_MIGRATION_S3_OPERATION_TIMEOUT_MS ??
        String(archiveAttachmentTimeoutMs),
    })
    const limits = {
      ...configuredLimits,
      maxObjectBytes: Math.min(
        configuredLimits.maxObjectBytes,
        maximumArchiveEntryBytes,
      ),
    }
    const legacyName =
      input.assignment?.legacyName ?? legacyApplicationNames[key]
    const useSignedS3 =
      sourceEnvironment.DOSVIT_MIGRATION_SOURCE_S3_ACCESS_KEY &&
      sourceEnvironment.DOSVIT_MIGRATION_SOURCE_S3_SECRET_KEY
    const publicReader = useSignedS3
      ? undefined
      : createPublicStorageReader(plan.municipalityKey, legacyName, limits)
    let signedReader:
      | ReturnType<typeof createRepositoryS3SourceReader>
      | undefined
    const store = await createExportAttachmentStore(
      directory,
      key,
      limits.maxObjectBytes,
      coordinates.values(),
    )
    const allowUnavailable =
      process.env.DOSVIT_TRANSFER_ALLOW_UNAVAILABLE_ATTACHMENTS === '1' &&
      projection !== undefined &&
      verified === undefined
    const downloads = await downloadAttachments(
      [...coordinates.entries()],
      publicReader ? 4 : 1,
      async ([coordinate, object]) => {
        const expectedObject = expected.get(coordinate)
        const localPath = localObjects.get(coordinate)
        return store
          .archive(
            object,
            expectedObject,
            localPath ? undefined : publicReader?.head,
            async (path) => {
              let bytes: Uint8Array | null
              if (localPath) {
                const info = await lstat(localPath)
                if (!info.isFile() || info.size > limits.maxObjectBytes)
                  throw new TransferError(`Invalid local attachment for ${key}`)
                bytes = await readFile(localPath)
              } else if (publicReader) {
                return publicReader.read(object, path)
              } else {
                signedReader ??= createRepositoryS3SourceReader(
                  readLegacySourceS3Config(
                    sourceEnvironment,
                    `${sourceEnvironment.DOSVIT_MIGRATION_SOURCE_S3_BUCKET_PREFIX ?? ''}${plan.municipalityKey}-${legacyName}`,
                  ),
                  limits,
                )
                bytes = await signedReader.read(object)
              }
              if (!bytes) return null
              await writeFile(path, bytes, { mode: 0o600, flag: 'wx' })
              return { byteSize: bytes.byteLength, sha256: sha256(bytes) }
            },
          )
          .catch((error: unknown) => {
            if (
              allowUnavailable &&
              error instanceof PublicAttachmentUnavailableError
            )
              return {
                storageArea: object.storageArea,
                objectKey: object.objectKey,
                httpStatus: error.httpStatus,
              }
            throw error
          })
      },
    )
    for (const result of downloads) {
      if ('httpStatus' in result) unavailableObjects.push(result)
      else objects.push(result)
    }
  }
  const nativeRecords =
    !projection &&
    verified &&
    nativeFeatureRecords(key, verified.source, objects)
  const data = join(directory, dataPath(key))
  await rm(data, { force: true })
  if (projection) {
    await writeSnapshotData(
      data,
      snapshot,
      feature,
      objects,
      typeof projection === 'string',
      unavailableObjects,
    )
  } else if (nativeRecords) {
    await writeFeatureData(data, feature, nativeRecords)
  }
  return {
    feature: key,
    database: feature.database,
    version: feature.version,
    native: verified !== undefined,
    snapshot: false,
    ...(projection || nativeRecords ? { data: true } : {}),
    decisions: Boolean(feature.decisionsPath),
    objects,
    ...(unavailableObjects.length ? { unavailableObjects } : {}),
  }
}

export const runMunicipalityExport = async (args: string[]): Promise<void> => {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      plan: { type: 'string' },
      output: { type: 'string' },
      help: { type: 'boolean' },
    },
  })
  if (values.help) {
    console.log(
      'Usage: bun run migration:municipality:export MUNICIPALITY_ALIAS\nAdvanced: bun run migration:municipality:export --plan PLAN.json --output NEW.tar',
    )
    return
  }
  const alias = municipalityAliasSchema.safeParse(positionals[0])
  const planPath = values.plan ? resolve(values.plan) : undefined
  if (
    planPath
      ? positionals.length !== 0 || !values.output
      : positionals.length !== 1 || !alias.success
  ) {
    throw new TransferError(
      'Specify one municipality alias. Use --help for usage',
    )
  }
  const output = resolve(values.output ?? `${alias.data}.tar`)
  if (
    await lstat(output).catch((error: unknown) => {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
        return undefined
      throw error
    })
  )
    throw new TransferError('The archive output already exists')
  const plan = planPath
    ? exportPlanSchema.safeParse(await readJson(planPath))
    : undefined
  if (plan && !plan.success)
    throw new TransferError(
      `Invalid export plan at ${plan.error.issues[0]?.path.join('.') || 'root'}`,
    )
  const discovered = alias.success
    ? await discoverMunicipalityExport(alias.data)
    : undefined
  const scope = plan?.data ?? discovered
  if (!scope)
    throw new TransferError('Municipality export scope is unavailable')
  const planDirectory = planPath ? dirname(planPath) : process.cwd()
  await withExportWorkspace(
    output,
    scope,
    planDirectory,
    async (directory, capturedAt) => {
      const core = plan?.data
        ? await captureCoreSnapshot(plan.data)
        : discovered?.core
      if (core)
        await writeFile(join(directory, corePath), JSON.stringify(core), {
          mode: 0o600,
        })
      const features: ArchivedFeature[] = []
      for (const feature of scope.features) {
        try {
          features.push(
            await resumeExportFeature(directory, feature, () =>
              archiveFeature({
                directory,
                planDirectory,
                plan: scope,
                feature,
                assignment: 'legacyName' in feature ? feature : undefined,
              }),
            ),
          )
        } catch (error) {
          if (
            error instanceof TransferError ||
            error instanceof LegacySourceCollectorError
          ) {
            throw new TransferError(
              `Export failed for ${feature.feature}. ${error.message}`,
            )
          }
          throw new TransferError(
            `Export failed for ${feature.feature}. Check its source configuration, catalog review and storage access`,
          )
        }
      }
      const manifest = await writeArchive(directory, output, {
        format: 'dosvit-municipality-transfer/v1',
        municipalityId: scope.municipalityId,
        municipalityKey: scope.municipalityKey,
        capturedAt,
        core: Boolean(core),
        features,
      })
      console.log(
        JSON.stringify(
          {
            municipality: manifest.municipalityKey,
            archive: output,
            core: manifest.core,
            features: features.map(({ feature, native, data, objects }) => ({
              feature,
              native,
              data: Boolean(data),
              attachments: objects.length,
            })),
          },
          null,
          2,
        ),
      )
    },
  )
}

if (import.meta.main)
  await runMunicipalityExport(process.argv.slice(2)).catch(failTransferCli)
