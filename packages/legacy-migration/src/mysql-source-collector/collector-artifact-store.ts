import { Buffer } from 'node:buffer'
import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { type FileHandle, link, lstat, open, unlink } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join } from 'node:path'
import {
  decryptCollectorArtifactBytes,
  type EncryptCollectorArtifactInput,
  type EncryptedCollectorArtifact,
  encryptCollectorArtifact,
  maximumEncryptedCollectorArtifactBytes,
  parseEncryptedCollectorArtifact,
} from './collector-artifact-envelope'
import { LegacySourceCollectorError } from './collector-error'

const filesystemErrorCode = (error: unknown): string | null => {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null
  }
  return typeof error.code === 'string' ? error.code : null
}

const assertAbsolutePath = (path: string, kind: 'key' | 'output'): void => {
  if (isAbsolute(path)) return
  throw new LegacySourceCollectorError(
    kind === 'key'
      ? 'MYSQL_COLLECTOR_ENCRYPTION_KEY_PATH_INVALID'
      : 'MYSQL_COLLECTOR_OUTPUT_PATH_INVALID',
    kind === 'key'
      ? 'Collector encryption key path must be absolute'
      : 'Collector output path must be absolute',
  )
}

const assertDirectOutputDirectory = async (
  outputPath: string,
): Promise<void> => {
  try {
    const details = await lstat(dirname(outputPath))
    const expectedUid = process.getuid?.()
    if (
      !details.isDirectory() ||
      details.isSymbolicLink() ||
      (details.mode & 0o777) !== 0o700 ||
      (expectedUid !== undefined && details.uid !== expectedUid)
    ) {
      throw new Error('output parent is not a direct directory')
    }
  } catch {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_OUTPUT_DIRECTORY_INVALID',
      'Collector output directory must be an owner-only direct directory',
    )
  }
}

export const loadCollectorEncryptionKey = async (
  keyPath: string,
): Promise<Buffer> => {
  assertAbsolutePath(keyPath, 'key')
  let handle: FileHandle | undefined
  try {
    handle = await open(keyPath, constants.O_RDONLY | constants.O_NOFOLLOW)
    const details = await handle.stat()
    const permissionBits = details.mode & 0o777
    const expectedUid = process.getuid?.()
    if (
      !details.isFile() ||
      details.size !== 32 ||
      details.nlink !== 1 ||
      (expectedUid !== undefined && details.uid !== expectedUid) ||
      (permissionBits !== 0o400 && permissionBits !== 0o600)
    ) {
      throw new Error('key is not a private 32-byte regular file')
    }
    const key = await handle.readFile()
    if (key.byteLength !== 32) {
      key.fill(0)
      throw new Error('key changed while being read')
    }
    return key
  } catch {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_ENCRYPTION_KEY_INVALID',
      'Collector encryption key must be a private 32-byte regular file',
    )
  } finally {
    await handle?.close().catch(() => undefined)
  }
}

const assertOutputDoesNotExist = async (outputPath: string): Promise<void> => {
  try {
    await lstat(outputPath)
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_OUTPUT_EXISTS',
      'Collector output already exists and will not be replaced',
    )
  } catch (error) {
    if (filesystemErrorCode(error) === 'ENOENT') return
    if (error instanceof LegacySourceCollectorError) throw error
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_OUTPUT_PATH_INVALID',
      'Collector output path could not be inspected safely',
    )
  }
}

export const preflightEncryptedCollectorArtifactOutput = async (input: {
  readonly outputPath: string
  readonly keyPath: string
}): Promise<void> => {
  assertAbsolutePath(input.outputPath, 'output')
  await assertDirectOutputDirectory(input.outputPath)
  await assertOutputDoesNotExist(input.outputPath)
  const key = await loadCollectorEncryptionKey(input.keyPath)
  key.fill(0)
}

const writeEncryptedArtifactAtomically = async (
  outputPath: string,
  artifact: EncryptedCollectorArtifact,
): Promise<void> => {
  const temporaryPath = join(
    dirname(outputPath),
    `.${basename(outputPath)}.${process.pid}.${randomUUID()}.tmp`,
  )
  const contents = `${JSON.stringify(artifact)}\n`
  assertEncryptedCollectorArtifactSerializedSize(
    Buffer.byteLength(contents, 'utf8'),
  )
  let temporaryCreated = false
  let operationError: unknown = null
  try {
    const handle = await open(temporaryPath, 'wx', 0o600)
    temporaryCreated = true
    try {
      await handle.writeFile(contents, 'utf8')
      await handle.chmod(0o600)
      await handle.sync()
    } finally {
      await handle.close()
    }
    // Publishing by hard link is atomic and cannot replace an existing path.
    await link(temporaryPath, outputPath)
  } catch (error) {
    operationError = error
  } finally {
    if (temporaryCreated) {
      try {
        await unlink(temporaryPath)
      } catch (error) {
        if (filesystemErrorCode(error) !== 'ENOENT') {
          operationError = error
        }
      }
    }
    try {
      const directoryHandle = await open(dirname(outputPath), 'r')
      try {
        await directoryHandle.sync()
      } finally {
        await directoryHandle.close()
      }
    } catch (error) {
      operationError ??= error
    }
  }

  if (operationError !== null) {
    throw new LegacySourceCollectorError(
      filesystemErrorCode(operationError) === 'EEXIST'
        ? 'MYSQL_COLLECTOR_OUTPUT_EXISTS'
        : 'MYSQL_COLLECTOR_OUTPUT_WRITE_FAILED',
      filesystemErrorCode(operationError) === 'EEXIST'
        ? 'Collector output already exists and will not be replaced'
        : 'Collector encrypted output could not be written atomically',
    )
  }
}

export type CollectorArtifactReceipt = {
  readonly artifactId: string
  readonly metadataChecksum: string
  readonly ciphertextSha256: string
  readonly artifactChecksum: string
  readonly deleteAfter: string
}

export const assertEncryptedCollectorArtifactSerializedSize = (
  serializedByteLength: number,
): void => {
  if (
    !Number.isSafeInteger(serializedByteLength) ||
    serializedByteLength <= 0 ||
    serializedByteLength > maximumEncryptedCollectorArtifactBytes
  ) {
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_ARTIFACT_TOO_LARGE',
      'Collector encrypted output exceeds the readable artifact boundary',
    )
  }
}

export const writeEncryptedCollectorArtifact = async (
  input: EncryptCollectorArtifactInput & {
    readonly outputPath: string
    readonly keyPath: string
  },
): Promise<CollectorArtifactReceipt> => {
  await preflightEncryptedCollectorArtifactOutput(input)
  const key = await loadCollectorEncryptionKey(input.keyPath)
  let artifact: EncryptedCollectorArtifact
  try {
    artifact = encryptCollectorArtifact(input, key)
  } finally {
    key.fill(0)
  }
  await writeEncryptedArtifactAtomically(input.outputPath, artifact)
  return {
    artifactId: artifact.metadata.artifactId,
    metadataChecksum: artifact.metadataChecksum,
    ciphertextSha256: artifact.ciphertextSha256,
    artifactChecksum: artifact.artifactChecksum,
    deleteAfter: artifact.metadata.deletionSchedule.deleteAfter,
  }
}

export type CollectorArtifactFileIdentity = {
  readonly device: bigint
  readonly inode: bigint
  readonly size: bigint
  readonly modificationTimeNanoseconds: bigint
  readonly linkCount: bigint
  readonly serializedSha256: string
}

export type StoredEncryptedCollectorArtifact = {
  readonly artifact: EncryptedCollectorArtifact
  readonly identity: CollectorArtifactFileIdentity
}

export const readStoredEncryptedCollectorArtifact = async (
  artifactPath: string,
): Promise<StoredEncryptedCollectorArtifact> => {
  assertAbsolutePath(artifactPath, 'output')
  await assertDirectOutputDirectory(artifactPath)
  let handle: FileHandle | undefined
  try {
    handle = await open(artifactPath, constants.O_RDONLY | constants.O_NOFOLLOW)
    const details = await handle.stat({ bigint: true })
    const permissionBits = details.mode & 0o777n
    if (
      !details.isFile() ||
      details.size > BigInt(maximumEncryptedCollectorArtifactBytes) ||
      details.nlink !== 1n ||
      (permissionBits !== 0o400n && permissionBits !== 0o600n)
    ) {
      throw new Error('artifact is not a bounded private regular file')
    }
    const raw = await handle.readFile('utf8')
    const artifact = parseEncryptedCollectorArtifact(JSON.parse(raw) as unknown)
    return {
      artifact,
      identity: {
        device: details.dev,
        inode: details.ino,
        size: details.size,
        modificationTimeNanoseconds: details.mtimeNs,
        linkCount: details.nlink,
        serializedSha256: createHash('sha256').update(raw).digest('hex'),
      },
    }
  } catch (error) {
    if (error instanceof LegacySourceCollectorError) throw error
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_ARTIFACT_INVALID',
      'Collector artifact is not a readable strict private encrypted file',
    )
  } finally {
    await handle?.close().catch(() => undefined)
  }
}

export const authenticateStoredCollectorArtifact = async (input: {
  readonly artifactPath: string
  readonly keyPath: string
}): Promise<StoredEncryptedCollectorArtifact> => {
  const stored = await readStoredEncryptedCollectorArtifact(input.artifactPath)
  const key = await loadCollectorEncryptionKey(input.keyPath)
  let plaintext: Buffer | null = null
  try {
    plaintext = decryptCollectorArtifactBytes(stored.artifact, key)
    return stored
  } finally {
    plaintext?.fill(0)
    key.fill(0)
  }
}

export const decryptStoredCollectorArtifactContent = async (input: {
  readonly artifactPath: string
  readonly keyPath: string
}): Promise<string> => {
  const stored = await readStoredEncryptedCollectorArtifact(input.artifactPath)
  const key = await loadCollectorEncryptionKey(input.keyPath)
  let plaintext: Buffer | null = null
  try {
    plaintext = decryptCollectorArtifactBytes(stored.artifact, key)
    return new TextDecoder('utf-8', { fatal: true }).decode(plaintext)
  } catch (error) {
    if (error instanceof LegacySourceCollectorError) throw error
    throw new LegacySourceCollectorError(
      'MYSQL_COLLECTOR_ARTIFACT_CONTENT_INVALID',
      'Collector artifact plaintext is not valid UTF-8',
    )
  } finally {
    plaintext?.fill(0)
    key.fill(0)
  }
}

export const collectorArtifactHandleStillIdentifies = async (
  handle: FileHandle,
  identity: CollectorArtifactFileIdentity,
): Promise<boolean> => {
  try {
    const details = await handle.stat({ bigint: true })
    if (
      !(
        details.isFile() &&
        details.dev === identity.device &&
        details.ino === identity.inode &&
        details.size === identity.size &&
        details.mtimeNs === identity.modificationTimeNanoseconds &&
        details.nlink === 1n &&
        details.nlink === identity.linkCount
      )
    ) {
      return false
    }
    const serialized = await handle.readFile()
    return (
      createHash('sha256').update(serialized).digest('hex') ===
      identity.serializedSha256
    )
  } catch {
    return false
  }
}
