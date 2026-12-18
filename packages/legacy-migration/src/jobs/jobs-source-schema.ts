import { z } from 'zod'

import { jobsSourceRecordsSchema } from './jobs-source-record-schema'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const gitObjectId = z.string().regex(/^[a-f0-9]{40}$/u)
const count = z.number().int().nonnegative()
const timestamp = z.string().datetime({ offset: true })
const physicalIdentifier = z.string().min(1).max(200)

const jobsPhysicalColumnSchema = z
  .object({
    name: physicalIdentifier,
    ordinalPosition: z.number().int().positive().max(1_000),
    databaseType: z.string().min(1).max(500),
    nullable: z.boolean(),
    defaultExpression: z.string().max(2_000).nullable(),
    extra: z.string().max(500).nullable(),
    collation: z.string().min(1).max(200).nullable(),
  })
  .strict()

const jobsPhysicalIndexColumnSchema = z
  .object({
    name: physicalIdentifier,
    position: z.number().int().positive().max(1_000),
    prefixLength: z.number().int().nonnegative().max(65_535).nullable(),
    descending: z.boolean(),
  })
  .strict()

const jobsPhysicalIndexSchema = z
  .object({
    name: physicalIdentifier,
    kind: z.enum(['primary', 'unique', 'ordinary']),
    columns: z.array(jobsPhysicalIndexColumnSchema).min(1).max(1_000),
  })
  .strict()

const jobsPhysicalForeignKeySchema = z
  .object({
    name: physicalIdentifier,
    columns: z.array(physicalIdentifier).min(1).max(1_000),
    referencedTable: physicalIdentifier,
    referencedColumns: z.array(physicalIdentifier).min(1).max(1_000),
    updateRule: z.string().min(1).max(100),
    deleteRule: z.string().min(1).max(100),
  })
  .strict()

export const jobsPhysicalTableSchema = z
  .object({
    engine: z.string().min(1).max(100),
    collation: z.string().min(1).max(200).nullable(),
    columns: z.array(jobsPhysicalColumnSchema).min(1).max(1_000),
    indexes: z.array(jobsPhysicalIndexSchema).max(1_000),
    foreignKeys: z.array(jobsPhysicalForeignKeySchema).max(1_000),
  })
  .strict()

export const jobsSourceCountSchema = z
  .object({
    Category: count,
    CategoryTranslation: count,
    Vacancy: count,
    GeocodingAddress: count,
    Resume: count,
    UsersUser: count,
    Settings: count,
    JobsRestrictions: count,
    JobsRestrictionsRequirements: count,
    UserDataRestrictions: count,
    MunicipalityTerritorialUnit: count,
    Attachment: count,
    File: count,
    Vacancy_additionalRequirements: count,
    Vacancy_jobResponsibilities: count,
    Vacancy_documents: count,
    _CategoryTranslation: count,
    _VacancyCategory: count,
    _AttachmentFile: count,
    _ResumeToUsersUser: count,
    _ResumeVacancy: count,
    _AttachmentToResume: count,
    _JobsRestrictionsToSettings: count,
    _JobsRestrictionsToJobsRestrictionsRequirements: count,
    _JobsRestrictionsToUserDataRestrictions: count,
    _UnitGeoPoint: count,
    _VacancyCompetitionResults: count,
    _MunicipalityTerritorialUnitToVacancy: count,
  })
  .strict()

export const jobsSourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-jobs-export/v1'),
        snapshotKind: z.literal('full'),
        municipalityId: z.string().uuid(),
        featureAssignment: z.enum(['active', 'inactive']),
        sourceDatabase: z.string().min(1).max(200),
        sourceVersion: z.string().min(1).max(120),
        sourceCommit: gitObjectId,
        capturedAt: timestamp,
        sourceTimezone: z.string().min(1).max(100),
        datamodelTreeFingerprint: gitObjectId,
        datamodelBlobFingerprints: z.record(
          z.string().min(1).max(200),
          gitObjectId,
        ),
        schemaFingerprint: checksum,
        physicalDatabaseFingerprint: checksum,
        physicalTableFingerprints: z.record(
          z.string().min(1).max(200),
          checksum,
        ),
        physicalTables: z.record(
          z.string().min(1).max(200),
          jobsPhysicalTableSchema,
        ),
        tableNames: z.array(z.string().min(1).max(200)).max(200),
        abandonedPrefixedTables: z.array(z.string().min(1).max(200)).max(1_000),
        abandonedV1Artifacts: z.array(z.string().min(1).max(500)).max(1_000),
        auditSnapshotFormat: z.enum(['basic', 'file-snapshot']),
        resumeSearchCountAvailable: z.boolean(),
        rolloutHistory: z
          .array(
            z
              .object({
                moduleId: z.number().int().positive(),
                version: z.string().min(1).max(120),
                status: z.enum(['fallback', 'suspended']),
              })
              .strict(),
          )
          .max(1_000),
        sourceCounts: jobsSourceCountSchema,
        recordsChecksum: checksum,
        objectsChecksum: checksum,
      })
      .strict(),
    records: jobsSourceRecordsSchema,
  })
  .strict()

export type JobsSourceExport = z.infer<typeof jobsSourceExportSchema>
export type JobsPhysicalTable = z.infer<typeof jobsPhysicalTableSchema>
