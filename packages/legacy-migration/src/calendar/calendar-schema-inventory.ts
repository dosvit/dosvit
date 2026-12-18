import { checksumJson } from '../canonical-json'
import type { JsonValue } from '../migration-model'

type TableEnvelope = {
  readonly columns: readonly string[]
  readonly nullable: readonly string[]
  readonly unique: readonly (readonly string[])[]
}

const entity = (
  columns: readonly string[],
  nullable: readonly string[] = [],
  unique: readonly (readonly string[])[] = [['id']],
): TableEnvelope => ({ columns, nullable, unique })

const relation = (): TableEnvelope => ({
  columns: ['A', 'B'],
  nullable: [],
  unique: [['A', 'B']],
})

/** Logical Prisma 1 beta.20 table envelope reviewed from the tagged model. */
export const calendarServingTableEnvelopes = {
  Attachment: entity(['id', 'title', 'createdAt', 'updatedAt'], ['title']),
  Event: entity(
    [
      'id',
      'status',
      'slug',
      'sort',
      'title',
      'startDate',
      'endDate',
      'organizerType',
      'organizer',
      'signupForm',
      'description',
      'unitId',
      'newsTagId',
      'documentsTagId',
      'createdAt',
      'updatedAt',
    ],
    [
      'sort',
      'organizerType',
      'organizer',
      'signupForm',
      'description',
      'unitId',
      'newsTagId',
      'documentsTagId',
    ],
    [['id'], ['slug']],
  ),
  File: entity(
    [
      'id',
      'path',
      'filename',
      'mimetype',
      'encoding',
      'size',
      'createdAt',
      'updatedAt',
    ],
    ['size'],
  ),
  Gallery: entity(['id', 'createdAt', 'updatedAt']),
  GalleryItem: entity(['id', 'createdAt', 'updatedAt']),
  GalleryItemTranslation: entity([
    'id',
    'lang',
    'title',
    'createdAt',
    'updatedAt',
  ]),
  GeocodingAddress: entity(
    [
      'id',
      'lat',
      'lon',
      'postcode',
      'country',
      'country_code',
      'city',
      'city_id',
      'state',
      'district',
      'street',
      'building',
      'apartment',
      'createdAt',
      'updatedAt',
    ],
    [
      'lat',
      'lon',
      'postcode',
      'country',
      'country_code',
      'city',
      'city_id',
      'state',
      'district',
      'street',
      'building',
      'apartment',
    ],
  ),
  Tag: entity(
    ['id', 'status', 'color', 'slug', 'createdAt', 'updatedAt'],
    [],
    [['id'], ['slug']],
  ),
  TagTranslation: entity(['id', 'lang', 'label', 'createdAt', 'updatedAt']),
  Type: entity(
    ['id', 'status', 'color', 'slug', 'createdAt', 'updatedAt'],
    [],
    [['id'], ['slug']],
  ),
  TypeTranslation: entity(['id', 'lang', 'label', 'createdAt', 'updatedAt']),
  _AttachmentFile: relation(),
  _EventAttachments: relation(),
  _EventGallery: relation(),
  _EventLocation: relation(),
  _EventTag: relation(),
  _EventToFile: relation(),
  _EventType: relation(),
  _FileToGalleryItem: relation(),
  _GalleryItem: relation(),
  _GalleryItemTranslation: relation(),
  _TagTranslations: relation(),
  _TypeTranslations: relation(),
} as const satisfies Readonly<Record<string, TableEnvelope>>

export const calendarServingRelationOrientation = {
  '_AttachmentFile.A': 'Attachment.id',
  '_AttachmentFile.B': 'File.id',
  '_EventAttachments.A': 'Event.id',
  '_EventAttachments.B': 'Attachment.id',
  '_EventGallery.A': 'Event.id',
  '_EventGallery.B': 'Gallery.id',
  '_EventLocation.A': 'Event.id',
  '_EventLocation.B': 'GeocodingAddress.id',
  '_EventTag.A': 'Event.id',
  '_EventTag.B': 'Tag.id',
  '_EventToFile.A': 'Event.id',
  '_EventToFile.B': 'File.id',
  '_EventType.A': 'Event.id',
  '_EventType.B': 'Type.id',
  '_FileToGalleryItem.A': 'File.id',
  '_FileToGalleryItem.B': 'GalleryItem.id',
  '_GalleryItem.A': 'Gallery.id',
  '_GalleryItem.B': 'GalleryItem.id',
  '_GalleryItemTranslation.A': 'GalleryItem.id',
  '_GalleryItemTranslation.B': 'GalleryItemTranslation.id',
  '_TagTranslations.A': 'Tag.id',
  '_TagTranslations.B': 'TagTranslation.id',
  '_TypeTranslations.A': 'Type.id',
  '_TypeTranslations.B': 'TypeTranslation.id',
} as const

export const calendarServingSchemaInventory = {
  version: '0.0.1-beta.20',
  tables: calendarServingTableEnvelopes,
  enums: {
    EVENT_STATUS: ['ACTIVE', 'INACTIVE'],
    TAG_STATUS: ['ACTIVE', 'INACTIVE'],
    TYPE_STATUS: ['ACTIVE', 'INACTIVE'],
  },
  relationOrientation: calendarServingRelationOrientation,
} as const

export const calendarServingSchemaFingerprint = checksumJson(
  calendarServingSchemaInventory as unknown as JsonValue,
)

export const calendarServingBusinessTables = Object.keys(
  calendarServingTableEnvelopes,
).sort()
