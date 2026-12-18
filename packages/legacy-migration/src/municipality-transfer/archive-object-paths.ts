import { extname } from 'node:path'
import {
  type ArchivedObject,
  type NamedSourceObject,
  TransferError,
} from './transfer-model'

const maximumFilenameBytes = 240

const cleanFilename = (input: string): string => {
  const leaf = input.split(/[\\/]/u).at(-1) ?? ''
  const name = leaf
    .normalize('NFC')
    .replace(/[<>:"|?*\p{Cc}\p{Cf}]/gu, '_')
    .replace(/^[.\s]+|[.\s]+$/gu, '')
  return /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(name)
    ? `_${name}`
    : name
}

const truncateFilename = (name: string, maxBytes: number): string => {
  let bytes = 0
  let end = 0
  for (const character of name) {
    bytes += Buffer.byteLength(character)
    if (bytes > maxBytes) break
    end += character.length
  }
  return name.slice(0, end).replace(/[.\s]+$/u, '')
}

export const archivePathKey = (path: string): string =>
  path.normalize('NFC').toLowerCase()

export const attachmentDirectory = (feature: string): string =>
  `features/${feature}/attachments`

export const isArchiveObjectMember = (path: string): boolean => {
  if (/^objects\/[0-9a-f]{64}$/u.test(path)) return true
  const match =
    /^(?:objects\/[a-z][a-z0-9-]*|features\/[a-z][a-z0-9-]*\/attachments)\/([^/]+)$/u.exec(
      path,
    )
  const name = match?.[1]
  return Boolean(
    name &&
      name === cleanFilename(name) &&
      Buffer.byteLength(name) <= maximumFilenameBytes,
  )
}

export const archiveObjectPath = (
  feature: string,
  object: ArchivedObject,
): string => {
  if (!object.archivePath) return `objects/${object.sha256}`
  if (
    !(
      object.archivePath.startsWith(`${attachmentDirectory(feature)}/`) ||
      object.archivePath.startsWith(`objects/${feature}/`)
    ) ||
    !isArchiveObjectMember(object.archivePath)
  ) {
    throw new TransferError(
      'Archive attachment path is outside its feature directory',
    )
  }
  return object.archivePath
}

export const createArchiveObjectNamer = (feature: string) => {
  const used = new Map<string, { path: string; checksum: string }>()
  const lastSequence = new Map<string, number>()

  return (source: NamedSourceObject, checksum: string): string => {
    const keyName = cleanFilename(source.objectKey)
    const name = cleanFilename(source.filename ?? '') || keyName || 'attachment'
    const originalExtension = extname(name)
    const possibleExtension = originalExtension || extname(keyName)
    const extension =
      Buffer.byteLength(possibleExtension) <= 32 ? possibleExtension : ''
    const stem =
      extension && originalExtension ? name.slice(0, -extension.length) : name
    const filename = (suffix: string) =>
      cleanFilename(
        `${truncateFilename(stem, maximumFilenameBytes - Buffer.byteLength(suffix + extension))}${suffix}${extension}`,
      )
    const nameKey = archivePathKey(filename(''))
    let sequence = lastSequence.get(nameKey) ?? 1
    while (true) {
      const file = filename(sequence === 1 ? '' : `-${sequence}`)
      const key = archivePathKey(file)
      const existing = used.get(key)
      if (!existing) {
        const path = `${attachmentDirectory(feature)}/${file}`
        used.set(key, { path, checksum })
        lastSequence.set(nameKey, sequence)
        return path
      }
      if (existing.checksum === checksum) return existing.path
      sequence++
    }
  }
}
