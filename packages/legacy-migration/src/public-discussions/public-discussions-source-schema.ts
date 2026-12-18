import { z } from 'zod'

import { publicDiscussionsServingVersion } from './public-discussions-version'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const gitObject = z.string().regex(/^[a-f0-9]{40}$/u)
const identifier = z.string().min(1).max(500)
const physicalIdentifier = z.string().min(1).max(200)
const instant = z.string().datetime({ offset: true })
const nullableText = (maximum: number) => z.string().max(maximum).nullable()
const sourceInteger = z.number().int().min(-2_147_483_648).max(2_147_483_647)

export const publicDiscussionsMysqlDateTimeSchema = z
  .object({
    raw: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/u),
    instant: instant.refine(
      (value) => /(?:\.\d{1,6})?Z$/u.test(value),
      'MySQL instant evidence must retain UTC microsecond precision',
    ),
  })
  .strict()

const timestamps = {
  createdAt: publicDiscussionsMysqlDateTimeSchema,
  updatedAt: publicDiscussionsMysqlDateTimeSchema,
} as const

const sourceObject = z
  .object({
    storageArea: z.literal('public-discussions-embedded'),
    objectKey: z.string().min(1).max(4_096),
    byteSize: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    sha256: checksum,
    mediaType: z.string().min(3).max(255),
    contentVerified: z.literal(true),
    imageVerified: z.literal(true),
    width: z.number().int().positive().max(100_000),
    height: z.number().int().positive().max(100_000),
  })
  .strict()

const about = z.object({ id: identifier, ...timestamps }).strict()
const aboutTranslation = z
  .object({
    id: identifier,
    lang: z.string().min(1).max(100),
    body: z.string().max(5_000_000),
    ...timestamps,
  })
  .strict()

const act = z
  .object({
    id: identifier,
    status: z
      .enum(['DRAFT', 'FINAL', 'ON_DISCUSSION', 'DISCUSSION_OVER'])
      .nullable(),
    display: z.enum(['ACTIVE', 'INACTIVE']).nullable(),
    title: nullableText(100_000),
    intro: nullableText(5_000_000),
    publicationDate: publicDiscussionsMysqlDateTimeSchema.nullable(),
    discussionEndDate: publicDiscussionsMysqlDateTimeSchema.nullable(),
    authorId: nullableText(500),
    authorType: nullableText(500),
    initiatorId: nullableText(500),
    initiatorType: nullableText(500),
    totalCommentsCount: sourceInteger.nullable(),
    totalLikesCount: sourceInteger.nullable(),
    totalDislikesCount: sourceInteger.nullable(),
    selfCommentsCount: sourceInteger.nullable(),
    ...timestamps,
  })
  .strict()

const scalarListItem = z
  .object({
    nodeId: identifier,
    position: z.number().int().nonnegative().max(10_000_000),
    value: identifier,
  })
  .strict()

const dictionary = z
  .object({
    id: identifier,
    color: z.string().max(500),
    display: z.enum(['ACTIVE', 'INACTIVE']).nullable(),
    ...timestamps,
  })
  .strict()

const namedTranslation = z
  .object({
    id: identifier,
    lang: z.string().min(1).max(100),
    name: z.string().max(100_000),
    ...timestamps,
  })
  .strict()

const tagTranslation = z
  .object({
    id: identifier,
    lang: z.string().min(1).max(100),
    title: z.string().max(100_000),
    ...timestamps,
  })
  .strict()

const comment = z
  .object({
    id: identifier,
    userTemp: nullableText(500),
    display: z.enum(['ACTIVE', 'INACTIVE']).nullable(),
    message: nullableText(100_000),
    totalLikesCount: sourceInteger.nullable(),
    totalDislikesCount: sourceInteger.nullable(),
    ...timestamps,
  })
  .strict()

const consultation = z
  .object({
    id: identifier,
    dateTime: publicDiscussionsMysqlDateTimeSchema.nullable(),
    status: z.enum(['COMING_UP', 'PAST']),
    display: z.enum(['ACTIVE', 'INACTIVE']),
    title: z.string().max(100_000),
    description: z.string().max(5_000_000),
    initiatorId: nullableText(500),
    initiatorType: nullableText(500),
    addressInfo: nullableText(100_000),
    ...timestamps,
  })
  .strict()

const externalMirror = z
  .object({
    id: identifier,
    entityId: identifier,
    ...timestamps,
  })
  .strict()

const address = z
  .object({
    id: identifier,
    lat: z.number().finite().nullable(),
    lon: z.number().finite().nullable(),
    postcode: nullableText(1_000),
    country: nullableText(1_000),
    countryCode: nullableText(1_000),
    city: nullableText(1_000),
    state: nullableText(1_000),
    district: nullableText(1_000),
    street: nullableText(1_000),
    building: nullableText(1_000),
    apartment: nullableText(1_000),
    ...timestamps,
  })
  .strict()

const like = z
  .object({
    id: identifier,
    userTemp: nullableText(500),
    type: z.enum(['LIKE', 'DISLIKE']),
    ...timestamps,
  })
  .strict()

const section = z
  .object({
    id: identifier,
    title: nullableText(100_000),
    content: nullableText(5_000_000),
    sort: sourceInteger.nullable(),
    totalCommentsCount: sourceInteger.nullable(),
    totalLikesCount: sourceInteger.nullable(),
    totalDislikesCount: sourceInteger.nullable(),
    ...timestamps,
  })
  .strict()

const edge = z.object({ a: identifier, b: identifier }).strict()

const inlineAsset = z
  .object({
    id: identifier,
    ownerKind: z.enum(['about', 'act-intro', 'section', 'consultation']),
    ownerId: identifier,
    bodyImageIndex: z.number().int().nonnegative().max(100_000),
    sourceUrl: z.string().min(1).max(4_096),
    filename: z.string().min(1).max(1_024),
    altText: nullableText(1_000),
    sourceObject,
  })
  .strict()

export const publicDiscussionsSourceRecordsSchema = z
  .object({
    abouts: z.array(about).max(1_000),
    aboutTranslations: z.array(aboutTranslation).max(100_000),
    acts: z.array(act).max(5_000_000),
    actRelatedTemp: z.array(scalarListItem).max(20_000_000),
    categories: z.array(dictionary).max(1_000_000),
    categoryTranslations: z.array(namedTranslation).max(5_000_000),
    comments: z.array(comment).max(50_000_000),
    consultations: z.array(consultation).max(5_000_000),
    documents: z.array(externalMirror).max(20_000_000),
    addresses: z.array(address).max(5_000_000),
    likes: z.array(like).max(100_000_000),
    sections: z.array(section).max(20_000_000),
    tags: z.array(dictionary).max(1_000_000),
    tagTranslations: z.array(tagTranslation).max(5_000_000),
    types: z.array(dictionary).max(1_000_000),
    typeTranslations: z.array(namedTranslation).max(5_000_000),
    users: z.array(externalMirror).max(20_000_000),
    aboutTranslationEdges: z.array(edge).max(100_000),
    actCategoryEdges: z.array(edge).max(5_000_000),
    actCommentEdges: z.array(edge).max(50_000_000),
    actLikeEdges: z.array(edge).max(100_000_000),
    actTagEdges: z.array(edge).max(20_000_000),
    actConsultationEdges: z.array(edge).max(20_000_000),
    actDocumentEdges: z.array(edge).max(20_000_000),
    actTypeEdges: z.array(edge).max(5_000_000),
    categoryTranslationEdges: z.array(edge).max(5_000_000),
    commentParentEdges: z.array(edge).max(50_000_000),
    commentUserEdges: z.array(edge).max(50_000_000),
    commentLikeEdges: z.array(edge).max(100_000_000),
    likeUserEdges: z.array(edge).max(100_000_000),
    sectionActEdges: z.array(edge).max(20_000_000),
    sectionCommentEdges: z.array(edge).max(50_000_000),
    sectionLikeEdges: z.array(edge).max(100_000_000),
    tagTranslationEdges: z.array(edge).max(5_000_000),
    typeTranslationEdges: z.array(edge).max(5_000_000),
    consultationAddressEdges: z.array(edge).max(5_000_000),
    inlineAssets: z.array(inlineAsset).max(20_000_000),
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

export const publicDiscussionsPhysicalTableSchema = z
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

export const publicDiscussionsSourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-public-discussions-export/v1'),
        snapshotKind: z.literal('full'),
        municipalityId: z.string().uuid(),
        featureAssignment: z.enum(['active', 'inactive']),
        coreAssignment: z
          .object({
            assignmentId: z.number().int().positive(),
            applicationVersionId: z.literal(1191),
            slug: z.literal('public-discussions'),
            status: z.enum(['active', 'inactive']),
            favorite: z.boolean(),
            migrateFromAssignmentId: z.number().int().positive().nullable(),
            createdAt: instant,
            updatedAt: instant,
          })
          .strict(),
        lineageAssignments: z
          .array(
            z
              .object({
                assignmentId: z.number().int().positive(),
                applicationVersionId: z.number().int().positive(),
                version: z.string().min(1).max(120),
                status: z.enum(['active', 'inactive', 'fallback', 'suspended']),
                migrateFromAssignmentId: z.number().int().positive().nullable(),
              })
              .strict(),
          )
          .max(100),
        sourceDatabase: z.string().min(1).max(200),
        sourceVersion: z.literal(publicDiscussionsServingVersion),
        sourceCommit: gitObject,
        sourceRootTree: gitObject,
        datamodelTreeFingerprint: gitObject,
        datamodelBlobFingerprints: z
          .object({
            'about.graphql': gitObject,
            'act.graphql': gitObject,
            'category.graphql': gitObject,
            'comment.graphql': gitObject,
            'consultation.graphql': gitObject,
            'geo.graphql': gitObject,
            'like.graphql': gitObject,
            'section.graphql': gitObject,
            'tag.graphql': gitObject,
            'type.graphql': gitObject,
            'user.graphql': gitObject,
          })
          .strict(),
        manifestBlobFingerprint: gitObject,
        schemaFingerprint: checksum,
        physicalDatabaseFingerprint: checksum,
        sourceTimezone: z.string().min(1).max(100),
        mysqlSessionTimeZone: z.string().min(1).max(100),
        timestampPolicy: z.literal('raw-and-source-timezone-instant'),
        capturedAt: instant,
        businessTableNames: z.array(physicalIdentifier).max(200),
        metadataTableNames: z.array(physicalIdentifier).max(200),
        unexpectedBusinessTables: z.array(physicalIdentifier).max(1_000),
        abandonedPrefixedTables: z.array(physicalIdentifier).max(1_000),
        relationAnomalies: z.array(z.string().min(1).max(1_000)).max(100_000),
        inlineImageScan: z
          .object({
            bodyImageSourceCount: z.number().int().nonnegative(),
            matchedAssetCount: z.number().int().nonnegative(),
            unresolvedSourceUrls: z
              .array(z.string().min(1).max(4_096))
              .max(1_000_000),
          })
          .strict(),
        sourceCounts: countRecord,
        tableChecksums: checksumRecord,
        recordsChecksum: checksum,
        objectsChecksum: checksum,
      })
      .strict(),
    schemaInventory: z.unknown(),
    physicalTables: z.array(publicDiscussionsPhysicalTableSchema).max(300),
    records: publicDiscussionsSourceRecordsSchema,
  })
  .strict()

export type PublicDiscussionsMysqlDateTime = z.infer<
  typeof publicDiscussionsMysqlDateTimeSchema
>
export type PublicDiscussionsSourceObject = z.infer<typeof sourceObject>
export type PublicDiscussionsPhysicalTable = z.infer<
  typeof publicDiscussionsPhysicalTableSchema
>
export type PublicDiscussionsSourceRecords = z.infer<
  typeof publicDiscussionsSourceRecordsSchema
>
export type PublicDiscussionsSourceExport = z.infer<
  typeof publicDiscussionsSourceExportSchema
>
