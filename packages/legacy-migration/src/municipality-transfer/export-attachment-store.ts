import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import {
  link,
  lstat,
  mkdir,
  readdir,
  rename,
  rm,
  rmdir,
  unlink,
} from 'node:fs/promises'
import { basename, join } from 'node:path'
import {
  archivePathKey,
  attachmentDirectory,
  createArchiveObjectNamer,
} from './archive-object-paths'
import {
  type ArchivedObject,
  type NamedSourceObject,
  type ObjectCoordinate,
  objectCoordinateKey,
  sha256,
  TransferError,
} from './transfer-model'

type Digest = Pick<ArchivedObject, 'sha256' | 'byteSize'>
type SourceHead = (
  coordinate: ObjectCoordinate,
) => Promise<{ md5: string; byteSize: number } | undefined>
type SavedFile = Digest & { path: string; md5?: string }
type Download = (path: string) => Promise<Digest | null>

export const downloadAttachments = async <Entry, Result>(
  entries: readonly Entry[],
  workers: number,
  archive: (entry: Entry) => Promise<Result>,
): Promise<Result[]> => {
  const results = new Array<Result>(entries.length)
  const queue = entries.entries()
  let stopped = false
  const tasks = Array.from(
    { length: Math.min(entries.length, workers) },
    async () => {
      while (!stopped) {
        const next = queue.next()
        if (next.done) return
        const [index, entry] = next.value
        try {
          results[index] = await archive(entry)
        } catch (error) {
          stopped = true
          throw error
        }
      }
    },
  )
  // Keep the workspace locked until the remaining in-flight writes finish.
  const outcomes = await Promise.allSettled(tasks)
  const failure = outcomes.find((outcome) => outcome.status === 'rejected')
  if (failure) throw failure.reason
  return results
}

const ifPresent = async <Value>(
  action: Promise<Value>,
): Promise<Value | undefined> =>
  action.catch((error: unknown) => {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return undefined
    throw error
  })

const describeFile = async (
  path: string,
  withMd5 = false,
): Promise<SavedFile | undefined> => {
  const info = await ifPresent(lstat(path))
  if (!info?.isFile()) return undefined
  const hash = createHash('sha256')
  const md5 = withMd5 ? createHash('md5') : undefined
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk)
    md5?.update(chunk)
  }
  return {
    path,
    byteSize: info.size,
    sha256: hash.digest('hex'),
    ...(md5 ? { md5: md5.digest('hex') } : {}),
  }
}

export const createExportAttachmentStore = async (
  directory: string,
  feature: string,
  maximumBytes: number,
  objects: Iterable<NamedSourceObject>,
) => {
  const featureDirectory = join(directory, 'features', feature)
  const cache = join(directory, attachmentDirectory(feature))
  const pendingDirectory = join(featureDirectory, '.in-progress')
  const legacyCache = join(featureDirectory, 'downloads')
  const saved = join(featureDirectory, '.previous-attachments')
  const output = join(directory, 'objects', feature)
  const legacy = await ifPresent(lstat(legacyCache))
  if (!(await ifPresent(lstat(saved)))) {
    await ifPresent(rename(join(featureDirectory, 'previous-downloads'), saved))
  }
  if (!legacy && !(await ifPresent(lstat(cache)))) {
    await ifPresent(rename(output, saved))
  }
  await mkdir(cache, { recursive: true, mode: 0o700 })

  const nameCacheEntry = createArchiveObjectNamer(feature)
  const cachePaths = new Map<string, string>()
  for (const object of objects) {
    const key = objectCoordinateKey(object)
    // Assign names in snapshot order, even when a later file finishes first.
    const filename = basename(nameCacheEntry(object, key))
    cachePaths.set(key, join(cache, filename))
  }
  if (legacy) {
    const entries = new Set(await readdir(legacyCache))
    for (const [key, path] of cachePaths) {
      const previousName = sha256(key)
      if (entries.has(previousName)) {
        const previous = join(legacyCache, previousName)
        try {
          await link(previous, path)
        } catch (error) {
          if (
            !(
              error instanceof Error &&
              'code' in error &&
              error.code === 'EEXIST'
            )
          )
            throw error
          const before = await lstat(previous)
          const after = await lstat(path)
          if (
            !before.isFile() ||
            before.dev !== after.dev ||
            before.ino !== after.ino
          )
            throw new TransferError(
              `A saved attachment conflicts with ${basename(path)}`,
            )
        }
        await unlink(previous)
        entries.delete(previousName)
      }
      const partialName = `${previousName}.partial`
      if (entries.has(partialName)) {
        await unlink(join(legacyCache, partialName))
        entries.delete(partialName)
      }
    }
    if (entries.size === 0) {
      await rm(output, { recursive: true, force: true })
      await rmdir(legacyCache)
    }
  }

  const previousFiles = (await ifPresent(readdir(saved))) ?? []
  const previousNames = new Set(previousFiles.map(archivePathKey))
  let review: Promise<SavedFile[]> | undefined
  const verifiedPrevious = new Set<string>()
  const cachePath = (object: ObjectCoordinate) => {
    const path = cachePaths.get(objectCoordinateKey(object))
    if (!path)
      throw new TransferError(
        'Attachment is absent from the captured inventory',
      )
    return path
  }

  const recover = async (
    object: NamedSourceObject,
    expected?: Digest,
    head?: SourceHead,
  ): Promise<boolean> => {
    if (await ifPresent(lstat(cachePath(object)))) return true
    if (verifiedPrevious.size === previousFiles.length || (!head && !expected))
      return false
    const baseName = basename(createArchiveObjectNamer(feature)(object, ''))
    if (!previousNames.has(archivePathKey(baseName))) return false
    const metadata = expected ?? (await head?.(object))
    if (!metadata || metadata.byteSize > maximumBytes) return false
    review ??= (async () => {
      const files: SavedFile[] = []
      for (const name of previousFiles) {
        const file = await describeFile(join(saved, name), true)
        if (file) files.push(file)
      }
      return files
    })()
    const previous = (await review).find(
      (file) =>
        file.byteSize === metadata.byteSize &&
        ('sha256' in metadata
          ? file.sha256 === metadata.sha256
          : file.md5 === metadata.md5),
    )
    if (!previous) return false
    try {
      await link(previous.path, cachePath(object))
    } catch (error) {
      if (
        !(error instanceof Error && 'code' in error && error.code === 'EEXIST')
      )
        throw error
    }
    verifiedPrevious.add(previous.path)
    return true
  }

  return {
    archive: async (
      object: NamedSourceObject,
      expected: Digest | undefined,
      head: SourceHead | undefined,
      download: Download,
    ): Promise<ArchivedObject> => {
      const path = cachePath(object)
      await recover(object, expected, head)
      let asset: Digest | null | undefined = await describeFile(path)
      if (!asset) {
        await mkdir(pendingDirectory, { recursive: true, mode: 0o700 })
        const pending = join(pendingDirectory, basename(path))
        await rm(pending, { force: true })
        try {
          asset = await download(pending)
          if (!asset)
            throw new TransferError(
              `Attachment is missing from legacy storage for ${feature} ${JSON.stringify(object.objectKey)}`,
            )
          if (
            expected &&
            (asset.sha256 !== expected.sha256 ||
              asset.byteSize !== expected.byteSize)
          )
            throw new TransferError(
              `Attachment differs from its reviewed source for ${feature} ${JSON.stringify(object.objectKey)}`,
            )
          await rename(pending, path)
        } finally {
          await rm(pending, { force: true })
        }
      }
      if (asset.byteSize > maximumBytes)
        throw new TransferError(
          `Saved attachment is ${asset.byteSize} bytes and exceeds the ${maximumBytes}-byte limit`,
        )
      if (
        expected &&
        (asset.sha256 !== expected.sha256 ||
          asset.byteSize !== expected.byteSize)
      )
        throw new TransferError(
          `Saved attachment differs from its reviewed source for ${feature} ${JSON.stringify(object.objectKey)}`,
        )
      const archivePath = `${attachmentDirectory(feature)}/${basename(path)}`
      return {
        storageArea: object.storageArea,
        objectKey: object.objectKey,
        byteSize: asset.byteSize,
        sha256: asset.sha256,
        archivePath,
      }
    },
  }
}
