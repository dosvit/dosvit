import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

const identifierSchema = z.string().uuid()
const timestampSchema = z.string().datetime({ offset: true })
const nullableTimestampSchema = timestampSchema.nullable()
const revisionSchema = z.number().int().min(0).max(2_147_483_647)
const emptyInputSchema = z.object({}).strict()

const httpsUrlSchema = z
  .string()
  .url()
  .max(4_096)
  .refine((value) => {
    try {
      const url = new URL(value)
      return (
        url.protocol === 'https:' && url.username === '' && url.password === ''
      )
    } catch {
      return false
    }
  }, 'Expected an HTTPS URL without embedded credentials.')

/** Financial values cross every JavaScript boundary as canonical strings. */
export const openBudgetDecimalSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/u, 'Expected a non-negative decimal.')

export const openBudgetModeSchema = z.enum(['local', 'official'])
export const openBudgetClassifierTypeSchema = z.enum(['income', 'expenditure'])
export const openBudgetAttachmentMediaTypes = [
  'application/msword',
  'application/pdf',
  'application/vnd.ms-excel',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const

export const openBudgetPeriodKeySchema = z
  .object({
    year: z.number().int().min(1970).max(2200),
    quarter: z.number().int().min(1).max(4),
  })
  .strict()

const periodIndex = (period: {
  readonly year: number
  readonly quarter: number
}) => period.year * 4 + period.quarter - 1

export const openBudgetPageInputSchema = z
  .object({
    from: openBudgetPeriodKeySchema.optional(),
    to: openBudgetPeriodKeySchema.optional(),
  })
  .strict()
  .superRefine((input, context) => {
    if (
      input.from !== undefined &&
      input.to !== undefined &&
      periodIndex(input.from) > periodIndex(input.to)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'Range end must not be earlier than range start.',
      })
    }
  })

export const openBudgetSettingsSchema = z
  .object({
    mode: openBudgetModeSchema,
    officialBudgetId: z.string().trim().min(1).max(200).nullable(),
    titleText: z.string().trim().min(1).max(200).nullable(),
    relatedDocumentsTagId: identifierSchema.nullable(),
    responsibleUnitId: identifierSchema.nullable(),
    showParticipationBudget: z.boolean(),
    revision: revisionSchema,
  })
  .strict()
  .superRefine((settings, context) => {
    if (settings.mode === 'official' && settings.officialBudgetId === null) {
      context.addIssue({
        code: 'custom',
        path: ['officialBudgetId'],
        message: 'Official mode requires a budget identifier.',
      })
    }
  })

export const openBudgetSettingsUpdateSchema = z
  .object({
    expectedRevision: revisionSchema,
    mode: openBudgetModeSchema,
    officialBudgetId: z.string().trim().min(1).max(200).nullable(),
    titleText: z.string().trim().min(1).max(200).nullable(),
    relatedDocumentsTagId: identifierSchema.nullable(),
    responsibleUnitId: identifierSchema.nullable(),
    showParticipationBudget: z.boolean(),
    attachmentObjectIds: z.array(identifierSchema).max(10).optional(),
  })
  .strict()
  .superRefine((settings, context) => {
    if (settings.mode === 'official' && settings.officialBudgetId === null) {
      context.addIssue({
        code: 'custom',
        path: ['officialBudgetId'],
        message: 'Official mode requires a budget identifier.',
      })
    }
    if (
      settings.attachmentObjectIds !== undefined &&
      new Set(settings.attachmentObjectIds).size !==
        settings.attachmentObjectIds.length
    ) {
      context.addIssue({
        code: 'custom',
        path: ['attachmentObjectIds'],
        message: 'An Open Budget attachment may be selected only once.',
      })
    }
  })

export const openBudgetAttachmentSchema = z
  .object({
    objectId: identifierSchema,
    originalName: z.string().trim().min(1).max(1_024),
    mediaType: z.enum(openBudgetAttachmentMediaTypes),
    sizeBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    sort: z.number().int().min(0).max(9),
  })
  .strict()

export const openBudgetAttachmentDownloadInputSchema = z
  .object({ objectId: identifierSchema })
  .strict()

export const openBudgetAttachmentDownloadSchema = z
  .object({
    url: z.url().max(4_096),
    originalName: z.string().trim().min(1).max(1_024),
    mediaType: z.string().trim().min(1).max(255),
    sizeBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    expiresAt: timestampSchema,
  })
  .strict()

export const openBudgetPeriodSchema = openBudgetPeriodKeySchema.extend({
  id: identifierSchema,
  revision: revisionSchema,
  updatedAt: timestampSchema,
})

export const openBudgetValuePointSchema = z
  .object({
    period: openBudgetPeriodKeySchema,
    plan: openBudgetDecimalSchema,
    fact: openBudgetDecimalSchema,
  })
  .strict()

export const openBudgetEntrySchema = z
  .object({
    id: identifierSchema,
    code: z.string().trim().min(1).max(100).nullable(),
    name: z.string().trim().min(1).max(500),
    groupCode: z.string().trim().min(1).max(100).nullable(),
    groupName: z.string().trim().min(1).max(500).nullable(),
    isTransfer: z.boolean(),
    sortOrder: z.number().int().min(0).max(2_147_483_647),
    values: z.array(openBudgetValuePointSchema).max(924),
  })
  .strict()
  .superRefine((entry, context) => {
    if ((entry.groupCode === null) !== (entry.groupName === null)) {
      context.addIssue({
        code: 'custom',
        path: ['groupName'],
        message: 'Group code and name must both be set or both be null.',
      })
    }
  })

export const openBudgetClassifierSchema = z
  .object({
    id: identifierSchema,
    type: openBudgetClassifierTypeSchema,
    code: z.string().trim().min(1).max(100).nullable(),
    name: z.string().trim().min(1).max(500),
    alias: z.string().trim().min(1).max(500).nullable(),
    isDefault: z.boolean(),
    isTotal: z.boolean(),
    isProfitable: z.boolean(),
    sortOrder: z.number().int().min(0).max(2_147_483_647),
    entries: z.array(openBudgetEntrySchema).max(5_000),
  })
  .strict()

export const openBudgetOfficialProjectionSchema = z
  .object({
    budgetId: z.string().trim().min(1).max(200),
    title: z.string().trim().min(1).max(1_000),
    periodLabel: z.string().trim().min(1).max(200),
    currency: z.string().trim().min(1).max(16),
    incomePlan: openBudgetDecimalSchema,
    incomeFact: openBudgetDecimalSchema,
    expenditurePlan: openBudgetDecimalSchema,
    expenditureFact: openBudgetDecimalSchema,
    externalUrl: httpsUrlSchema,
    sourceUpdatedAt: nullableTimestampSchema,
    fetchedAt: timestampSchema,
  })
  .strict()

export const openBudgetPublicPageSchema = z
  .object({
    settings: openBudgetSettingsSchema,
    attachments: z.array(openBudgetAttachmentSchema).max(10),
    availablePeriods: z.array(openBudgetPeriodSchema).max(924),
    classifiers: z.array(openBudgetClassifierSchema).max(100),
    officialProjection: openBudgetOfficialProjectionSchema.nullable(),
  })
  .strict()

const localEntryInputSchema = z
  .object({
    id: identifierSchema,
    code: z.string().trim().min(1).max(100).nullable(),
    name: z.string().trim().min(1).max(500),
    groupCode: z.string().trim().min(1).max(100).nullable(),
    groupName: z.string().trim().min(1).max(500).nullable(),
    isTransfer: z.boolean(),
    sortOrder: z.number().int().min(0).max(2_147_483_647),
    plan: openBudgetDecimalSchema,
    fact: openBudgetDecimalSchema,
  })
  .strict()
  .superRefine((entry, context) => {
    if ((entry.groupCode === null) !== (entry.groupName === null)) {
      context.addIssue({
        code: 'custom',
        path: ['groupName'],
        message: 'Group code and name must both be set or both be null.',
      })
    }
  })

const localClassifierInputSchema = z
  .object({
    id: identifierSchema,
    type: openBudgetClassifierTypeSchema,
    code: z.string().trim().min(1).max(100).nullable(),
    name: z.string().trim().min(1).max(500),
    alias: z.string().trim().min(1).max(500).nullable(),
    isDefault: z.boolean(),
    isTotal: z.boolean(),
    isProfitable: z.boolean(),
    sortOrder: z.number().int().min(0).max(2_147_483_647),
    entries: z.array(localEntryInputSchema).min(1).max(5_000),
  })
  .strict()

export const openBudgetReplacePeriodInputSchema = z
  .object({
    period: openBudgetPeriodKeySchema,
    expectedRevision: revisionSchema.nullable(),
    classifiers: z.array(localClassifierInputSchema).min(1).max(100),
  })
  .strict()
  .superRefine((input, context) => {
    const classifierIds = new Set<string>()
    const entryIds = new Set<string>()
    input.classifiers.forEach((classifier, classifierIndex) => {
      if (classifierIds.has(classifier.id)) {
        context.addIssue({
          code: 'custom',
          path: ['classifiers', classifierIndex, 'id'],
          message: 'Classifier IDs must be unique.',
        })
      }
      classifierIds.add(classifier.id)
      classifier.entries.forEach((entry, entryIndex) => {
        if (entryIds.has(entry.id)) {
          context.addIssue({
            code: 'custom',
            path: ['classifiers', classifierIndex, 'entries', entryIndex, 'id'],
            message: 'Entry IDs must be unique across the period.',
          })
        }
        entryIds.add(entry.id)
      })
    })
  })

export const openBudgetReplacePeriodResultSchema = z
  .object({
    period: openBudgetPeriodSchema,
    classifierCount: z.number().int().min(0),
    entryCount: z.number().int().min(0),
    valueCount: z.number().int().min(0),
  })
  .strict()

export const openBudgetDeletePeriodInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

export const openBudgetDeletePeriodResultSchema = z
  .object({ deleted: z.literal(true) })
  .strict()

export const openBudgetAdminOverviewSchema = z
  .object({
    settings: openBudgetSettingsSchema,
    attachments: z.array(openBudgetAttachmentSchema).max(10),
    periods: z.array(openBudgetPeriodSchema).max(924),
    classifierCount: z.number().int().min(0),
    entryCount: z.number().int().min(0),
    valueCount: z.number().int().min(0),
    officialProjection: openBudgetOfficialProjectionSchema.nullable(),
  })
  .strict()

export const openBudgetSyncAcceptedSchema = z
  .object({ queued: z.literal(true) })
  .strict()

export type OpenBudgetMode = z.infer<typeof openBudgetModeSchema>
export type OpenBudgetAttachmentMediaType =
  (typeof openBudgetAttachmentMediaTypes)[number]
export type OpenBudgetClassifierType = z.infer<
  typeof openBudgetClassifierTypeSchema
>
export type OpenBudgetPeriodKey = z.infer<typeof openBudgetPeriodKeySchema>
export type OpenBudgetPageInput = z.infer<typeof openBudgetPageInputSchema>
export type OpenBudgetSettings = z.infer<typeof openBudgetSettingsSchema>
export type OpenBudgetSettingsUpdate = z.infer<
  typeof openBudgetSettingsUpdateSchema
>
export type OpenBudgetAttachment = z.infer<typeof openBudgetAttachmentSchema>
export type OpenBudgetAttachmentDownloadInput = z.infer<
  typeof openBudgetAttachmentDownloadInputSchema
>
export type OpenBudgetAttachmentDownload = z.infer<
  typeof openBudgetAttachmentDownloadSchema
>
export type OpenBudgetPeriod = z.infer<typeof openBudgetPeriodSchema>
export type OpenBudgetClassifier = z.infer<typeof openBudgetClassifierSchema>
export type OpenBudgetOfficialProjection = z.infer<
  typeof openBudgetOfficialProjectionSchema
>
export type OpenBudgetPublicPage = z.infer<typeof openBudgetPublicPageSchema>
export type OpenBudgetReplacePeriodInput = z.infer<
  typeof openBudgetReplacePeriodInputSchema
>
export type OpenBudgetReplacePeriodResult = z.infer<
  typeof openBudgetReplacePeriodResultSchema
>
export type OpenBudgetDeletePeriodInput = z.infer<
  typeof openBudgetDeletePeriodInputSchema
>
export type OpenBudgetAdminOverview = z.infer<
  typeof openBudgetAdminOverviewSchema
>
export type OpenBudgetSyncAccepted = z.infer<
  typeof openBudgetSyncAcceptedSchema
>

const publicErrors = {
  NOT_FOUND: { message: 'Open Budget is disabled or unavailable.' },
} as const
const attachmentErrors = {
  ...publicErrors,
  SERVICE_UNAVAILABLE: {
    message: 'The Open Budget attachment is temporarily unavailable.',
  },
} as const
const adminErrors = {
  ...publicErrors,
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Open Budget permission is required.' },
} as const
const mutationErrors = {
  ...adminErrors,
  CONFLICT: { message: 'Open Budget data changed concurrently.' },
} as const
const synchronizationErrors = {
  ...adminErrors,
  SERVICE_UNAVAILABLE: {
    message: 'Open Budget synchronization is temporarily unavailable.',
  },
} as const

export const openBudgetContract = {
  public: {
    page: oc
      .errors(publicErrors)
      .input(openBudgetPageInputSchema)
      .output(openBudgetPublicPageSchema),
    downloadAttachment: oc
      .errors(attachmentErrors)
      .input(openBudgetAttachmentDownloadInputSchema)
      .output(openBudgetAttachmentDownloadSchema),
  },
  admin: {
    overview: oc
      .errors(adminErrors)
      .input(emptyInputSchema)
      .output(openBudgetAdminOverviewSchema),
    updateSettings: oc
      .errors(mutationErrors)
      .input(openBudgetSettingsUpdateSchema)
      .output(openBudgetSettingsSchema),
    replaceLocalPeriod: oc
      .errors(mutationErrors)
      .input(openBudgetReplacePeriodInputSchema)
      .output(openBudgetReplacePeriodResultSchema),
    deleteLocalPeriod: oc
      .errors(mutationErrors)
      .input(openBudgetDeletePeriodInputSchema)
      .output(openBudgetDeletePeriodResultSchema),
    requestOfficialSync: oc
      .errors(synchronizationErrors)
      .input(emptyInputSchema)
      .output(openBudgetSyncAcceptedSchema),
  },
}

export type OpenBudgetContractClient = ContractRouterClient<
  typeof openBudgetContract
>
