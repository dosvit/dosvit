import { z } from 'zod'

import { appealsSourceRecordsSchema } from './appeals-source-record-schema'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const count = z.number().int().nonnegative()
const timestamp = z.string().datetime({ offset: true })

export const appealsSourceCountSchema = z
  .object({
    Appeal: count,
    UsersUser: count,
    File: count,
    Attachment: count,
    GeocodingAddress: count,
    History: count,
    Settings: count,
    AppealsRestrictions: count,
    AppealsRestrictionRequirements: count,
    UserDataRestrictions: count,
    Status: count,
    StatusTranslation: count,
    Topic: count,
    TopicTranslation: count,
    AppealToUsersUser: count,
    AppealPhoto: count,
    AppealTopic: count,
    AppealStatus: count,
    AppealAddress: count,
    AppealGallery: count,
    AppealAttachments: count,
    AppealVideos: count,
    AppealHistory: count,
    AttachmentFile: count,
    HistoryStatus: count,
    StatusTranslations: count,
    TopicTranslations: count,
    AppealsRestrictionsToSettings: count,
    AppealsRestrictionRequirementsToAppealsRestrictions: count,
    AppealsRestrictionsToUserDataRestrictions: count,
  })
  .strict()

export const appealsSourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-appeals-export/v1'),
        snapshotKind: z.literal('full'),
        municipalityId: z.string().uuid(),
        featureAssignment: z.enum(['active', 'inactive']),
        sourceDatabase: z.string().min(1).max(200),
        sourceVersion: z.string().min(1).max(120),
        capturedAt: timestamp,
        sourceTimezone: z.string().min(1).max(100),
        schemaFingerprint: checksum,
        tableNames: z.array(z.string().min(1).max(200)).max(200),
        abandonedPrefixedTables: z.array(z.string().min(1).max(200)).max(1_000),
        auditSnapshotFormat: z.enum(['basic', 'file-snapshot']),
        rolloutHistory: z
          .array(
            z
              .object({
                version: z.string().min(1).max(120),
                status: z.enum(['fallback', 'suspended']),
              })
              .strict(),
          )
          .max(1_000),
        sourceCounts: appealsSourceCountSchema,
        recordsChecksum: checksum,
        objectsChecksum: checksum,
      })
      .strict(),
    records: appealsSourceRecordsSchema,
  })
  .strict()

export type AppealsSourceExport = z.infer<typeof appealsSourceExportSchema>
