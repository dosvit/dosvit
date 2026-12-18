import { link, lstat, mkdir, rename, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { z } from 'zod'
import { archiveObjectPath, attachmentDirectory } from './archive-object-paths'
import { writeFeatureData } from './feature-data'
import {
  type ArchivedFeature,
  dataPath,
  readJson,
  TransferError,
} from './transfer-model'

const featureDataSchema = z.object({
  records: z.record(z.string(), z.array(z.unknown())),
})

export const relocateFeatureAttachments = async (
  directory: string,
  feature: ArchivedFeature,
): Promise<ArchivedFeature> => {
  const targetDirectory = attachmentDirectory(feature.feature)
  const moved = new Map<string, string>()
  const objects = feature.objects.map((object) => {
    const path = archiveObjectPath(feature.feature, object)
    if (!path.startsWith(`objects/${feature.feature}/`)) return object
    const archivePath = `${targetDirectory}/${basename(path)}`
    moved.set(path, archivePath)
    return { ...object, archivePath }
  })
  if (!moved.size) return feature

  await mkdir(join(directory, targetDirectory), {
    recursive: true,
    mode: 0o700,
  })
  for (const [previous, next] of moved) {
    const source = join(directory, previous)
    const target = join(directory, next)
    try {
      await link(source, target)
    } catch (error) {
      if (
        !(error instanceof Error && 'code' in error && error.code === 'EEXIST')
      )
        throw error
      const before = await lstat(source)
      const after = await lstat(target)
      if (
        !before.isFile() ||
        before.dev !== after.dev ||
        before.ino !== after.ino
      )
        throw new TransferError(
          `Saved attachment path conflicts for ${feature.feature}`,
        )
    }
  }

  if (feature.data) {
    const path = join(directory, dataPath(feature.feature))
    const { records } = featureDataSchema.parse(await readJson(path))
    let changed = false
    const visit = (value: unknown): void => {
      if (!value || typeof value !== 'object') return
      const entry = value as Record<string, unknown>
      const previous = entry.archivePath
      if (typeof previous === 'string') {
        const next = moved.get(previous)
        if (next) {
          entry.archivePath = next
          if (entry.path === `../../${previous}`)
            entry.path = `attachments/${basename(next)}`
          changed = true
        }
      }
      for (const child of Object.values(entry)) visit(child)
    }
    visit(records)
    if (changed) {
      const pending = `${path}.relocating`
      await rm(pending, { force: true })
      await writeFeatureData(pending, feature, records)
      await rename(pending, path)
    }
  }
  return { ...feature, objects }
}
