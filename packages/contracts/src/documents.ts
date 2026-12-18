import { oc } from '@orpc/contract'
import { z } from 'zod'

const identifierSchema = z.string().uuid()
const timestampSchema = z.string().datetime({ offset: true })
const dateSchema = z.iso.date()
const titleSchema = z.string().trim().min(1).max(400)
const nullableText = (maximum: number) =>
  z.string().trim().min(1).max(maximum).nullable()
const filterIdentifiersSchema = z.array(identifierSchema).max(100)

export const documentColorSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/, 'Color must be a six-digit hexadecimal value.')
  .nullable()

export const documentLifecycleStateSchema = z.enum([
  'draft',
  'published',
  'archived',
])

export const documentStoredObjectStateSchema = z.enum([
  'pending',
  'ready',
  'retired',
  'deleted',
])

export const documentFileRoleSchema = z.enum(['main', 'attachment'])

export const documentTypeSchema = z
  .object({
    id: identifierSchema,
    title: z.string().trim().min(1).max(200),
    color: documentColorSchema,
    sortOrder: z.number().int().min(0),
    isActive: z.boolean(),
  })
  .strict()

export const documentBusinessStatusSchema = z
  .object({
    id: identifierSchema,
    title: z.string().trim().min(1).max(200),
    color: documentColorSchema,
    isActive: z.boolean(),
  })
  .strict()

export const documentCategorySchema = z
  .object({
    id: identifierSchema,
    title: z.string().trim().min(1).max(200),
    sortOrder: z.number().int().min(0),
    isActive: z.boolean(),
  })
  .strict()

export const documentTagSchema = z
  .object({
    id: identifierSchema,
    title: z.string().trim().min(1).max(200),
    color: documentColorSchema,
    isActive: z.boolean(),
  })
  .strict()

export const documentKeywordSchema = z
  .object({
    id: identifierSchema,
    title: z.string().trim().min(1).max(200),
  })
  .strict()

export const documentConvocationSchema = z
  .object({
    id: identifierSchema,
    title: z.string().trim().min(1).max(200),
    sortOrder: z.number().int().min(0).nullable(),
  })
  .strict()

export const documentSessionSchema = z
  .object({
    id: identifierSchema,
    title: z.string().trim().min(1).max(200),
    sortOrder: z.number().int().min(0).nullable(),
    convocation: documentConvocationSchema.nullable(),
  })
  .strict()

export const documentStoredObjectSchema = z
  .object({
    id: identifierSchema,
    originalName: z.string().trim().min(1).max(1_024),
    mediaType: z.string().trim().min(1).max(255),
    sizeBytes: z.number().int().min(0),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    state: documentStoredObjectStateSchema,
  })
  .strict()

export const documentFileRelationSchema = z
  .object({
    id: identifierSchema,
    role: documentFileRoleSchema,
    title: nullableText(400),
    sortOrder: z.number().int().min(0),
    object: documentStoredObjectSchema.nullable(),
  })
  .strict()

const documentSummaryShape = {
  id: identifierSchema,
  number: nullableText(35),
  title: titleSchema,
  type: documentTypeSchema,
  businessStatus: documentBusinessStatusSchema,
  category: documentCategorySchema.nullable(),
  tags: z.array(documentTagSchema),
  session: documentSessionSchema.nullable(),
  convocation: documentConvocationSchema.nullable(),
  publicationDate: dateSchema,
  acceptedOn: dateSchema.nullable(),
  expiresOn: dateSchema.nullable(),
  publicPath: z.string().startsWith('/documents/').max(300),
} as const

export const documentSummarySchema = z.object(documentSummaryShape).strict()

export const documentReferenceSchema = z
  .object({
    id: identifierSchema,
    number: nullableText(35),
    title: titleSchema,
    type: documentTypeSchema,
    publicationDate: dateSchema,
    publicPath: z.string().startsWith('/documents/').max(300),
  })
  .strict()

export const documentPublicDetailSchema = z
  .object({
    ...documentSummaryShape,
    responsibleUnitId: identifierSchema.nullable(),
    keywords: z.array(documentKeywordSchema),
    files: z.array(documentFileRelationSchema),
    related: z.array(documentSummarySchema),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const documentAdminItemSchema = z
  .object({
    ...documentSummaryShape,
    state: documentLifecycleStateSchema,
    archivedAt: timestampSchema.nullable(),
    /** Archived and linked to by no other document — the server's rule. */
    removable: z.boolean(),
    updatedAt: timestampSchema,
  })
  .strict()

export const documentAdminDetailSchema = z
  .object({
    ...documentSummaryShape,
    state: documentLifecycleStateSchema,
    responsibleUnitId: identifierSchema.nullable(),
    keywords: z.array(documentKeywordSchema),
    files: z.array(documentFileRelationSchema),
    related: z.array(documentSummarySchema),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    archivedAt: timestampSchema.nullable(),
  })
  .strict()

export const documentFileRelationWriteSchema = z
  .object({
    id: identifierSchema.optional(),
    objectId: identifierSchema.nullable(),
    role: documentFileRoleSchema,
    title: nullableText(400),
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()
  .refine((file) => file.objectId !== null || file.id !== undefined, {
    message: 'Only a retained legacy file relation may omit its object.',
    path: ['objectId'],
  })

const documentWriteShape = {
  number: nullableText(35),
  title: titleSchema,
  typeId: identifierSchema,
  businessStatusId: identifierSchema,
  categoryId: identifierSchema.nullable(),
  tagIds: filterIdentifiersSchema,
  keywordIds: filterIdentifiersSchema,
  sessionId: identifierSchema.nullable(),
  convocationId: identifierSchema.nullable(),
  responsibleUnitId: identifierSchema.nullable(),
  publicationDate: dateSchema,
  acceptedOn: dateSchema.nullable(),
  expiresOn: dateSchema.nullable(),
  files: z.array(documentFileRelationWriteSchema).max(10),
  relatedDocumentIds: z.array(identifierSchema).max(100),
} as const

const validateDocumentWrite = (
  document: {
    readonly acceptedOn: string | null
    readonly expiresOn: string | null
    readonly tagIds: readonly string[]
    readonly keywordIds: readonly string[]
    readonly files: readonly {
      readonly id?: string | undefined
      readonly objectId: string | null
      readonly role: 'main' | 'attachment'
    }[]
    readonly relatedDocumentIds: readonly string[]
  },
  context: z.RefinementCtx,
): void => {
  if (
    document.acceptedOn &&
    document.expiresOn &&
    document.expiresOn.localeCompare(document.acceptedOn) < 0
  ) {
    context.addIssue({
      code: 'custom',
      path: ['expiresOn'],
      message: 'Expiry date cannot be before acceptance date.',
    })
  }

  const uniqueFields = [
    ['tagIds', document.tagIds],
    ['keywordIds', document.keywordIds],
    ['relatedDocumentIds', document.relatedDocumentIds],
  ] as const
  for (const [field, ids] of uniqueFields) {
    if (new Set(ids).size !== ids.length) {
      context.addIssue({
        code: 'custom',
        path: [field],
        message: `${field} must contain unique IDs.`,
      })
    }
  }

  if (document.files.filter((file) => file.role === 'main').length > 1) {
    context.addIssue({
      code: 'custom',
      path: ['files'],
      message: 'A document can have at most one main file.',
    })
  }

  const relationIds = document.files.flatMap((file) =>
    file.id ? [file.id] : [],
  )
  const objectIds = document.files.flatMap((file) =>
    file.objectId ? [file.objectId] : [],
  )
  if (new Set(relationIds).size !== relationIds.length) {
    context.addIssue({
      code: 'custom',
      path: ['files'],
      message: 'File relation IDs must be unique.',
    })
  }
  if (new Set(objectIds).size !== objectIds.length) {
    context.addIssue({
      code: 'custom',
      path: ['files'],
      message: 'A stored object can be linked only once per document.',
    })
  }
}

export const documentWriteSchema = z
  .object(documentWriteShape)
  .strict()
  .superRefine(validateDocumentWrite)

export const documentUpdateSchema = z
  .object({
    id: identifierSchema,
    ...documentWriteShape,
  })
  .strict()
  .superRefine((document, context) => {
    validateDocumentWrite(document, context)
    if (document.relatedDocumentIds.includes(document.id)) {
      context.addIssue({
        code: 'custom',
        path: ['relatedDocumentIds'],
        message: 'A document cannot relate to itself.',
      })
    }
  })

export const documentOrderSchema = z.enum([
  'publication-desc',
  'publication-asc',
  'number-asc',
  'number-desc',
])

const publicListShape = {
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(50),
  search: z.string().trim().min(1).max(200).optional(),
  typeIds: filterIdentifiersSchema.default([]),
  businessStatusIds: filterIdentifiersSchema.default([]),
  categoryIds: filterIdentifiersSchema.default([]),
  tagIds: filterIdentifiersSchema.default([]),
  sessionIds: filterIdentifiersSchema.default([]),
  convocationIds: filterIdentifiersSchema.default([]),
  publicationFrom: dateSchema.optional(),
  publicationTo: dateSchema.optional(),
  acceptedFrom: dateSchema.optional(),
  acceptedTo: dateSchema.optional(),
  expiresFrom: dateSchema.optional(),
  expiresTo: dateSchema.optional(),
  order: documentOrderSchema.default('publication-desc'),
} as const

const validateRanges = (
  input: Readonly<Record<string, unknown>>,
  context: z.RefinementCtx,
): void => {
  const ranges = [
    ['publicationFrom', 'publicationTo'],
    ['acceptedFrom', 'acceptedTo'],
    ['expiresFrom', 'expiresTo'],
  ] as const
  for (const [fromField, toField] of ranges) {
    const from = input[fromField]
    const to = input[toField]
    if (typeof from === 'string' && typeof to === 'string' && from > to) {
      context.addIssue({
        code: 'custom',
        path: [toField],
        message: `${toField} cannot be before ${fromField}.`,
      })
    }
  }
}

export const documentPublicListInputSchema = z
  .object(publicListShape)
  .strict()
  .superRefine(validateRanges)

export const documentAdminListInputSchema = z
  .object({
    ...publicListShape,
    states: z.array(documentLifecycleStateSchema).max(3).default([]),
  })
  .strict()
  .superRefine(validateRanges)

export const documentListSchema = z
  .object({
    items: z.array(documentSummarySchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
  })
  .strict()

export const documentAdminListSchema = z
  .object({
    items: z.array(documentAdminItemSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
  })
  .strict()

const facetValueSchema = z
  .object({
    id: identifierSchema,
    label: z.string().trim().min(1).max(400),
    count: z.number().int().min(1),
  })
  .strict()

export const documentFacetsSchema = z
  .object({
    types: z.array(facetValueSchema),
    businessStatuses: z.array(facetValueSchema),
    categories: z.array(facetValueSchema),
    tags: z.array(facetValueSchema),
    sessions: z.array(facetValueSchema),
    convocations: z.array(facetValueSchema),
  })
  .strict()

export const documentOverviewSchema = z.array(
  z
    .object({
      type: documentTypeSchema,
      items: z.array(documentSummarySchema).max(4),
    })
    .strict(),
)

export const documentAdminReferencesSchema = z
  .object({
    types: z.array(documentTypeSchema),
    businessStatuses: z.array(documentBusinessStatusSchema),
    categories: z.array(documentCategorySchema),
    tags: z.array(documentTagSchema),
    keywords: z.array(documentKeywordSchema),
    convocations: z.array(documentConvocationSchema),
    sessions: z.array(documentSessionSchema),
  })
  .strict()

export const documentArchiveSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(160)
  .regex(
    /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/,
    'Slug may contain lowercase Latin letters, digits, hyphens, and underscores.',
  )

export const documentArchiveSummarySchema = z
  .object({
    id: identifierSchema,
    slug: documentArchiveSlugSchema,
    title: z.string().trim().min(1).max(400),
    year: z.number().int().min(1900).max(2200).nullable(),
    sortOrder: z.number().int().min(0),
    state: documentLifecycleStateSchema,
    fileCount: z.number().int().min(0),
  })
  .strict()

export const documentArchiveDirectorySchema = z
  .object({
    id: identifierSchema,
    parentId: identifierSchema.nullable(),
    sortOrder: z.number().int().min(0),
  })
  .strict()

export const documentArchiveFileSchema = z
  .object({
    id: identifierSchema,
    directoryId: identifierSchema.nullable(),
    sortOrder: z.number().int().min(0),
    object: documentStoredObjectSchema.nullable(),
  })
  .strict()

export const documentArchiveDetailSchema = documentArchiveSummarySchema
  .extend({
    directories: z.array(documentArchiveDirectorySchema),
    files: z.array(documentArchiveFileSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
    archivedAt: timestampSchema.nullable(),
  })
  .strict()

export const documentArchiveDirectoryWriteSchema = z
  .object({
    id: identifierSchema.optional(),
    parentId: identifierSchema.nullable(),
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()

export const documentArchiveFileWriteSchema = z
  .object({
    id: identifierSchema.optional(),
    directoryId: identifierSchema.nullable(),
    objectId: identifierSchema.nullable(),
    sortOrder: z.number().int().min(0).max(1_000_000),
  })
  .strict()
  .refine((file) => file.objectId !== null || file.id !== undefined, {
    message: 'Only a retained legacy archive file may omit its object.',
    path: ['objectId'],
  })

const documentArchiveWriteShape = {
  slug: documentArchiveSlugSchema,
  title: z.string().trim().min(1).max(400),
  year: z.number().int().min(1900).max(2200).nullable(),
  sortOrder: z.number().int().min(0).max(1_000_000),
  directories: z.array(documentArchiveDirectoryWriteSchema).max(500),
  files: z.array(documentArchiveFileWriteSchema).min(1).max(500),
} as const

const validateArchiveWrite = (
  archive: {
    readonly directories: readonly {
      readonly id?: string | undefined
      readonly parentId: string | null
    }[]
    readonly files: readonly {
      readonly id?: string | undefined
      readonly directoryId: string | null
      readonly objectId: string | null
    }[]
  },
  context: z.RefinementCtx,
): void => {
  const directoryIds = archive.directories.flatMap((value) =>
    value.id ? [value.id] : [],
  )
  const fileIds = archive.files.flatMap((value) => (value.id ? [value.id] : []))
  const objectIds = archive.files.flatMap((value) =>
    value.objectId ? [value.objectId] : [],
  )
  for (const [path, ids] of [
    ['directories', directoryIds],
    ['files', fileIds],
    ['files', objectIds],
  ] as const) {
    if (new Set(ids).size !== ids.length) {
      context.addIssue({
        code: 'custom',
        path: [path],
        message: `Archive ${path} must have unique identities.`,
      })
    }
  }

  const retainedDirectories = new Set(directoryIds)
  const parentByDirectory = new Map(
    archive.directories.flatMap((directory) =>
      directory.id ? [[directory.id, directory.parentId] as const] : [],
    ),
  )
  for (const directory of archive.directories) {
    if (directory.id && directory.parentId === directory.id) {
      context.addIssue({
        code: 'custom',
        path: ['directories'],
        message: 'An archive directory cannot be its own parent.',
      })
    }
    if (directory.parentId && !retainedDirectories.has(directory.parentId)) {
      context.addIssue({
        code: 'custom',
        path: ['directories'],
        message:
          'Archive directory parents must be retained in the same archive.',
      })
    }
  }
  for (const directoryId of parentByDirectory.keys()) {
    const path = new Set<string>()
    let currentId: string | null = directoryId
    while (currentId) {
      if (path.has(currentId)) {
        context.addIssue({
          code: 'custom',
          path: ['directories'],
          message: 'Archive directory hierarchy cannot contain a cycle.',
        })
        break
      }
      path.add(currentId)
      currentId = parentByDirectory.get(currentId) ?? null
    }
  }
  for (const file of archive.files) {
    if (file.directoryId && !retainedDirectories.has(file.directoryId)) {
      context.addIssue({
        code: 'custom',
        path: ['files'],
        message: 'Archive files must reference a retained directory.',
      })
    }
  }
}

export const documentArchiveWriteSchema = z
  .object(documentArchiveWriteShape)
  .strict()
  .superRefine(validateArchiveWrite)

export const documentArchiveUpdateSchema = z
  .object({
    id: identifierSchema,
    ...documentArchiveWriteShape,
  })
  .strict()
  .superRefine(validateArchiveWrite)

export const documentTypeWriteSchema = documentTypeSchema.omit({ id: true })
export const documentTypeUpdateSchema = documentTypeSchema
export const documentBusinessStatusWriteSchema =
  documentBusinessStatusSchema.omit({ id: true })
export const documentBusinessStatusUpdateSchema = documentBusinessStatusSchema
export const documentCategoryWriteSchema = documentCategorySchema.omit({
  id: true,
})
export const documentCategoryUpdateSchema = documentCategorySchema
export const documentTagWriteSchema = documentTagSchema.omit({ id: true })
export const documentTagUpdateSchema = documentTagSchema
export const documentKeywordWriteSchema = documentKeywordSchema.omit({
  id: true,
})
export const documentKeywordUpdateSchema = documentKeywordSchema
export const documentConvocationWriteSchema = documentConvocationSchema.omit({
  id: true,
})
export const documentConvocationUpdateSchema = documentConvocationSchema
export const documentSessionWriteSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    sortOrder: z.number().int().min(0).nullable(),
    convocationId: identifierSchema.nullable(),
  })
  .strict()
export const documentSessionUpdateSchema = documentSessionWriteSchema.extend({
  id: identifierSchema,
})

export const documentDictionaryStateInputSchema = z
  .object({ id: identifierSchema, isActive: z.boolean() })
  .strict()

export const documentDictionaryReorderInputSchema = z
  .object({ ids: z.array(identifierSchema).min(1).max(500) })
  .strict()
  .refine((input) => new Set(input.ids).size === input.ids.length, {
    message: 'Dictionary reorder IDs must be unique.',
    path: ['ids'],
  })

const documentStatisticCountSchema = z
  .object({
    id: identifierSchema,
    title: z.string().trim().min(1).max(400),
    total: z.number().int().min(0),
    published: z.number().int().min(0),
  })
  .strict()

export const documentAdminStatisticsSchema = z
  .object({
    total: z.number().int().min(0),
    draft: z.number().int().min(0),
    published: z.number().int().min(0),
    archived: z.number().int().min(0),
    types: z.array(documentStatisticCountSchema),
    businessStatuses: z.array(documentStatisticCountSchema),
    categories: z.array(documentStatisticCountSchema),
  })
  .strict()

export const documentBulkTemplateSchema = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .refine(
    (template) => {
      const withoutTokens = template.replace(
        /\{(?:number|title|session|convocation|day|month|year)\}/gu,
        '',
      )
      return !/[{}]/u.test(withoutTokens)
    },
    { message: 'Bulk filename template contains an unsupported token.' },
  )

export const documentBulkPreviewInputSchema = z
  .object({
    template: documentBulkTemplateSchema,
    fileNames: z.array(z.string().trim().min(1).max(1_024)).min(1).max(200),
  })
  .strict()

export const documentBulkPreviewRowSchema = z
  .object({
    position: z.number().int().min(0),
    fileName: z.string().trim().min(1).max(1_024),
    number: nullableText(35),
    title: nullableText(400),
    session: nullableText(200),
    convocation: nullableText(200),
    publicationDate: dateSchema.nullable(),
    errors: z.array(z.string().trim().min(1).max(400)),
  })
  .strict()

export const documentBulkPreviewSchema = z
  .object({
    template: documentBulkTemplateSchema,
    rows: z.array(documentBulkPreviewRowSchema).min(1).max(200),
    canStart: z.boolean(),
  })
  .strict()

const documentBulkIdempotencyKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9][A-Za-z0-9:._-]*$/u)

export const documentBulkStartInputSchema = z
  .object({
    idempotencyKey: documentBulkIdempotencyKeySchema,
    documents: z.array(documentWriteSchema).min(1).max(200),
  })
  .strict()
  .superRefine((input, context) => {
    const mainObjectIds = input.documents.flatMap((document) =>
      document.files.flatMap((file) =>
        file.role === 'main' && file.objectId ? [file.objectId] : [],
      ),
    )
    if (mainObjectIds.length !== input.documents.length) {
      context.addIssue({
        code: 'custom',
        path: ['documents'],
        message: 'Every bulk document requires exactly one main file.',
      })
    }
    if (new Set(mainObjectIds).size !== mainObjectIds.length) {
      context.addIssue({
        code: 'custom',
        path: ['documents'],
        message: 'A main stored object may appear only once in a bulk run.',
      })
    }
  })

export const documentBulkRunStateSchema = z.enum([
  'queued',
  'running',
  'completed',
  'completed-with-errors',
])
export const documentBulkRowStateSchema = z.enum([
  'waiting',
  'creating',
  'succeeded',
  'failed',
])

export const documentBulkStatusSchema = z
  .object({
    id: identifierSchema,
    idempotencyKey: documentBulkIdempotencyKeySchema,
    state: documentBulkRunStateSchema,
    total: z.number().int().min(1),
    waiting: z.number().int().min(0),
    succeeded: z.number().int().min(0),
    failed: z.number().int().min(0),
    rows: z.array(
      z
        .object({
          position: z.number().int().min(0),
          state: documentBulkRowStateSchema,
          title: titleSchema,
          documentId: identifierSchema.nullable(),
          error: nullableText(1_000),
        })
        .strict(),
    ),
    createdAt: timestampSchema,
    startedAt: timestampSchema.nullable(),
    completedAt: timestampSchema.nullable(),
  })
  .strict()

export const documentFileDownloadInputSchema = z
  .object({
    source: z.enum(['document', 'archive']),
    relationId: identifierSchema,
  })
  .strict()

export const documentFileDownloadSchema = z
  .object({
    url: z.url().max(4_096),
    originalName: z.string().trim().min(1).max(1_024),
    mediaType: z.string().trim().min(1).max(255),
    sizeBytes: z.number().int().min(0),
    expiresAt: timestampSchema,
  })
  .strict()

export type DocumentLifecycleState = z.infer<
  typeof documentLifecycleStateSchema
>
export type DocumentType = z.infer<typeof documentTypeSchema>
export type DocumentBusinessStatus = z.infer<
  typeof documentBusinessStatusSchema
>
export type DocumentCategory = z.infer<typeof documentCategorySchema>
export type DocumentTag = z.infer<typeof documentTagSchema>
export type DocumentKeyword = z.infer<typeof documentKeywordSchema>
export type DocumentConvocation = z.infer<typeof documentConvocationSchema>
export type DocumentSession = z.infer<typeof documentSessionSchema>
export type DocumentStoredObject = z.infer<typeof documentStoredObjectSchema>
export type DocumentFileRelation = z.infer<typeof documentFileRelationSchema>
export type DocumentFileRelationWrite = z.infer<
  typeof documentFileRelationWriteSchema
>
export type DocumentSummary = z.infer<typeof documentSummarySchema>
export type DocumentReference = z.infer<typeof documentReferenceSchema>
export type DocumentPublicDetail = z.infer<typeof documentPublicDetailSchema>
export type DocumentAdminItem = z.infer<typeof documentAdminItemSchema>
export type DocumentAdminDetail = z.infer<typeof documentAdminDetailSchema>
export type DocumentWrite = z.infer<typeof documentWriteSchema>
export type DocumentUpdate = z.infer<typeof documentUpdateSchema>
export type DocumentPublicListInput = z.infer<
  typeof documentPublicListInputSchema
>
export type DocumentAdminListInput = z.infer<
  typeof documentAdminListInputSchema
>
export type DocumentList = z.infer<typeof documentListSchema>
export type DocumentAdminList = z.infer<typeof documentAdminListSchema>
export type DocumentFacets = z.infer<typeof documentFacetsSchema>
export type DocumentOverview = z.infer<typeof documentOverviewSchema>
export type DocumentAdminReferences = z.infer<
  typeof documentAdminReferencesSchema
>
export type DocumentArchiveSummary = z.infer<
  typeof documentArchiveSummarySchema
>
export type DocumentArchiveDirectory = z.infer<
  typeof documentArchiveDirectorySchema
>
export type DocumentArchiveFile = z.infer<typeof documentArchiveFileSchema>
export type DocumentArchiveDetail = z.infer<typeof documentArchiveDetailSchema>
export type DocumentArchiveDirectoryWrite = z.infer<
  typeof documentArchiveDirectoryWriteSchema
>
export type DocumentArchiveFileWrite = z.infer<
  typeof documentArchiveFileWriteSchema
>
export type DocumentArchiveWrite = z.infer<typeof documentArchiveWriteSchema>
export type DocumentArchiveUpdate = z.infer<typeof documentArchiveUpdateSchema>
export type DocumentTypeWrite = z.infer<typeof documentTypeWriteSchema>
export type DocumentBusinessStatusWrite = z.infer<
  typeof documentBusinessStatusWriteSchema
>
export type DocumentCategoryWrite = z.infer<typeof documentCategoryWriteSchema>
export type DocumentTagWrite = z.infer<typeof documentTagWriteSchema>
export type DocumentKeywordWrite = z.infer<typeof documentKeywordWriteSchema>
export type DocumentConvocationWrite = z.infer<
  typeof documentConvocationWriteSchema
>
export type DocumentSessionWrite = z.infer<typeof documentSessionWriteSchema>
export type DocumentSessionUpdate = z.infer<typeof documentSessionUpdateSchema>
export type DocumentAdminStatistics = z.infer<
  typeof documentAdminStatisticsSchema
>
export type DocumentBulkPreviewInput = z.infer<
  typeof documentBulkPreviewInputSchema
>
export type DocumentBulkPreview = z.infer<typeof documentBulkPreviewSchema>
export type DocumentBulkPreviewRow = z.infer<
  typeof documentBulkPreviewRowSchema
>
export type DocumentBulkStartInput = z.infer<
  typeof documentBulkStartInputSchema
>
export type DocumentBulkStatus = z.infer<typeof documentBulkStatusSchema>
export type DocumentFileDownloadInput = z.infer<
  typeof documentFileDownloadInputSchema
>
export type DocumentFileDownload = z.infer<typeof documentFileDownloadSchema>

const emptyInputSchema = z.object({}).strict()
const identifierInputSchema = z.object({ id: identifierSchema }).strict()
const publicReadErrors = {
  NOT_FOUND: { message: 'Documents is disabled or unavailable.' },
} as const
const publicItemErrors = {
  ...publicReadErrors,
  NOT_FOUND: { message: 'Document or archive was not found.' },
} as const
const publicDownloadErrors = {
  ...publicReadErrors,
  NOT_FOUND: { message: 'A public document file was not found.' },
  SERVICE_UNAVAILABLE: {
    message: 'The document file is temporarily unavailable.',
  },
} as const
const adminReadErrors = {
  ...publicReadErrors,
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Documents permission is required.' },
} as const
const writeErrors = {
  ...adminReadErrors,
  NOT_FOUND: { message: 'Document was not found.' },
  CONFLICT: { message: 'Documents data conflicts with current state.' },
} as const

const referenceSearchInputSchema = z
  .object({
    search: z.string().trim().max(200).default(''),
    limit: z.number().int().min(1).max(100).default(20),
  })
  .strict()

const archiveGetInputSchema = z
  .object({
    slug: documentArchiveSlugSchema,
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(50),
    search: z.string().trim().min(1).max(200).optional(),
  })
  .strict()

export const documentAdminArchiveGetInputSchema = z
  .object({
    slug: documentArchiveSlugSchema,
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(500).default(100),
    search: z.string().trim().min(1).max(200).optional(),
  })
  .strict()

export const documentsContract = {
  overview: oc
    .errors(publicReadErrors)
    .input(emptyInputSchema)
    .output(documentOverviewSchema),
  list: oc
    .errors(publicReadErrors)
    .input(documentPublicListInputSchema)
    .output(documentListSchema),
  get: oc
    .errors(publicItemErrors)
    .input(identifierInputSchema)
    .output(documentPublicDetailSchema),
  facets: oc
    .errors(publicReadErrors)
    .input(emptyInputSchema)
    .output(documentFacetsSchema),
  archives: {
    list: oc
      .errors(publicReadErrors)
      .input(emptyInputSchema)
      .output(z.array(documentArchiveSummarySchema)),
    get: oc
      .errors(publicItemErrors)
      .input(archiveGetInputSchema)
      .output(documentArchiveDetailSchema),
  },
  references: {
    resolveMany: oc
      .errors(publicReadErrors)
      .input(
        z
          .object({
            ids: z.array(identifierSchema).min(1).max(100),
          })
          .strict(),
      )
      .output(z.array(documentReferenceSchema)),
    search: oc
      .errors(adminReadErrors)
      .input(referenceSearchInputSchema)
      .output(z.array(documentReferenceSchema)),
  },
  tags: {
    references: oc
      .errors(adminReadErrors)
      .input(emptyInputSchema)
      .output(z.array(documentTagSchema)),
  },
  governance: {
    references: oc
      .errors(adminReadErrors)
      .input(emptyInputSchema)
      .output(
        z
          .object({
            convocations: z.array(documentConvocationSchema),
            sessions: z.array(documentSessionSchema),
          })
          .strict(),
      ),
  },
  files: {
    download: oc
      .errors(publicDownloadErrors)
      .input(documentFileDownloadInputSchema)
      .output(documentFileDownloadSchema),
  },
  admin: {
    references: oc
      .errors(adminReadErrors)
      .input(emptyInputSchema)
      .output(documentAdminReferencesSchema),
    list: oc
      .errors(adminReadErrors)
      .input(documentAdminListInputSchema)
      .output(documentAdminListSchema),
    get: oc
      .errors({
        ...adminReadErrors,
        NOT_FOUND: { message: 'Document was not found.' },
      })
      .input(identifierInputSchema)
      .output(documentAdminDetailSchema),
    create: oc
      .errors(writeErrors)
      .input(documentWriteSchema)
      .output(documentAdminDetailSchema),
    update: oc
      .errors(writeErrors)
      .input(documentUpdateSchema)
      .output(documentAdminDetailSchema),
    publish: oc
      .errors(writeErrors)
      .input(identifierInputSchema)
      .output(documentAdminDetailSchema),
    unpublish: oc
      .errors(writeErrors)
      .input(identifierInputSchema)
      .output(documentAdminDetailSchema),
    archive: oc
      .errors(writeErrors)
      .input(identifierInputSchema)
      .output(documentAdminDetailSchema),
    restore: oc
      .errors(writeErrors)
      .input(identifierInputSchema)
      .output(documentAdminDetailSchema),
    remove: oc
      .errors(writeErrors)
      .input(identifierInputSchema)
      .output(identifierInputSchema),
    statistics: oc
      .errors(adminReadErrors)
      .input(emptyInputSchema)
      .output(documentAdminStatisticsSchema),
    dictionaries: {
      types: {
        list: oc
          .errors(adminReadErrors)
          .input(emptyInputSchema)
          .output(z.array(documentTypeSchema)),
        create: oc
          .errors(writeErrors)
          .input(documentTypeWriteSchema)
          .output(documentTypeSchema),
        update: oc
          .errors(writeErrors)
          .input(documentTypeUpdateSchema)
          .output(documentTypeSchema),
        setActive: oc
          .errors(writeErrors)
          .input(documentDictionaryStateInputSchema)
          .output(documentTypeSchema),
        reorder: oc
          .errors(writeErrors)
          .input(documentDictionaryReorderInputSchema)
          .output(z.array(documentTypeSchema)),
      },
      businessStatuses: {
        list: oc
          .errors(adminReadErrors)
          .input(emptyInputSchema)
          .output(z.array(documentBusinessStatusSchema)),
        create: oc
          .errors(writeErrors)
          .input(documentBusinessStatusWriteSchema)
          .output(documentBusinessStatusSchema),
        update: oc
          .errors(writeErrors)
          .input(documentBusinessStatusUpdateSchema)
          .output(documentBusinessStatusSchema),
        setActive: oc
          .errors(writeErrors)
          .input(documentDictionaryStateInputSchema)
          .output(documentBusinessStatusSchema),
      },
      categories: {
        list: oc
          .errors(adminReadErrors)
          .input(emptyInputSchema)
          .output(z.array(documentCategorySchema)),
        create: oc
          .errors(writeErrors)
          .input(documentCategoryWriteSchema)
          .output(documentCategorySchema),
        update: oc
          .errors(writeErrors)
          .input(documentCategoryUpdateSchema)
          .output(documentCategorySchema),
        setActive: oc
          .errors(writeErrors)
          .input(documentDictionaryStateInputSchema)
          .output(documentCategorySchema),
        reorder: oc
          .errors(writeErrors)
          .input(documentDictionaryReorderInputSchema)
          .output(z.array(documentCategorySchema)),
      },
      tags: {
        list: oc
          .errors(adminReadErrors)
          .input(emptyInputSchema)
          .output(z.array(documentTagSchema)),
        create: oc
          .errors(writeErrors)
          .input(documentTagWriteSchema)
          .output(documentTagSchema),
        update: oc
          .errors(writeErrors)
          .input(documentTagUpdateSchema)
          .output(documentTagSchema),
        setActive: oc
          .errors(writeErrors)
          .input(documentDictionaryStateInputSchema)
          .output(documentTagSchema),
      },
      keywords: {
        list: oc
          .errors(adminReadErrors)
          .input(emptyInputSchema)
          .output(z.array(documentKeywordSchema)),
        create: oc
          .errors(writeErrors)
          .input(documentKeywordWriteSchema)
          .output(documentKeywordSchema),
        update: oc
          .errors(writeErrors)
          .input(documentKeywordUpdateSchema)
          .output(documentKeywordSchema),
      },
      convocations: {
        list: oc
          .errors(adminReadErrors)
          .input(emptyInputSchema)
          .output(z.array(documentConvocationSchema)),
        create: oc
          .errors(writeErrors)
          .input(documentConvocationWriteSchema)
          .output(documentConvocationSchema),
        update: oc
          .errors(writeErrors)
          .input(documentConvocationUpdateSchema)
          .output(documentConvocationSchema),
        reorder: oc
          .errors(writeErrors)
          .input(documentDictionaryReorderInputSchema)
          .output(z.array(documentConvocationSchema)),
      },
      sessions: {
        list: oc
          .errors(adminReadErrors)
          .input(emptyInputSchema)
          .output(z.array(documentSessionSchema)),
        create: oc
          .errors(writeErrors)
          .input(documentSessionWriteSchema)
          .output(documentSessionSchema),
        update: oc
          .errors(writeErrors)
          .input(documentSessionUpdateSchema)
          .output(documentSessionSchema),
        reorder: oc
          .errors(writeErrors)
          .input(documentDictionaryReorderInputSchema)
          .output(z.array(documentSessionSchema)),
      },
    },
    archives: {
      list: oc
        .errors(adminReadErrors)
        .input(emptyInputSchema)
        .output(z.array(documentArchiveSummarySchema)),
      get: oc
        .errors({
          ...adminReadErrors,
          NOT_FOUND: { message: 'Document archive was not found.' },
        })
        .input(documentAdminArchiveGetInputSchema)
        .output(documentArchiveDetailSchema),
      create: oc
        .errors(writeErrors)
        .input(documentArchiveWriteSchema)
        .output(documentArchiveDetailSchema),
      update: oc
        .errors(writeErrors)
        .input(documentArchiveUpdateSchema)
        .output(documentArchiveDetailSchema),
      publish: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(documentArchiveDetailSchema),
      unpublish: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(documentArchiveDetailSchema),
      archive: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(documentArchiveDetailSchema),
      restore: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(documentArchiveDetailSchema),
    },
    bulk: {
      preview: oc
        .errors(adminReadErrors)
        .input(documentBulkPreviewInputSchema)
        .output(documentBulkPreviewSchema),
      start: oc
        .errors(writeErrors)
        .input(documentBulkStartInputSchema)
        .output(documentBulkStatusSchema),
      status: oc
        .errors({
          ...adminReadErrors,
          NOT_FOUND: { message: 'Documents bulk run was not found.' },
        })
        .input(identifierInputSchema)
        .output(documentBulkStatusSchema),
    },
  },
}
