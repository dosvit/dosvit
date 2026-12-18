import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { link, open, realpath, stat, unlink } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'

import { checksumJson } from './canonical-json'
import type { JsonValue } from './migration-model'
import {
  MunicipalityFreshTargetOperatorError,
  type MunicipalityFreshTargetOperatorReceiptStage,
  type MunicipalityFreshTargetOperatorReceiptStore,
} from './municipality-blue-green-operator'

const maximumReceiptBytes = 64 * 1024 * 1024
const receiptNames: Record<
  MunicipalityFreshTargetOperatorReceiptStage,
  string
> = {
  inspection: 'inspection.json',
  admission: 'lease-admission.json',
  completion: 'completion.json',
  'import-seal': 'import-role-seal.json',
  activation: 'activation.json',
}

const checksum = (value: unknown): string => checksumJson(value as JsonValue)

const isNodeError = (error: unknown, code: string): boolean =>
  error instanceof Error &&
  'code' in error &&
  (error as NodeJS.ErrnoException).code === code

const failArtifact = (): never => {
  throw new MunicipalityFreshTargetOperatorError(
    'OPERATOR_ARTIFACT_INVALID',
    'Municipality operator receipt storage is not an owner-only artifact directory',
  )
}

const assertDirectory = async (directory: string): Promise<string> => {
  if (!isAbsolute(directory)) return failArtifact()
  let resolved: string
  try {
    resolved = await realpath(directory)
    const metadata = await stat(resolved)
    const expectedUid = process.getuid?.()
    if (
      !metadata.isDirectory() ||
      (metadata.mode & 0o777) !== 0o700 ||
      (expectedUid !== undefined && metadata.uid !== expectedUid)
    ) {
      return failArtifact()
    }
  } catch {
    return failArtifact()
  }
  return resolved
}

const readReceipt = async (path: string): Promise<unknown | null> => {
  let handle: Awaited<ReturnType<typeof open>> | undefined
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    const metadata = await handle.stat()
    const expectedUid = process.getuid?.()
    if (
      !metadata.isFile() ||
      metadata.size < 1 ||
      metadata.size > maximumReceiptBytes ||
      metadata.nlink !== 1 ||
      (metadata.mode & 0o777) !== 0o600 ||
      (expectedUid !== undefined && metadata.uid !== expectedUid)
    ) {
      return failArtifact()
    }
    return JSON.parse((await handle.readFile()).toString('utf8')) as unknown
  } catch (error) {
    if (isNodeError(error, 'ENOENT')) return null
    if (error instanceof MunicipalityFreshTargetOperatorError) throw error
    return failArtifact()
  } finally {
    await handle?.close().catch(() => undefined)
  }
}

const syncDirectory = async (directory: string): Promise<void> => {
  const handle = await open(directory, constants.O_RDONLY)
  try {
    await handle.sync()
  } finally {
    await handle.close()
  }
}

/**
 * Persists each phase as one create-only, fsynced, owner-only JSON artifact.
 * A hard link publishes complete bytes atomically; a conflicting replay never
 * overwrites prior evidence.
 */
export const createFileMunicipalityFreshTargetOperatorReceiptStore = async (
  configuredDirectory: string,
): Promise<MunicipalityFreshTargetOperatorReceiptStore> => {
  const directory = await assertDirectory(configuredDirectory)
  const pathFor = (stage: MunicipalityFreshTargetOperatorReceiptStage) =>
    join(directory, receiptNames[stage])

  return {
    read: (stage) => readReceipt(pathFor(stage)),
    create: async (stage, receipt) => {
      const finalPath = pathFor(stage)
      const temporaryPath = join(
        directory,
        `.${receiptNames[stage]}.${randomUUID()}.tmp`,
      )
      let handle: Awaited<ReturnType<typeof open>> | undefined
      try {
        const bytes = Buffer.from(`${JSON.stringify(receipt)}\n`, 'utf8')
        if (bytes.byteLength < 2 || bytes.byteLength > maximumReceiptBytes) {
          return failArtifact()
        }
        handle = await open(
          temporaryPath,
          constants.O_CREAT |
            constants.O_EXCL |
            constants.O_WRONLY |
            constants.O_NOFOLLOW,
          0o600,
        )
        await handle.writeFile(bytes)
        await handle.sync()
        await handle.close()
        handle = undefined
        try {
          await link(temporaryPath, finalPath)
          await syncDirectory(directory)
          return 'created'
        } catch (error) {
          if (!isNodeError(error, 'EEXIST')) throw error
          const existing = await readReceipt(finalPath)
          if (existing === null || checksum(existing) !== checksum(receipt)) {
            throw new MunicipalityFreshTargetOperatorError(
              'OPERATOR_RECEIPT_CONFLICT',
              `Municipality operator ${stage} receipt already contains another operation`,
            )
          }
          return 'unchanged'
        }
      } catch (error) {
        if (error instanceof MunicipalityFreshTargetOperatorError) throw error
        return failArtifact()
      } finally {
        await handle?.close().catch(() => undefined)
        await unlink(temporaryPath).catch(() => undefined)
      }
    },
  }
}
