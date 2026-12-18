import { createHash } from 'node:crypto'

import type { MigrationManifest } from '../migration-manifest'
import { createStaticPagesManifest } from './static-pages-migration'
import type {
  StaticPagesObjectStat,
  StaticPagesObjectTransfer,
} from './static-pages-object-transfer'
import {
  checksumStaticPagesSourceObjects,
  checksumStaticPagesSourceRecords,
  parseStaticPagesSourceExportJson,
  type StaticPagesSourceExport,
  type VerifiedStaticPagesSourceExport,
} from './static-pages-source'

const bytes = (value: string): Uint8Array => new TextEncoder().encode(value)

const checksumBytes = (value: Uint8Array): string =>
  createHash('sha256').update(value).digest('hex')

const sourceCoordinate = (value: {
  readonly storageArea: string
  readonly objectKey: string
}): string => JSON.stringify([value.storageArea, value.objectKey])

const targetCoordinate = (value: {
  readonly municipalityId: string
  readonly objectId: string
  readonly objectKey: string
  readonly mediaType: string
}): string =>
  JSON.stringify([
    value.municipalityId,
    value.objectId,
    value.objectKey,
    value.mediaType,
  ])

const copyBytes = (value: Uint8Array): Uint8Array => value.slice()

export type MemoryStaticPagesObjectTransfer = {
  readonly transfer: StaticPagesObjectTransfer
  readonly sourceObjects: Map<string, Uint8Array>
  readonly targetObjects: Map<string, Uint8Array>
  readonly calls: {
    readonly reads: string[]
    readonly inspections: string[]
    readonly copies: string[]
    readonly removals: string[]
  }
}

export const createMemoryStaticPagesObjectTransfer = (
  sourceObjects: ReadonlyMap<string, Uint8Array>,
): MemoryStaticPagesObjectTransfer => {
  const mutableSources = new Map(
    [...sourceObjects].map(([key, value]) => [key, copyBytes(value)]),
  )
  const targetObjects = new Map<string, Uint8Array>()
  const calls = {
    reads: [] as string[],
    inspections: [] as string[],
    copies: [] as string[],
    removals: [] as string[],
  }

  return {
    sourceObjects: mutableSources,
    targetObjects,
    calls,
    transfer: {
      reader: {
        read: async (source) => {
          const coordinate = sourceCoordinate(source)
          calls.reads.push(coordinate)
          const value = mutableSources.get(coordinate)
          return value ? copyBytes(value) : null
        },
      },
      copier: {
        inspect: async (target): Promise<StaticPagesObjectStat | null> => {
          const coordinate = targetCoordinate(target)
          calls.inspections.push(coordinate)
          const value = targetObjects.get(coordinate)
          return value
            ? {
                byteSize: value.byteLength,
                sha256: checksumBytes(value),
              }
            : null
        },
        copy: async (target, value) => {
          const coordinate = targetCoordinate(target)
          calls.copies.push(coordinate)
          targetObjects.set(coordinate, copyBytes(value))
        },
        remove: async (target) => {
          const coordinate = targetCoordinate(target)
          calls.removals.push(coordinate)
          targetObjects.delete(coordinate)
        },
      },
    },
  }
}

export type StaticPagesAssetTestFixture = {
  readonly source: VerifiedStaticPagesSourceExport
  readonly manifest: MigrationManifest
  readonly sourceObjects: ReadonlyMap<string, Uint8Array>
}

export const createStaticPagesAssetTestFixture = (
  baseRaw: string,
  options: {
    readonly batchSize?: number | undefined
  } = {},
): StaticPagesAssetTestFixture => {
  const source = JSON.parse(baseRaw) as StaticPagesSourceExport
  const page = source.records.pages[0]
  if (!page) {
    throw new Error('Static Pages asset test fixture requires one page')
  }

  const galleryBytes = bytes(
    '\u0089PNG\r\n\u001a\nfictional-static-pages-gallery-object',
  )
  const documentBytes = bytes(
    '%PDF-1.7\n% fictional static pages document\n%%EOF\n',
  )
  const galleryObject = {
    storageArea: 'fictional-static-pages-assets',
    objectKey: 'reviewed/gallery-object',
    byteSize: galleryBytes.byteLength,
    sha256: checksumBytes(galleryBytes),
  }
  const documentObject = {
    storageArea: 'fictional-static-pages-assets',
    objectKey: 'reviewed/document-object',
    byteSize: documentBytes.byteLength,
    sha256: checksumBytes(documentBytes),
  }
  const records: StaticPagesSourceExport['records'] = {
    ...source.records,
    pages: [
      {
        ...page,
        galleryId: 'fixture-gallery-1',
        documentIds: ['fixture-document-1'],
      },
      ...source.records.pages.slice(1),
    ],
    galleries: [
      {
        id: 'fixture-gallery-1',
        pageId: page.id,
        createdAt: page.createdAt,
        updatedAt: page.updatedAt,
        itemIds: ['fixture-gallery-item-1'],
      },
    ],
    galleryItems: [
      {
        id: 'fixture-gallery-item-1',
        galleryId: 'fixture-gallery-1',
        imageFileId: 'fixture-file-gallery-1',
        createdAt: page.createdAt,
        updatedAt: page.updatedAt,
        translations: [
          {
            id: 'fixture-gallery-translation-1',
            lang: 'uk',
            title: 'Вигадане зображення',
            createdAt: page.createdAt,
            updatedAt: page.updatedAt,
          },
        ],
      },
    ],
    documents: [
      {
        id: 'fixture-document-1',
        pageId: page.id,
        fileId: 'fixture-file-document-1',
        createdAt: page.createdAt,
        updatedAt: page.updatedAt,
        translations: [
          {
            id: 'fixture-document-translation-1',
            lang: 'uk',
            title: 'Вигаданий документ',
            createdAt: page.createdAt,
            updatedAt: page.updatedAt,
          },
        ],
      },
    ],
    files: [
      {
        id: 'fixture-file-gallery-1',
        path: 'legacy/gallery.png',
        filename: 'gallery.png',
        mimetype: 'image/png',
        encoding: '7bit',
        legacySize: galleryBytes.byteLength,
        createdAt: page.createdAt,
        updatedAt: page.updatedAt,
        sourceObject: galleryObject,
      },
      {
        id: 'fixture-file-document-1',
        path: 'legacy/document.pdf',
        filename: 'document.pdf',
        mimetype: 'application/pdf',
        encoding: '7bit',
        legacySize: documentBytes.byteLength,
        createdAt: page.createdAt,
        updatedAt: page.updatedAt,
        sourceObject: documentObject,
      },
    ],
  }
  const withChecksums: StaticPagesSourceExport = {
    manifest: {
      ...source.manifest,
      recordsChecksum: checksumStaticPagesSourceRecords(records),
      objectsChecksum: checksumStaticPagesSourceObjects(records),
    },
    records,
  }
  const verified = parseStaticPagesSourceExportJson(
    JSON.stringify(withChecksums),
  )
  const manifest = createStaticPagesManifest({
    municipalityId: verified.source.manifest.municipalityId,
    municipalityKey: 'fictional-assets-hromada',
    sourceDatabase: verified.source.manifest.sourceDatabase,
    sourceVersion: verified.source.manifest.sourceVersion,
    exportChecksum: verified.rawChecksum,
    ...(options.batchSize ? { batchSize: options.batchSize } : {}),
  })

  return {
    source: verified,
    manifest,
    sourceObjects: new Map([
      [sourceCoordinate(galleryObject), galleryBytes],
      [sourceCoordinate(documentObject), documentBytes],
    ]),
  }
}

export const staticPagesTargetTestCoordinate = targetCoordinate
