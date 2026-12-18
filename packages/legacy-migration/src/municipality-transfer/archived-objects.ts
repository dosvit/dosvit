import { readFile, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { RepositoryS3ObjectTransfer } from '../s3-object-transfer/repository-s3-object-transfer'
import { archiveObjectPath } from './archive-object-paths'
import {
  type ArchivedObject,
  archiveManifestSchema,
  manifestPath,
  type NamedSourceObject,
  nativeObjectSchema,
  objectCoordinateKey,
  readJson,
  sha256,
  TransferError,
} from './transfer-model'

export const archivedFileFields = (object: ArchivedObject) => {
  if (!object.archivePath)
    throw new TransferError(
      'An exported attachment is missing its archive path',
    )
  return {
    path: object.archivePath.startsWith('features/')
      ? `attachments/${basename(object.archivePath)}`
      : `../../${object.archivePath}`,
    archivePath: object.archivePath,
    objectKey: object.objectKey,
    sha256: object.sha256,
    byteSize: object.byteSize,
  }
}

type NativeObject = ReturnType<typeof nativeObjectSchema.parse> &
  NamedSourceObject

export const nativeObjectCoordinates = (source: unknown): NativeObject[] => {
  const coordinates = new Map<string, NativeObject>()
  const visit = (value: unknown, parentFilename?: string): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item)
      return
    }
    if (!value || typeof value !== 'object') return
    const filename =
      'filename' in value &&
      typeof value.filename === 'string' &&
      value.filename.trim()
        ? value.filename
        : undefined
    if ('storageArea' in value && 'objectKey' in value && 'sha256' in value) {
      const record = nativeObjectSchema.strip().parse(value)
      const key = objectCoordinateKey(record)
      const previous = coordinates.get(key)
      if (
        previous &&
        (previous.sha256 !== record.sha256 ||
          previous.byteSize !== record.byteSize)
      ) {
        throw new TransferError(
          'A native source contains conflicting attachment checksums',
        )
      }
      coordinates.set(key, {
        ...record,
        filename: filename ?? parentFilename ?? previous?.filename,
      })
    }
    for (const child of Object.values(value)) visit(child, filename)
  }
  visit(source)
  return [...coordinates.values()]
}

export const createArchiveObjectReader = (
  archiveDirectory: string,
  featureKey: string | undefined,
  maxObjectBytes: number,
): RepositoryS3ObjectTransfer['reader'] => {
  const loadIndex = async () => {
    const manifest = archiveManifestSchema.parse(
      await readJson(join(archiveDirectory, manifestPath)),
    )
    const feature = manifest.features.find(
      ({ feature }) => feature === featureKey,
    )
    if (!feature)
      throw new TransferError('Feature is absent from the attachment archive')
    return {
      feature: feature.feature,
      objects: new Map<string, ArchivedObject>(
        feature.objects.map((object) => [objectCoordinateKey(object), object]),
      ),
    }
  }
  let objectIndex: ReturnType<typeof loadIndex> | undefined
  return {
    read: async (coordinate) => {
      objectIndex ??= loadIndex()
      const index = await objectIndex
      const entry = index.objects.get(objectCoordinateKey(coordinate))
      if (!entry) return null
      const path = join(
        archiveDirectory,
        archiveObjectPath(index.feature, entry),
      )
      if (
        entry.byteSize > maxObjectBytes ||
        (await stat(path)).size !== entry.byteSize
      ) {
        throw new TransferError(
          'Archived attachment size differs from its manifest',
        )
      }
      const bytes = await readFile(path)
      if (
        bytes.byteLength !== entry.byteSize ||
        sha256(bytes) !== entry.sha256
      ) {
        throw new TransferError(
          'Archived attachment checksum differs from its manifest',
        )
      }
      return bytes
    },
  }
}
