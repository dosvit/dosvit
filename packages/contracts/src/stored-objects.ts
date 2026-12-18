import { oc } from '@orpc/contract'
import { z } from 'zod'

export const maximumStoredObjectUploadBytes = 10 * 1024 * 1024

export const storedObjectOwnerFeatureSchema = z.enum([
  'appeals',
  'broadcasts',
  'calendar',
  'community-structure',
  'documents',
  'economic-profile',
  'enterprises-registry',
  'landing',
  'invest-projects',
  'jobs',
  'municipality-profile',
  'news',
  'open-budget',
  'petitions',
  'public-discussions',
  'services',
  'static-pages',
  'survey',
])

export const storedObjectUploadMediaTypes = [
  'application/msword',
  'application/pdf',
  'application/vnd.ms-excel',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/avif',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/csv',
  'text/plain',
  'video/mp4',
] as const
const storedObjectUploadMediaTypeSet = new Set<string>(
  storedObjectUploadMediaTypes,
)

export const storedObjectUploadInputSchema = z
  .object({
    ownerFeature: storedObjectOwnerFeatureSchema,
    file: z
      .file()
      .min(1)
      .max(maximumStoredObjectUploadBytes)
      .superRefine((file, context) => {
        const mediaType = file.type.split(';', 1)[0]?.trim().toLowerCase()
        if (!mediaType || !storedObjectUploadMediaTypeSet.has(mediaType)) {
          context.addIssue({
            code: 'custom',
            message: 'This file type is not supported.',
          })
        }
      }),
  })
  .strict()

export const readyStoredObjectSchema = z
  .object({
    id: z.string().uuid(),
    ownerFeature: storedObjectOwnerFeatureSchema,
    originalName: z.string().min(1).max(1_024),
    mediaType: z.enum(storedObjectUploadMediaTypes),
    sizeBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    sha256: z.string().regex(/^[0-9a-f]{64}$/u),
    state: z.literal('ready'),
    createdAt: z.string().datetime({ offset: true }),
    readyAt: z.string().datetime({ offset: true }),
  })
  .strict()

export type StoredObjectOwnerFeature = z.infer<
  typeof storedObjectOwnerFeatureSchema
>
export type StoredObjectUploadInput = z.infer<
  typeof storedObjectUploadInputSchema
>
export type ReadyStoredObject = z.infer<typeof readyStoredObjectSchema>

export const storedObjectsContract = {
  upload: oc
    .errors({
      UNAUTHORIZED: {
        message: 'Authentication is required.',
      },
      FORBIDDEN: {
        message: 'Feature file write permission is required.',
      },
      NOT_FOUND: {
        message: 'The owning feature is not enabled.',
      },
      UPLOAD_FAILED: {
        message: 'The file could not be uploaded.',
      },
    })
    .input(storedObjectUploadInputSchema)
    .output(readyStoredObjectSchema),
}
