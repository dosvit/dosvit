import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'

const asJson = (value: unknown): JsonValue => value as JsonValue

export const broadcastsDatamodelTreeFingerprint =
  '8b941f3c51cd43a195efb94a4ee4a5279d3b9efe'

export const broadcastsDatamodelBlobFingerprints = {
  'about.graphql': 'ba756dab256abc19a0622a83b2b135cf1e3b81d9',
  'file.graphql': 'bd808cb23ec7c36ad11751a241e5fdd6a0ba7e73',
  'status.graphql': 'd183328966d72a0d218d4316f67b7f9c82cc891d',
  'type.graphql': '591114b226daf865fefaed238e0ed3faaec6c55f',
  'video.graphql': '61c244443b7ae2095a50d4900fb134a474be49e4',
} as const

export const broadcastsServingSchemaInventory = {
  tables: {
    About: ['id', 'type', 'createdAt', 'updatedAt'],
    AboutTranslation: ['id', 'lang', 'body', 'createdAt', 'updatedAt'],
    File: [
      'id',
      'path',
      'filename',
      'mimetype',
      'encoding',
      'size',
      'createdAt',
      'updatedAt',
    ],
    Video: [
      'id',
      'status',
      'type',
      'title',
      'description',
      'duration',
      'url',
      'videoId',
      'session',
      'convocation',
      'isPin',
      'publishedAt',
      'createdAt',
      'updatedAt',
    ],
    _AboutTranslation: ['A', 'B'],
    _VideoCover: ['A', 'B'],
  },
  enums: {
    Status: ['ACTIVE', 'INACTIVE'],
    VideoType: ['BOARD_MEETINGS', 'SURVEILLANCE'],
  },
  nullableColumns: {
    About: [],
    AboutTranslation: [],
    File: ['size'],
    Video: [
      'description',
      'duration',
      'url',
      'videoId',
      'session',
      'convocation',
      'isPin',
    ],
    _AboutTranslation: [],
    _VideoCover: [],
  },
  relationOrientation: {
    '_AboutTranslation.A': 'About.id',
    '_AboutTranslation.B': 'AboutTranslation.id',
    '_VideoCover.A': 'File.id',
    '_VideoCover.B': 'Video.id',
  },
} as const

export const broadcastsServingSchemaFingerprint = checksumJson(
  asJson(broadcastsServingSchemaInventory),
)

export const broadcastsServingTableNames = Object.keys(
  broadcastsServingSchemaInventory.tables,
).sort()
