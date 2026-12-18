import { z } from 'zod'

import { surveyServingVersion } from './survey-version'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const gitObject = z.string().regex(/^[a-f0-9]{40}$/u)
const legacyId = z.string().min(1).max(500)
const physicalIdentifier = z.string().min(1).max(200)
const timestamp = z.string().datetime({ offset: true })
const nullableText = (maximum: number) => z.string().max(maximum).nullable()

export const surveyMysqlDateTimeSchema = z
  .object({
    raw: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/u),
    instant: timestamp.refine(
      (value) => /(?:\.\d{1,6})?Z$/u.test(value),
      'MySQL timestamp evidence must be a UTC instant with at most microseconds',
    ),
  })
  .strict()

const timestamps = {
  createdAt: surveyMysqlDateTimeSchema,
  updatedAt: surveyMysqlDateTimeSchema,
} as const

const sourceObject = z
  .object({
    storageArea: z.enum(['survey', 'attachments']),
    objectKey: z.string().min(1).max(4_096),
    byteSize: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    sha256: checksum,
    mediaType: z.string().min(3).max(255),
    contentVerified: z.literal(true),
  })
  .strict()

const about = z.object({ id: legacyId, ...timestamps }).strict()
const aboutTranslation = z
  .object({
    id: legacyId,
    lang: z.string().min(1).max(100),
    body: z.string().max(5_000_000),
    ...timestamps,
  })
  .strict()
const category = z
  .object({
    id: legacyId,
    slug: z.string().max(10_000),
    color: z.string().max(1_000),
    display: z.enum(['ACTIVE', 'INACTIVE']).nullable(),
    ...timestamps,
  })
  .strict()
const categoryTranslation = z
  .object({
    id: legacyId,
    lang: z.string().min(1).max(100),
    name: z.string().max(100_000),
    ...timestamps,
  })
  .strict()
const comment = z
  .object({
    id: legacyId,
    userTemp: legacyId.nullable(),
    display: z.enum(['ACTIVE', 'INACTIVE']).nullable(),
    message: nullableText(1_000_000),
    totalLikesCount: z.number().int().nullable(),
    totalDislikesCount: z.number().int().nullable(),
    ...timestamps,
  })
  .strict()
const documentMirror = z
  .object({
    entityId: legacyId,
    externalId: legacyId,
    ...timestamps,
  })
  .strict()
const file = z
  .object({
    id: legacyId,
    path: z.string().max(4_096),
    filename: z.string().max(1_024),
    mimetype: z.string().max(255),
    encoding: z.string().max(100),
    legacySize: z.number().int().nonnegative().nullable(),
    sourceObject: sourceObject.nullable(),
    ...timestamps,
  })
  .strict()
const like = z
  .object({
    id: legacyId,
    userTemp: legacyId.nullable(),
    type: z.enum(['LIKE', 'DISLIKE']),
    ...timestamps,
  })
  .strict()
const question = z
  .object({
    id: legacyId,
    type: z.enum(['MULTIPLE', 'SINGLE', 'TEXT']).nullable(),
    title: nullableText(100_000),
    ...timestamps,
  })
  .strict()
const response = z
  .object({
    id: legacyId,
    userTemp: legacyId.nullable(),
    text: nullableText(2_000_000),
    ...timestamps,
  })
  .strict()
const survey = z
  .object({
    id: legacyId,
    status: z.enum(['DRAFT', 'ACTIVE', 'FINISHED']).nullable(),
    display: z.enum(['ACTIVE', 'INACTIVE']).nullable(),
    title: z.string().max(100_000),
    description: z.string().max(5_000_000),
    surveyStart: surveyMysqlDateTimeSchema.nullable(),
    surveyStop: surveyMysqlDateTimeSchema.nullable(),
    withComment: z.boolean().nullable(),
    extraInfo: z.boolean().nullable(),
    totalCommentsCount: z.number().int().nullable(),
    totalLikesCount: z.number().int().nullable(),
    totalDislikesCount: z.number().int().nullable(),
    ...timestamps,
  })
  .strict()
const surveyAttachment = z.object({ id: legacyId, ...timestamps }).strict()
const user = z
  .object({
    entityId: legacyId,
    externalId: legacyId,
    ...timestamps,
  })
  .strict()
const variant = z
  .object({
    id: legacyId,
    title: nullableText(100_000),
    ...timestamps,
  })
  .strict()
const edge = z.object({ a: legacyId, b: legacyId }).strict()
const scalarListRow = z
  .object({
    surveyId: legacyId,
    position: z.number().int().nonnegative().max(10_000_000),
    value: legacyId,
  })
  .strict()

export const surveySourceRecordsSchema = z
  .object({
    about: z.array(about).max(100),
    aboutTranslations: z.array(aboutTranslation).max(10_000),
    categories: z.array(category).max(1_000_000),
    categoryTranslations: z.array(categoryTranslation).max(5_000_000),
    comments: z.array(comment).max(20_000_000),
    documentMirrors: z.array(documentMirror).max(10_000_000),
    files: z.array(file).max(20_000_000),
    likes: z.array(like).max(50_000_000),
    questions: z.array(question).max(10_000_000),
    responses: z.array(response).max(100_000_000),
    surveys: z.array(survey).max(5_000_000),
    surveyAttachments: z.array(surveyAttachment).max(20_000_000),
    users: z.array(user).max(20_000_000),
    variants: z.array(variant).max(50_000_000),
    documentTempRows: z.array(scalarListRow).max(20_000_000),
    relations: z
      .object({
        aboutTranslations: z.array(edge).max(10_000),
        categoryTranslations: z.array(edge).max(5_000_000),
        commentParents: z.array(edge).max(20_000_000),
        commentUsers: z.array(edge).max(20_000_000),
        documentSurveys: z.array(edge).max(20_000_000),
        fileAttachments: z.array(edge).max(20_000_000),
        commentLikes: z.array(edge).max(50_000_000),
        likeUsers: z.array(edge).max(50_000_000),
        questionResponses: z.array(edge).max(100_000_000),
        questionSurveys: z.array(edge).max(10_000_000),
        responseUsers: z.array(edge).max(100_000_000),
        surveyCategories: z.array(edge).max(5_000_000),
        surveyComments: z.array(edge).max(20_000_000),
        surveyAttachments: z.array(edge).max(20_000_000),
        surveyLikes: z.array(edge).max(50_000_000),
        surveyResponses: z.array(edge).max(100_000_000),
        questionVariants: z.array(edge).max(50_000_000),
        variantResponses: z.array(edge).max(100_000_000),
      })
      .strict(),
  })
  .strict()

const physicalColumn = z
  .object({
    name: physicalIdentifier,
    ordinalPosition: z.number().int().positive().max(10_000),
    databaseType: z.string().min(1).max(500),
    nullable: z.boolean(),
    defaultExpression: z.string().max(2_000).nullable(),
    extra: z.string().max(500).nullable(),
    collation: z.string().min(1).max(200).nullable(),
  })
  .strict()
const physicalIndex = z
  .object({
    name: physicalIdentifier,
    kind: z.enum(['primary', 'unique', 'ordinary']),
    columns: z
      .array(
        z
          .object({
            name: physicalIdentifier,
            position: z.number().int().positive().max(10_000),
            prefixLength: z.number().int().nonnegative().nullable(),
            descending: z.boolean(),
          })
          .strict(),
      )
      .min(1)
      .max(1_000),
  })
  .strict()
const physicalForeignKey = z
  .object({
    name: physicalIdentifier,
    columns: z.array(physicalIdentifier).min(1).max(100),
    referencedTable: physicalIdentifier,
    referencedColumns: z.array(physicalIdentifier).min(1).max(100),
    updateRule: z.string().min(1).max(100),
    deleteRule: z.string().min(1).max(100),
  })
  .strict()
export const surveyPhysicalTableSchema = z
  .object({
    name: physicalIdentifier,
    engine: z.string().min(1).max(100),
    collation: z.string().min(1).max(200).nullable(),
    columns: z.array(physicalColumn).min(1).max(10_000),
    indexes: z.array(physicalIndex).max(10_000),
    foreignKeys: z.array(physicalForeignKey).max(10_000),
  })
  .strict()

const countRecord = z.record(z.string(), z.number().int().nonnegative())
const checksumRecord = z.record(z.string(), checksum)

export const surveySourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-survey-export/v1'),
        snapshotKind: z.literal('full'),
        municipalityId: z.string().uuid(),
        featureAssignment: z.enum(['active', 'inactive']),
        coreAssignment: z
          .object({
            assignmentId: z.number().int().positive(),
            applicationVersionId: z.literal(1196),
            slug: z.literal('survey'),
            status: z.enum(['active', 'inactive']),
            favorite: z.boolean(),
            migrateFromAssignmentId: z.number().int().positive().nullable(),
            createdAt: timestamp,
            updatedAt: timestamp,
          })
          .strict(),
        fallbackAssignments: z
          .array(
            z
              .object({
                assignmentId: z.number().int().positive(),
                applicationVersionId: z.literal(1173),
                version: z.literal('0.1.1-beta.16'),
                status: z.literal('fallback'),
              })
              .strict(),
          )
          .max(1),
        sourceDatabase: z.string().min(1).max(200),
        sourceVersion: z.literal(surveyServingVersion),
        sourceCommit: gitObject,
        sourceRootTree: gitObject,
        applicationTreeFingerprint: gitObject,
        datamodelTreeFingerprint: gitObject,
        datamodelBlobFingerprints: z
          .object({
            'about.graphql': gitObject,
            'category.graphql': gitObject,
            'comment.graphql': gitObject,
            'file.graphql': gitObject,
            'like.graphql': gitObject,
            'question.graphql': gitObject,
            'response.graphql': gitObject,
            'status.graphql': gitObject,
            'survey.graphql': gitObject,
            'surveyAttachment.graphql': gitObject,
            'user.graphql': gitObject,
            'variant.graphql': gitObject,
          })
          .strict(),
        manifestBlobFingerprint: gitObject,
        schemaFingerprint: checksum,
        physicalDatabaseFingerprint: checksum,
        sourceTimezone: z.string().min(1).max(100),
        mysqlSessionTimeZone: z.string().min(1).max(100),
        timestampPolicy: z.literal('raw-and-source-timezone-instant'),
        capturedAt: timestamp,
        businessTableNames: z.array(physicalIdentifier).max(100),
        metadataTableNames: z.array(physicalIdentifier).max(100),
        unexpectedBusinessTables: z.array(physicalIdentifier).max(1_000),
        abandonedPrefixedTables: z.array(physicalIdentifier).max(1_000),
        scalarListAnomalies: z.array(z.string().min(1).max(1_000)).max(10_000),
        relationAnomalies: z.array(z.string().min(1).max(1_000)).max(10_000),
        sourceCounts: countRecord,
        tableChecksums: checksumRecord,
        recordsChecksum: checksum,
        objectsChecksum: checksum,
      })
      .strict(),
    schemaInventory: z.unknown(),
    physicalTables: z.array(surveyPhysicalTableSchema).max(200),
    records: surveySourceRecordsSchema,
  })
  .strict()

export type SurveyMysqlDateTime = z.infer<typeof surveyMysqlDateTimeSchema>
export type SurveySourceObject = z.infer<typeof sourceObject>
export type SurveyPhysicalTable = z.infer<typeof surveyPhysicalTableSchema>
export type SurveySourceRecords = z.infer<typeof surveySourceRecordsSchema>
export type SurveySourceExport = z.infer<typeof surveySourceExportSchema>
