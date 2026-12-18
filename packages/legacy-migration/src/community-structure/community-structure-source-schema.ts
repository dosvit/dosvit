import { z } from 'zod'

const checksum = z.string().regex(/^[a-f0-9]{64}$/u)
const gitObject = z.string().regex(/^[a-f0-9]{40}$/u)
const identifier = z.string().min(1).max(500)
const physicalIdentifier = z.string().min(1).max(200)
const timestamp = z.string().datetime({ offset: true })
const mysqlInstant = timestamp.refine(
  (value) => /(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/u.test(value),
  'MySQL instant evidence must retain at most microsecond precision',
)
const mysqlDateTime = z
  .object({
    raw: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/u),
    instant: mysqlInstant,
  })
  .strict()
const nullableText = (maximum: number) => z.string().max(maximum).nullable()
const timestamps = {
  createdAt: mysqlDateTime,
  updatedAt: mysqlDateTime,
} as const

const physicalColumnSchema = z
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

const physicalIndexColumnSchema = z
  .object({
    name: physicalIdentifier,
    position: z.number().int().positive().max(10_000),
    prefixLength: z.number().int().nonnegative().max(65_535).nullable(),
    descending: z.boolean(),
  })
  .strict()

const physicalIndexSchema = z
  .object({
    name: physicalIdentifier,
    kind: z.enum(['primary', 'unique', 'ordinary']),
    columns: z.array(physicalIndexColumnSchema).min(1).max(1_000),
  })
  .strict()

const physicalForeignKeySchema = z
  .object({
    name: physicalIdentifier,
    columns: z.array(physicalIdentifier).min(1).max(1_000),
    referencedTable: physicalIdentifier,
    referencedColumns: z.array(physicalIdentifier).min(1).max(1_000),
    updateRule: z.string().min(1).max(100),
    deleteRule: z.string().min(1).max(100),
  })
  .strict()

export const communityStructurePhysicalTableSchema = z
  .object({
    engine: z.string().min(1).max(100),
    collation: z.string().min(1).max(200).nullable(),
    columns: z.array(physicalColumnSchema).min(1).max(10_000),
    indexes: z.array(physicalIndexSchema).max(10_000),
    foreignKeys: z.array(physicalForeignKeySchema).max(10_000),
  })
  .strict()

const unitSchema = z
  .object({
    id: identifier,
    order: z.number().int().min(-2_147_483_648).max(2_147_483_647),
    slug: nullableText(2_000),
    type: z.enum(['PERSON', 'DEPARTMENT']),
    status: z.enum(['ACTIVE', 'INACTIVE']),
    isManager: z.boolean().nullable(),
    isDeputat: z.boolean().nullable(),
    isDeputyCorps: z.boolean().nullable(),
    resigned: z.boolean().nullable(),
    displayIfResigned: z.boolean().nullable(),
    displayInTree: z.boolean().nullable(),
    birthDate: mysqlDateTime.nullable(),
    edrpou: nullableText(2_000),
    cityId: nullableText(500),
    ...timestamps,
  })
  .strict()

const unitTranslationSchema = z
  .object({
    id: identifier,
    lang: z.string().min(1).max(100),
    name: nullableText(100_000),
    surname: nullableText(100_000),
    patronymic: nullableText(100_000),
    education: nullableText(2_000_000),
    position: nullableText(100_000),
    title: nullableText(100_000),
    staffLabel: nullableText(100_000),
    description: nullableText(2_000_000),
    activity: nullableText(2_000_000),
    ...timestamps,
  })
  .strict()

const scheduleSchema = z
  .object({
    id: identifier,
    dayOfWeek: z
      .enum([
        'MONDAY',
        'TUESDAY',
        'WEDNESDAY',
        'THURSDAY',
        'FRIDAY',
        'SATURDAY',
        'SUNDAY',
      ])
      .nullable(),
    workingDays: nullableText(10_000),
    ...timestamps,
  })
  .strict()

const activitySchema = z.object({ id: identifier, ...timestamps }).strict()

const activityTranslationSchema = z
  .object({
    id: identifier,
    lang: z.string().min(1).max(100),
    name: z.string().max(100_000),
    description: z.string().max(2_000_000),
    ...timestamps,
  })
  .strict()

const authoritySchema = z
  .object({
    id: identifier,
    order: z.number().int().min(-2_147_483_648).max(2_147_483_647),
    ...timestamps,
  })
  .strict()

const authorityTranslationSchema = z
  .object({
    id: identifier,
    lang: z.string().min(1).max(100),
    name: nullableText(100_000),
    description: z.string().max(2_000_000),
    ...timestamps,
  })
  .strict()

const geocodingAddressSchema = z
  .object({
    id: identifier,
    lat: z
      .string()
      .regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u)
      .nullable(),
    lon: z
      .string()
      .regex(/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u)
      .nullable(),
    postcode: nullableText(10_000),
    country: nullableText(10_000),
    countryCode: nullableText(10_000),
    city: nullableText(10_000),
    state: nullableText(10_000),
    district: nullableText(10_000),
    street: nullableText(10_000),
    building: nullableText(10_000),
    apartment: nullableText(10_000),
    ...timestamps,
  })
  .strict()

const districtSchema = z
  .object({
    id: identifier,
    number: z.number().int().min(-2_147_483_648).max(2_147_483_647),
    ...timestamps,
  })
  .strict()

const districtAddressSchema = z
  .object({ id: identifier, ...timestamps })
  .strict()

const districtAddressTranslationSchema = z
  .object({
    id: identifier,
    lang: z.string().min(1).max(100),
    address: z.string().max(100_000),
    ...timestamps,
  })
  .strict()

const namedDictionarySchema = z
  .object({ id: identifier, title: z.string().max(100_000), ...timestamps })
  .strict()

const documentsMirrorSchema = z
  .object({
    entityId: identifier,
    id: identifier,
    ...timestamps,
  })
  .strict()

const sourceObjectSchema = z
  .object({
    storageArea: z.literal('cc-structure'),
    objectKey: z.string().min(1).max(4_096),
    sourcePath: z.string().min(1).max(10_000),
    roles: z.array(z.enum(['file', 'photo', 'report', 'report-item'])).max(4),
    byteSize: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    sha256: checksum,
    mediaType: z.string().min(3).max(255),
    contentVerified: z.literal(true),
  })
  .strict()

const fileSchema = z
  .object({
    id: identifier,
    path: z.string().max(10_000),
    filename: z.string().max(10_000),
    mimetype: z.string().max(2_000),
    encoding: z.string().max(2_000),
    size: z.number().int().nullable(),
    sourceObject: sourceObjectSchema.nullable(),
    ...timestamps,
  })
  .strict()

const unitAttachmentSchema = z
  .object({ id: identifier, ...timestamps })
  .strict()

const attachmentSchema = z
  .object({
    id: identifier,
    title: nullableText(100_000),
    ...timestamps,
  })
  .strict()

const reportSchema = z.object({ id: identifier, ...timestamps }).strict()

const reportItemSchema = z
  .object({
    id: identifier,
    ...timestamps,
  })
  .strict()

const reportItemTranslationSchema = z
  .object({
    id: identifier,
    lang: z.string().min(1).max(100),
    title: z.string().max(100_000),
    ...timestamps,
  })
  .strict()

const edgeSchema = z.object({ a: identifier, b: identifier }).strict()
const scalarListRowSchema = z
  .object({
    nodeId: identifier,
    position: z.number().int().nonnegative().max(100_000_000),
    value: z.string().max(100_000),
  })
  .strict()

export const communityStructureSourceRecordsSchema = z
  .object({
    units: z.array(unitSchema).max(1_000_000),
    unitTranslations: z.array(unitTranslationSchema).max(5_000_000),
    schedules: z.array(scheduleSchema).max(5_000_000),
    activities: z.array(activitySchema).max(5_000_000),
    activityTranslations: z.array(activityTranslationSchema).max(10_000_000),
    authorities: z.array(authoritySchema).max(5_000_000),
    authorityTranslations: z.array(authorityTranslationSchema).max(10_000_000),
    geocodingAddresses: z.array(geocodingAddressSchema).max(1_000_000),
    districts: z.array(districtSchema).max(5_000_000),
    districtAddresses: z.array(districtAddressSchema).max(10_000_000),
    districtAddressTranslations: z
      .array(districtAddressTranslationSchema)
      .max(20_000_000),
    parties: z.array(namedDictionarySchema).max(1_000_000),
    commissions: z.array(namedDictionarySchema).max(1_000_000),
    documentsConvocations: z.array(documentsMirrorSchema).max(1_000_000),
    documentsDocuments: z.array(documentsMirrorSchema).max(1_000_000),
    files: z.array(fileSchema).max(10_000_000),
    unitAttachments: z.array(unitAttachmentSchema).max(10_000_000),
    attachments: z.array(attachmentSchema).max(10_000_000),
    reports: z.array(reportSchema).max(10_000_000),
    reportItems: z.array(reportItemSchema).max(20_000_000),
    reportItemTranslations: z
      .array(reportItemTranslationSchema)
      .max(40_000_000),
    scalarLists: z
      .object({
        unitPhones: z.array(scalarListRowSchema).max(20_000_000),
        unitEmails: z.array(scalarListRowSchema).max(20_000_000),
        unitConvocations: z.array(scalarListRowSchema).max(20_000_000),
        scheduleWorkingTime: z.array(scalarListRowSchema).max(20_000_000),
      })
      .strict(),
    relations: z
      .object({
        unitActivities: z.array(edgeSchema).max(20_000_000),
        activityTranslations: z.array(edgeSchema).max(20_000_000),
        unitReportAttachments: z.array(edgeSchema).max(20_000_000),
        attachmentFiles: z.array(edgeSchema).max(20_000_000),
        unitAuthorities: z.array(edgeSchema).max(20_000_000),
        authorityTranslations: z.array(edgeSchema).max(20_000_000),
        unitDistrict: z.array(edgeSchema).max(20_000_000),
        unitDistricts: z.array(edgeSchema).max(20_000_000),
        districtAddresses: z.array(edgeSchema).max(20_000_000),
        districtAddressTranslations: z.array(edgeSchema).max(20_000_000),
        unitPhotos: z.array(edgeSchema).max(20_000_000),
        unitAttachmentFiles: z.array(edgeSchema).max(20_000_000),
        unitAddresses: z.array(edgeSchema).max(20_000_000),
        unitSchedules: z.array(edgeSchema).max(20_000_000),
        unitManagers: z.array(edgeSchema).max(20_000_000),
        departmentManagers: z.array(edgeSchema).max(20_000_000),
        unitDocuments: z.array(edgeSchema).max(20_000_000),
        unitTranslations: z.array(edgeSchema).max(20_000_000),
        unitAttachments: z.array(edgeSchema).max(20_000_000),
        reportsItems: z.array(edgeSchema).max(20_000_000),
        unitReports: z.array(edgeSchema).max(20_000_000),
        reportItemFiles: z.array(edgeSchema).max(20_000_000),
        reportItemTranslations: z.array(edgeSchema).max(20_000_000),
        unitParties: z.array(edgeSchema).max(20_000_000),
        unitCommissions: z.array(edgeSchema).max(20_000_000),
        unitDocumentsConvocations: z.array(edgeSchema).max(20_000_000),
        unitsDocumentsConvocations: z.array(edgeSchema).max(20_000_000),
      })
      .strict(),
  })
  .strict()

const sourceCountsSchema = z
  .object({
    Unit: z.number().int().nonnegative(),
    UnitTranslation: z.number().int().nonnegative(),
    Schedule: z.number().int().nonnegative(),
    Activity: z.number().int().nonnegative(),
    ActivityTranslation: z.number().int().nonnegative(),
    Authority: z.number().int().nonnegative(),
    AuthorityTranslation: z.number().int().nonnegative(),
    GeocodingAddress: z.number().int().nonnegative(),
    District: z.number().int().nonnegative(),
    DistrictAddress: z.number().int().nonnegative(),
    DistrictAddressTranslation: z.number().int().nonnegative(),
    Party: z.number().int().nonnegative(),
    Commission: z.number().int().nonnegative(),
    DocumentsConvocation: z.number().int().nonnegative(),
    DocumentsDocument: z.number().int().nonnegative(),
    File: z.number().int().nonnegative(),
    UnitAttachment: z.number().int().nonnegative(),
    Attachment: z.number().int().nonnegative(),
    Report: z.number().int().nonnegative(),
    ReportItem: z.number().int().nonnegative(),
    ReportItemTranslation: z.number().int().nonnegative(),
    Unit_phones: z.number().int().nonnegative(),
    Unit_emails: z.number().int().nonnegative(),
    Unit_convocation: z.number().int().nonnegative(),
    Schedule_workingTime: z.number().int().nonnegative(),
    _ActivityToUnit: z.number().int().nonnegative(),
    _ActivityTranslation: z.number().int().nonnegative(),
    _UnitReportAttachments: z.number().int().nonnegative(),
    _AttachmentFile: z.number().int().nonnegative(),
    _AuthorityToUnit: z.number().int().nonnegative(),
    _AuthorityTranslation: z.number().int().nonnegative(),
    _District: z.number().int().nonnegative(),
    _Dostricts: z.number().int().nonnegative(),
    _DistrictToDistrictAddress: z.number().int().nonnegative(),
    _DistrictAddressTranslation: z.number().int().nonnegative(),
    _UnitPhoto: z.number().int().nonnegative(),
    _FileToUnitAttachment: z.number().int().nonnegative(),
    _UnitGeoPoint: z.number().int().nonnegative(),
    _ScheduleToUnit: z.number().int().nonnegative(),
    _Manage: z.number().int().nonnegative(),
    _DepartmentManager: z.number().int().nonnegative(),
    _UnitToDocumentsDocument: z.number().int().nonnegative(),
    _UnitTranslation: z.number().int().nonnegative(),
    _UnitAttachments: z.number().int().nonnegative(),
    _ReportItem: z.number().int().nonnegative(),
    _UnitReport: z.number().int().nonnegative(),
    _FileToReportItem: z.number().int().nonnegative(),
    _ReportItemTranslation: z.number().int().nonnegative(),
    _UnitParty: z.number().int().nonnegative(),
    _UnitCommission: z.number().int().nonnegative(),
    _UnitToDocumentsConvocation: z.number().int().nonnegative(),
    _UnitsToDocumentsConvocation: z.number().int().nonnegative(),
  })
  .strict()

export const communityStructureSourceExportSchema = z
  .object({
    manifest: z
      .object({
        format: z.literal('dosvit-community-structure-export/v1'),
        snapshotKind: z.literal('full'),
        collectorVersion: z.string().min(1).max(120),
        snapshotIsolation: z.literal('REPEATABLE READ'),
        municipalityId: z.string().uuid(),
        featureAssignment: z.enum(['active', 'inactive']),
        coreAssignment: z
          .object({
            assignmentId: z.number().int().positive(),
            applicationVersionId: z.number().int().positive(),
            applicationRegistrationId: z.string().uuid(),
            slug: z.literal('cc-structure'),
            status: z.enum(['active', 'inactive']),
            favorite: z.boolean(),
            createdAt: timestamp,
            updatedAt: timestamp,
          })
          .strict(),
        rolloutHistory: z
          .array(
            z
              .object({
                assignmentId: z.number().int().positive(),
                applicationVersionId: z.number().int().positive(),
                version: z.string().min(1).max(120),
                status: z.enum(['fallback', 'suspended']),
              })
              .strict(),
          )
          .max(1_000),
        sourceDatabase: z.string().min(1).max(200),
        sourceVersion: z.string().min(1).max(120),
        sourceCommit: gitObject,
        sourceRootTree: gitObject,
        capturedAt: timestamp,
        sourceTimezone: z.string().min(1).max(100),
        mysqlSessionTimeZone: z.string().min(1).max(100),
        datamodelTreeFingerprint: gitObject,
        datamodelBlobFingerprints: z.record(
          z.string().min(1).max(200),
          gitObject,
        ),
        schemaFamily: z.enum([
          'serving-beta15',
          'serving-beta17',
          'serving-beta20',
          'serving-beta21',
        ]),
        schemaVariant: z.enum([
          'beta15-base',
          'beta17-dictionaries',
          'beta20-dual-convocation-relations',
          'beta21-clean',
          'beta21-retained-beta20-relation',
        ]),
        schemaFingerprint: checksum,
        logicalTableNames: z.array(physicalIdentifier).max(200),
        physicalDatabaseFingerprint: checksum,
        physicalTableFingerprints: z.record(physicalIdentifier, checksum),
        physicalTables: z.record(
          physicalIdentifier,
          communityStructurePhysicalTableSchema,
        ),
        tableNames: z.array(physicalIdentifier).max(1_000),
        abandonedPrefixedTables: z.array(physicalIdentifier).max(1_000),
        migrationMetadataTables: z.array(physicalIdentifier).max(1_000),
        unexpectedBusinessTables: z.array(physicalIdentifier).max(1_000),
        sourceCounts: sourceCountsSchema,
        sourceTableChecksums: z.record(physicalIdentifier, checksum),
        recordsChecksum: checksum,
        objectsChecksum: checksum,
      })
      .strict(),
    records: communityStructureSourceRecordsSchema,
  })
  .strict()

export type CommunityStructureSourceExport = z.infer<
  typeof communityStructureSourceExportSchema
>
export type CommunityStructureSourceRecords =
  CommunityStructureSourceExport['records']
export type CommunityStructureSourceObject = z.infer<typeof sourceObjectSchema>
export type CommunityStructurePhysicalTable = z.infer<
  typeof communityStructurePhysicalTableSchema
>
