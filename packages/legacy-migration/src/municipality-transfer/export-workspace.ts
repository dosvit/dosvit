import {
  lstat,
  mkdir,
  readFile,
  rename,
  rm,
  rmdir,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { lock } from 'proper-lockfile'
import { z } from 'zod'
import { relocateFeatureAttachments } from './relocate-attachments'
import {
  type ArchivedFeature,
  archivedFeatureSchema,
  type ExportPlan,
  type FeaturePlan,
  manifestPath,
  readJson,
  sha256,
  TransferError,
} from './transfer-model'

const stateSchema = z.strictObject({
  format: z.literal('dosvit-export-work/v1'),
  scope: z.string(),
  capturedAt: z.iso.datetime(),
})

const statIfPresent = (path: string) =>
  lstat(path).catch((error: unknown) => {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return undefined
    throw error
  })

const clearLegacyLock = async (path: string): Promise<void> => {
  const previous = await statIfPresent(path)
  if (!previous || previous.isDirectory()) return
  const busy = () => new TransferError(`Export work is locked at ${path}`)
  if (!previous.isFile()) throw busy()

  const owner = await readFile(path, 'utf8').catch((error: unknown) => {
    if (
      error instanceof Error &&
      'code' in error &&
      ['ENOENT', 'EISDIR'].includes(String(error.code))
    )
      return undefined
    throw error
  })
  if (owner === undefined) return
  const pid = Number(owner.trim())
  if (
    !/^[1-9]\d*$/u.test(owner.trim()) ||
    !Number.isSafeInteger(pid) ||
    pid > 2_147_483_647
  )
    throw busy()
  let exited = false
  try {
    process.kill(pid, 0)
  } catch (error) {
    exited = error instanceof Error && 'code' in error && error.code === 'ESRCH'
  }
  if (!exited) throw busy()
  const current = await statIfPresent(path)
  if (current?.dev !== previous.dev || current.ino !== previous.ino) return
  await unlink(path).catch((error: unknown) => {
    if (
      !(
        error instanceof Error &&
        'code' in error &&
        ['ENOENT', 'EISDIR', 'EPERM'].includes(String(error.code))
      )
    )
      throw error
  })
}

export const withExportWorkspace = async (
  output: string,
  scope: Pick<ExportPlan, 'municipalityId' | 'municipalityKey' | 'features'>,
  planDirectory: string,
  run: (directory: string, capturedAt: string) => Promise<void>,
): Promise<void> => {
  const directory = join(dirname(output), `.dosvit-export-${basename(output)}`)
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const info = await lstat(directory)
  if (!info.isDirectory() || (info.mode & 0o077) !== 0)
    throw new TransferError(
      'The export working directory must be a private directory',
    )

  const lockPath = join(directory, 'export.lock')
  await clearLegacyLock(lockPath)
  const release = await lock(directory, { lockfilePath: lockPath }).catch(
    (error: unknown) => {
      if (error instanceof Error && 'code' in error && error.code === 'ELOCKED')
        throw new TransferError(`Export work is locked at ${lockPath}`)
      throw error
    },
  )
  let published = false
  try {
    if (await statIfPresent(output))
      throw new TransferError('The archive output already exists')
    const statePath = join(directory, 'state.json')
    const fingerprint = sha256(
      JSON.stringify([
        scope.municipalityId,
        scope.municipalityKey,
        scope.features,
        planDirectory,
      ]),
    )
    let capturedAt = new Date().toISOString()
    if (await statIfPresent(statePath)) {
      const state = stateSchema.safeParse(await readJson(statePath))
      if (!state.success || state.data.scope !== fingerprint)
        throw new TransferError(
          'The saved export has a different source scope. Use a new archive output path',
        )
      capturedAt = state.data.capturedAt
    } else {
      const pendingState = `${statePath}.tmp`
      await rm(pendingState, { force: true })
      await writeFile(
        pendingState,
        JSON.stringify({
          format: 'dosvit-export-work/v1',
          scope: fingerprint,
          capturedAt,
        }),
        { mode: 0o600, flag: 'wx' },
      )
      await rename(pendingState, statePath)
    }
    for (const generated of [manifestPath, 'municipality.tar'])
      await rm(join(directory, generated), { force: true })
    try {
      await run(directory, capturedAt)
      published = true
    } catch (error) {
      const message =
        error instanceof TransferError
          ? error.message
          : 'Could not finish the municipality export'
      throw new TransferError(
        `${message}\nProgress kept at ${directory}. Rerun the same export command to resume.`,
        { cause: error },
      )
    }
  } finally {
    await release()
    if (published) await rm(directory, { recursive: true })
  }
}

export const resumeExportFeature = async (
  directory: string,
  feature: FeaturePlan,
  capture: () => Promise<ArchivedFeature>,
): Promise<ArchivedFeature> => {
  const key = feature.feature
  const checkpoint = join(directory, `${key}.complete.json`)
  const pending = `${checkpoint}.tmp`
  await rm(pending, { force: true })
  let result: ArchivedFeature
  if (await statIfPresent(checkpoint)) {
    const saved = archivedFeatureSchema.safeParse(await readJson(checkpoint))
    if (
      !saved.success ||
      saved.data.feature !== key ||
      saved.data.database !== feature.database ||
      saved.data.version !== feature.version
    )
      throw new TransferError(`Saved export metadata is invalid for ${key}`)
    result = await relocateFeatureAttachments(directory, saved.data)
    if (result === saved.data) return result
  } else {
    result = await capture()
  }
  await writeFile(pending, JSON.stringify(result), { mode: 0o600, flag: 'wx' })
  await rename(pending, checkpoint)
  await rm(join(directory, 'objects', key), { recursive: true, force: true })
  await rmdir(join(directory, 'objects')).catch((error: unknown) => {
    if (
      !(
        error instanceof Error &&
        'code' in error &&
        ['ENOENT', 'ENOTEMPTY'].includes(String(error.code))
      )
    )
      throw error
  })
  for (const obsolete of [
    'downloads',
    'previous-downloads',
    '.previous-attachments',
    '.in-progress',
  ])
    await rm(join(directory, 'features', key, obsolete), {
      recursive: true,
      force: true,
    })
  return result
}
