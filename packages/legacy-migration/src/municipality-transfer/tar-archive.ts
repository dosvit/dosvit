import { createHash } from 'node:crypto'
import { createReadStream, type Stats } from 'node:fs'
import { chmod, link, lstat, open, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import * as tar from 'tar'
import {
  archiveObjectPath,
  archivePathKey,
  isArchiveObjectMember,
} from './archive-object-paths'
import {
  type ArchiveManifest,
  archiveManifestSchema,
  corePath,
  dataPath,
  decisionsPath,
  manifestPath,
  maximumArchiveEntryBytes,
  nativePath,
  objectCoordinateKey,
  readJson,
  snapshotPath,
  TransferError,
} from './transfer-model'

const maximumFiles = 100_000
export const maximumTarBytes = 32 * 1024 ** 3
const entryName =
  /^(?:manifest\.json|core\.json|features\/[a-z][a-z0-9-]*\/(?:source\.json|data\.json|snapshot\.ndjson|decisions\.json))$/u

// Reuse a bounded read buffer, including at EOF on Bun. Callers must
// consume each chunk before advancing the iterator.
export async function* archiveMemberChunks(path: string, size = 64 * 1024) {
  const handle = await open(path, 'r')
  try {
    const buffer = Buffer.allocUnsafe(size)
    let offset = 0
    while (true) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, offset)
      if (!bytesRead) return
      yield buffer.subarray(0, bytesRead)
      offset += bytesRead
    }
  } finally {
    await handle.close()
  }
}

const entryDigest = async (directory: string, path: string, stats?: Stats) => {
  const fullPath = join(directory, path)
  const info = stats ?? (await lstat(fullPath))
  if (!info.isFile() || info.size > maximumArchiveEntryBytes) {
    throw new TransferError(
      'Archive member is invalid or exceeds the entry limit',
    )
  }
  const hash = createHash('sha256')
  for await (const chunk of archiveMemberChunks(
    fullPath,
    Math.max(1, Math.min(info.size, 256 * 1024)),
  ))
    hash.update(chunk)
  return { path, byteSize: info.size, sha256: hash.digest('hex') }
}

const payloadPaths = (manifest: Omit<ArchiveManifest, 'files'>): string[] => {
  const features = new Set<string>()
  const paths = new Set<string>(manifest.core ? [corePath] : [])
  for (const entry of manifest.features) {
    if (
      features.has(entry.feature) ||
      !(entry.native || entry.snapshot || entry.data)
    ) {
      throw new TransferError(
        'Archive manifest contains a missing or duplicate feature',
      )
    }
    features.add(entry.feature)
    if (entry.native) paths.add(nativePath(entry.feature))
    if (entry.data) paths.add(dataPath(entry.feature))
    if (entry.snapshot) paths.add(snapshotPath(entry.feature))
    if (entry.decisions) paths.add(decisionsPath(entry.feature))
    const coordinates = new Set<string>()
    for (const object of entry.objects) {
      const key = objectCoordinateKey(object)
      if (coordinates.has(key))
        throw new TransferError('Archive repeats an attachment coordinate')
      coordinates.add(key)
      paths.add(archiveObjectPath(entry.feature, object))
    }
    for (const object of entry.unavailableObjects ?? []) {
      const key = objectCoordinateKey(object)
      if (!entry.data || coordinates.has(key)) {
        throw new TransferError('Archive has an invalid unavailable attachment')
      }
      coordinates.add(key)
    }
  }
  if (!paths.size || paths.size >= maximumFiles) {
    throw new TransferError(
      'Archive entry count is outside the supported range',
    )
  }
  return [...paths].sort()
}

const verifyObjectInventory = (
  manifest: ArchiveManifest,
  files: ReadonlyMap<string, ArchiveManifest['files'][number]>,
): void => {
  for (const feature of manifest.features) {
    for (const object of feature.objects) {
      const file = files.get(archiveObjectPath(feature.feature, object))
      if (file?.sha256 !== object.sha256 || file.byteSize !== object.byteSize) {
        throw new TransferError(
          'Archive attachment checksum or size differs from its manifest',
        )
      }
    }
  }
}

export const writeArchive = async (
  directory: string,
  output: string,
  metadata: Omit<ArchiveManifest, 'files'>,
): Promise<ArchiveManifest> => {
  const paths = payloadPaths(metadata)
  const files: ArchiveManifest['files'] = []
  const statCache = new Map<string, Stats>()
  let totalBytes = 0
  for (const path of paths) {
    const absolute = resolve(directory, path)
    const info = await lstat(absolute)
    const entry = await entryDigest(directory, path, info)
    // Resumed attachments may share an inode. Store each archive path as a regular file.
    info.nlink = 1
    statCache.set(absolute, info)
    totalBytes += entry.byteSize
    if (totalBytes > maximumTarBytes)
      throw new TransferError('Municipality archive exceeds the byte limit')
    files.push(entry)
  }
  const manifest = archiveManifestSchema.parse({ ...metadata, files })
  verifyObjectInventory(
    manifest,
    new Map(files.map((entry) => [entry.path, entry])),
  )
  await writeFile(
    join(directory, manifestPath),
    JSON.stringify(manifest, null, 2),
    { mode: 0o600, flag: 'wx' },
  )
  const temporaryTar = join(directory, 'municipality.tar')
  await tar.create(
    {
      file: temporaryTar,
      cwd: directory,
      portable: true,
      noMtime: true,
      strict: true,
      mode: 0o600,
      statCache,
    },
    [manifestPath, ...paths],
  )
  await chmod(temporaryTar, 0o600)
  if ((await stat(temporaryTar)).size > maximumTarBytes) {
    throw new TransferError('Municipality archive exceeds the byte limit')
  }
  const file = await open(temporaryTar, 'r')
  try {
    await file.sync()
  } finally {
    await file.close()
  }
  try {
    await link(temporaryTar, output)
  } catch {
    throw new TransferError(
      'Could not publish the archive. The output path must be new and writable',
    )
  }
  return manifest
}

export const readArchive = async (
  directory: string,
  archive: string,
): Promise<ArchiveManifest> => {
  const info = await lstat(archive)
  if (!info.isFile() || info.size > maximumTarBytes) {
    throw new TransferError(
      'Archive must be a regular file within the archive byte limit',
    )
  }
  const seen = new Set<string>()
  const seenPathKeys = new Set<string>()
  let totalBytes = 0
  let rejected = false
  const unpack = tar.extract({
    cwd: directory,
    strict: true,
    maxMetaEntrySize: 8192,
    filter: (path, entry) => {
      const key = archivePathKey(path)
      if (
        !('type' in entry) ||
        entry.type !== 'File' ||
        !(entryName.test(path) || isArchiveObjectMember(path)) ||
        seenPathKeys.has(key) ||
        seen.size >= maximumFiles ||
        entry.size > maximumArchiveEntryBytes
      ) {
        rejected = true
        return false
      }
      totalBytes += entry.size
      if (totalBytes > maximumTarBytes) {
        rejected = true
        return false
      }
      seen.add(path)
      seenPathKeys.add(key)
      return true
    },
  })
  // Stop feeding the parser at the TAR end marker. Otherwise a padded or
  // corrupt upload can make the parser retain the entire trailing payload.
  const input = createReadStream(archive, { highWaterMark: 256 * 1024 })
  try {
    await new Promise<void>((resolve, reject) => {
      input.once('error', reject)
      unpack.once('error', reject)
      unpack.once('close', resolve)
      unpack.once('eof', () => {
        if (input.bytesRead < info.size) {
          rejected = true
          input.unpipe(unpack)
          input.destroy()
          queueMicrotask(() => unpack.end())
        }
      })
      input.pipe(unpack)
    })
  } finally {
    input.destroy()
  }
  if (rejected || !seen.delete(manifestPath))
    throw new TransferError(
      'Archive contains an unsafe, duplicate, or missing member',
    )
  const manifest = archiveManifestSchema.parse(
    await readJson(join(directory, manifestPath)),
  )
  const paths = payloadPaths(manifest)
  const declared = new Map(manifest.files.map((entry) => [entry.path, entry]))
  if (
    paths.length !== seen.size ||
    declared.size !== manifest.files.length ||
    paths.length !== declared.size
  ) {
    throw new TransferError('Archive file inventory differs from its manifest')
  }
  for (const path of paths) {
    const expected = declared.get(path)
    if (!expected || !seen.has(path))
      throw new TransferError(
        'Archive file inventory differs from its manifest',
      )
    const actual = await entryDigest(directory, path)
    if (
      actual.sha256 !== expected.sha256 ||
      actual.byteSize !== expected.byteSize
    ) {
      throw new TransferError(
        'Archive member checksum or size differs from its manifest',
      )
    }
  }
  verifyObjectInventory(manifest, declared)
  return manifest
}
