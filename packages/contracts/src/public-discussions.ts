import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

import { communityStructureUnitReferenceSchema } from './community-structure'
import { documentReferenceSchema } from './documents'
import { enterpriseReferenceSchema } from './enterprises-registry'
import {
  emptyTiptapManagedDocument,
  type TiptapManagedDocument,
  tiptapManagedDocumentSchema,
} from './rich-text'

const identifierSchema = z.string().uuid()
const legacyIdentifierSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/u)
export const publicDiscussionPublicIdentifierSchema = z.union([
  identifierSchema,
  legacyIdentifierSchema,
])
const timestampSchema = z.string().datetime({ offset: true })
const revisionSchema = z.number().int().min(0).max(2_147_483_647)
const positionSchema = z.number().int().min(0).max(1_000_000)
const pageSchema = z.number().int().min(1).max(100_000)
const pageSizeSchema = z.number().int().min(1).max(50)
const nullableText = (maximum: number) =>
  z.string().trim().min(1).max(maximum).nullable()

const addDuplicateIssue = (
  values: readonly string[],
  path: readonly PropertyKey[],
  message: string,
  context: z.RefinementCtx,
): void => {
  if (new Set(values).size !== values.length) {
    context.addIssue({ code: 'custom', message, path: [...path] })
  }
}

const addTimestampOrderIssue = (
  opensAt: string,
  closesAt: string,
  context: z.RefinementCtx,
): void => {
  if (Date.parse(closesAt) <= Date.parse(opensAt)) {
    context.addIssue({
      code: 'custom',
      message: 'Closing time must be later than opening time.',
      path: ['closesAt'],
    })
  }
}

export const publicDiscussionLifecycleSchema = z.enum([
  'draft',
  'scheduled',
  'open',
  'closed',
  'archived',
])

export const publicDiscussionVisibilitySchema = z.enum(['public', 'hidden'])

export const publicDiscussionReactionSchema = z.enum([
  'none',
  'like',
  'dislike',
])

export const publicDiscussionColorSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/u)
  .nullable()

export const publicDiscussionReferenceWriteSchema = z.discriminatedUnion(
  'kind',
  [
    z
      .object({
        kind: z.literal('community-structure-unit'),
        id: identifierSchema,
      })
      .strict(),
    z
      .object({
        kind: z.literal('enterprise'),
        id: identifierSchema,
      })
      .strict(),
  ],
)

export const publicDiscussionReferenceSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('community-structure-unit'),
      unit: communityStructureUnitReferenceSchema,
      publicPath: z.string().startsWith('/cc-structure/unit/').max(500),
    })
    .strict(),
  z
    .object({
      kind: z.literal('enterprise'),
      enterprise: enterpriseReferenceSchema,
    })
    .strict(),
])

const dictionaryShape = {
  id: identifierSchema,
  name: z.string().trim().min(1).max(200),
  color: publicDiscussionColorSchema,
  isActive: z.boolean(),
  revision: revisionSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
} as const

export const publicDiscussionCategorySchema = z.object(dictionaryShape).strict()

export const publicDiscussionActTypeSchema = z.object(dictionaryShape).strict()

export const publicDiscussionTagSchema = z.object(dictionaryShape).strict()

export const publicDiscussionDictionaryWriteSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    color: publicDiscussionColorSchema,
  })
  .strict()

export const publicDiscussionDictionaryUpdateSchema =
  publicDiscussionDictionaryWriteSchema
    .extend({
      id: identifierSchema,
      expectedRevision: revisionSchema,
    })
    .strict()

export const publicDiscussionDictionaryStateInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

export const publicDiscussionSettingsWriteSchema = z
  .object({
    about: tiptapManagedDocumentSchema,
  })
  .strict()

export const publicDiscussionSettingsSchema = z
  .object({
    about: tiptapManagedDocumentSchema,
    aboutHtml: z.string().max(1_000_000),
    revision: revisionSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const publicDiscussionSectionWriteSchema = z
  .object({
    id: identifierSchema.optional(),
    anchorKey: z
      .string()
      .trim()
      .toLowerCase()
      .min(1)
      .max(100)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
    title: nullableText(300),
    content: tiptapManagedDocumentSchema,
    position: positionSchema,
  })
  .strict()

export const publicDiscussionSectionSchema = z
  .object({
    id: identifierSchema,
    anchorKey: publicDiscussionSectionWriteSchema.shape.anchorKey,
    title: z.string().nullable(),
    contentHtml: z.string().max(1_000_000),
    position: positionSchema,
    commentsCount: z.number().int().min(0),
    likesCount: z.number().int().min(0),
    dislikesCount: z.number().int().min(0),
    reaction: publicDiscussionReactionSchema,
  })
  .strict()

const actWriteShape = {
  title: z.string().trim().min(1).max(200),
  intro: tiptapManagedDocumentSchema,
  categoryId: identifierSchema,
  typeId: identifierSchema,
  tagIds: z.array(identifierSchema).max(100),
  author: publicDiscussionReferenceWriteSchema,
  initiator: publicDiscussionReferenceWriteSchema,
  opensAt: timestampSchema,
  closesAt: timestampSchema,
  sections: z.array(publicDiscussionSectionWriteSchema).min(1).max(500),
  relatedDocumentIds: z.array(identifierSchema).max(100),
} as const

const validateActWrite = (
  value: {
    readonly opensAt: string
    readonly closesAt: string
    readonly tagIds: readonly string[]
    readonly sections: readonly {
      readonly id?: string | undefined
      readonly anchorKey: string
      readonly position: number
    }[]
    readonly relatedDocumentIds: readonly string[]
  },
  context: z.RefinementCtx,
): void => {
  addTimestampOrderIssue(value.opensAt, value.closesAt, context)
  addDuplicateIssue(
    value.tagIds,
    ['tagIds'],
    'Tag IDs must be unique.',
    context,
  )
  addDuplicateIssue(
    value.relatedDocumentIds,
    ['relatedDocumentIds'],
    'Document IDs must be unique.',
    context,
  )
  addDuplicateIssue(
    value.sections.map((section) => section.anchorKey),
    ['sections'],
    'Section anchor keys must be unique.',
    context,
  )
  addDuplicateIssue(
    value.sections.map((section) => String(section.position)),
    ['sections'],
    'Section positions must be unique.',
    context,
  )
  addDuplicateIssue(
    value.sections
      .map((section) => section.id)
      .filter((id): id is string => id !== undefined),
    ['sections'],
    'Section IDs must be unique.',
    context,
  )
}

export const publicDiscussionActCreateSchema = z
  .object(actWriteShape)
  .strict()
  .superRefine(validateActWrite)

export const publicDiscussionActUpdateSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    ...actWriteShape,
  })
  .strict()
  .superRefine(validateActWrite)

const actSummaryShape = {
  id: identifierSchema,
  legacyId: z.string().trim().min(1).max(200).nullable(),
  title: z.string().trim().min(1).max(200),
  lifecycle: publicDiscussionLifecycleSchema,
  visibility: publicDiscussionVisibilitySchema,
  category: publicDiscussionCategorySchema,
  type: publicDiscussionActTypeSchema,
  tags: z.array(publicDiscussionTagSchema).max(100),
  opensAt: timestampSchema,
  closesAt: timestampSchema,
  commentsCount: z.number().int().min(0),
  likesCount: z.number().int().min(0),
  dislikesCount: z.number().int().min(0),
  publicPath: z.string().startsWith('/public-discussions/show/').max(500),
} as const

export const publicDiscussionActCardSchema = z.object(actSummaryShape).strict()

export const publicDiscussionActDetailSchema = z
  .object({
    ...actSummaryShape,
    introHtml: z.string().max(1_000_000),
    author: publicDiscussionReferenceSchema,
    initiator: publicDiscussionReferenceSchema,
    sections: z.array(publicDiscussionSectionSchema).max(500),
    relatedDocuments: z.array(documentReferenceSchema).max(100),
    reaction: publicDiscussionReactionSchema,
    consultations: z
      .array(
        z
          .object({
            id: identifierSchema,
            title: z.string().trim().min(1).max(200),
            startsAt: timestampSchema,
            publicPath: z
              .string()
              .startsWith('/public-discussions/consultation/')
              .max(500),
          })
          .strict(),
      )
      .max(100),
  })
  .strict()

export const publicDiscussionActAdminDetailSchema =
  publicDiscussionActDetailSchema
    .omit({ sections: true })
    .extend({
      intro: tiptapManagedDocumentSchema,
      sections: z
        .array(
          publicDiscussionSectionSchema.extend({
            content: tiptapManagedDocumentSchema,
          }),
        )
        .max(500),
      revision: revisionSchema,
      createdAt: timestampSchema,
      updatedAt: timestampSchema,
      archivedAt: timestampSchema.nullable(),
    })
    .strict()

const actListInputShape = {
  query: z.string().trim().max(200).default(''),
  typeIds: z.array(identifierSchema).max(100).default([]),
  tagIds: z.array(identifierSchema).max(100).default([]),
  openedFrom: timestampSchema.nullable().default(null),
  openedTo: timestampSchema.nullable().default(null),
  page: pageSchema.default(1),
  pageSize: pageSizeSchema.default(24),
  view: z.enum(['grid', 'list']).default('grid'),
} as const

const validateActListInput = (
  value: {
    readonly lifecycle: readonly string[]
    readonly typeIds: readonly string[]
    readonly tagIds: readonly string[]
    readonly openedFrom: string | null
    readonly openedTo: string | null
  },
  context: z.RefinementCtx,
): void => {
  addDuplicateIssue(
    value.lifecycle,
    ['lifecycle'],
    'Lifecycle filters must be unique.',
    context,
  )
  addDuplicateIssue(
    value.typeIds,
    ['typeIds'],
    'Type filters must be unique.',
    context,
  )
  addDuplicateIssue(
    value.tagIds,
    ['tagIds'],
    'Tag filters must be unique.',
    context,
  )
  if (
    value.openedFrom !== null &&
    value.openedTo !== null &&
    Date.parse(value.openedTo) < Date.parse(value.openedFrom)
  ) {
    context.addIssue({
      code: 'custom',
      message: 'The end of the date range cannot precede its start.',
      path: ['openedTo'],
    })
  }
}

export const publicDiscussionActListInputSchema = z
  .object({
    ...actListInputShape,
    lifecycle: z
      .array(z.enum(['open', 'closed']))
      .max(2)
      .default([]),
  })
  .strict()
  .superRefine(validateActListInput)

export const publicDiscussionActListSchema = z
  .object({
    items: z.array(publicDiscussionActCardSchema),
    page: pageSchema,
    pageSize: pageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

const coordinateShape = {
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
} as const

const hasCoordinatePair = (value: {
  readonly latitude: number | null
  readonly longitude: number | null
}): boolean =>
  (value.latitude === null && value.longitude === null) ||
  (value.latitude !== null && value.longitude !== null)

export const publicDiscussionAddressSchema = z
  .object({
    displayLabel: z.string().trim().min(1).max(1_000),
    country: nullableText(200),
    countryCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/u)
      .nullable(),
    region: nullableText(300),
    district: nullableText(300),
    locality: z.string().trim().min(1).max(300),
    street: z.string().trim().min(1).max(300),
    building: z.string().trim().min(1).max(80),
    apartment: nullableText(80),
    postcode: nullableText(20),
    provider: z.enum(['photon', 'manual']),
    providerPlaceId: nullableText(500),
    ...coordinateShape,
  })
  .strict()
  .refine(hasCoordinatePair, {
    message: 'Latitude and longitude must be supplied together.',
    path: ['longitude'],
  })

export const publicDiscussionConsultationWriteSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: tiptapManagedDocumentSchema,
    startsAt: timestampSchema,
    visibility: publicDiscussionVisibilitySchema,
    initiator: publicDiscussionReferenceWriteSchema.nullable(),
    address: publicDiscussionAddressSchema,
    addressNote: nullableText(200),
    actIds: z.array(identifierSchema).max(100),
  })
  .strict()
  .superRefine((value, context) => {
    addDuplicateIssue(
      value.actIds,
      ['actIds'],
      'Act IDs must be unique.',
      context,
    )
  })

export const publicDiscussionConsultationCreateSchema =
  publicDiscussionConsultationWriteSchema

export const publicDiscussionConsultationUpdateSchema =
  publicDiscussionConsultationWriteSchema
    .extend({
      id: identifierSchema,
      expectedRevision: revisionSchema,
    })
    .strict()

const consultationSummaryShape = {
  id: identifierSchema,
  legacyId: z.string().trim().min(1).max(200).nullable(),
  title: z.string().trim().min(1).max(200),
  startsAt: timestampSchema,
  timing: z.enum(['upcoming', 'past']),
  visibility: publicDiscussionVisibilitySchema,
  addressLabel: z.string().trim().min(1).max(1_000),
  publicPath: z
    .string()
    .startsWith('/public-discussions/consultation/')
    .max(500),
} as const

export const publicDiscussionConsultationCardSchema = z
  .object(consultationSummaryShape)
  .strict()

export const publicDiscussionConsultationDetailSchema = z
  .object({
    ...consultationSummaryShape,
    descriptionHtml: z.string().max(1_000_000),
    initiator: publicDiscussionReferenceSchema.nullable(),
    address: publicDiscussionAddressSchema,
    addressNote: z.string().nullable(),
    acts: z.array(publicDiscussionActCardSchema).max(100),
  })
  .strict()

export const publicDiscussionConsultationAdminDetailSchema =
  publicDiscussionConsultationDetailSchema
    .extend({
      description: tiptapManagedDocumentSchema,
      revision: revisionSchema,
      createdAt: timestampSchema,
      updatedAt: timestampSchema,
      archivedAt: timestampSchema.nullable(),
    })
    .strict()

export const publicDiscussionConsultationListInputSchema = z
  .object({
    query: z.string().trim().max(200).default(''),
    timing: z.enum(['upcoming', 'past', 'all']).default('upcoming'),
    startsFrom: timestampSchema.nullable().default(null),
    startsTo: timestampSchema.nullable().default(null),
    page: pageSchema.default(1),
    pageSize: pageSizeSchema.default(50),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.startsFrom !== null &&
      value.startsTo !== null &&
      Date.parse(value.startsTo) < Date.parse(value.startsFrom)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'The end of the date range cannot precede its start.',
        path: ['startsTo'],
      })
    }
  })

export const publicDiscussionConsultationListSchema = z
  .object({
    items: z.array(publicDiscussionConsultationCardSchema),
    page: pageSchema,
    pageSize: pageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export const publicDiscussionCommentTargetSchema = z.discriminatedUnion(
  'kind',
  [
    z.object({ kind: z.literal('act'), id: identifierSchema }).strict(),
    z.object({ kind: z.literal('section'), id: identifierSchema }).strict(),
  ],
)

export const publicDiscussionReactionTargetSchema = z.discriminatedUnion(
  'kind',
  [
    z.object({ kind: z.literal('act'), id: identifierSchema }).strict(),
    z.object({ kind: z.literal('section'), id: identifierSchema }).strict(),
    z.object({ kind: z.literal('comment'), id: identifierSchema }).strict(),
  ],
)

export const publicDiscussionCommentCreateSchema = z
  .object({
    target: publicDiscussionCommentTargetSchema,
    parentId: identifierSchema.nullable(),
    message: z.string().trim().min(1).max(5_000),
  })
  .strict()

export const publicDiscussionActorSchema = z
  .object({
    id: identifierSchema,
    displayName: z.string().trim().min(1).max(300),
  })
  .strict()

const publicDiscussionCommentShape = {
  id: identifierSchema,
  target: publicDiscussionCommentTargetSchema,
  parentId: identifierSchema.nullable(),
  actor: publicDiscussionActorSchema,
  message: z.string().max(5_000),
  moderation: z.enum(['visible', 'hidden']),
  likesCount: z.number().int().min(0),
  dislikesCount: z.number().int().min(0),
  reaction: publicDiscussionReactionSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
} as const

export const publicDiscussionCommentReplySchema = z
  .object(publicDiscussionCommentShape)
  .strict()

export const publicDiscussionCommentSchema = z
  .object({
    ...publicDiscussionCommentShape,
    replies: z.array(publicDiscussionCommentReplySchema).max(500),
  })
  .strict()

export const publicDiscussionCommentListInputSchema = z
  .object({
    target: publicDiscussionCommentTargetSchema,
    page: pageSchema.default(1),
    pageSize: pageSizeSchema.default(50),
  })
  .strict()

export const publicDiscussionCommentListSchema = z
  .object({
    items: z.array(publicDiscussionCommentSchema),
    page: pageSchema,
    pageSize: pageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export const publicDiscussionModerationListInputSchema = z
  .object({
    query: z.string().trim().max(200).default(''),
    moderation: z
      .array(z.enum(['visible', 'hidden']))
      .max(2)
      .default([]),
    targetKinds: z
      .array(z.enum(['act', 'section']))
      .max(2)
      .default([]),
    page: pageSchema.default(1),
    pageSize: pageSizeSchema.default(50),
  })
  .strict()
  .superRefine((value, context) => {
    addDuplicateIssue(
      value.moderation,
      ['moderation'],
      'Moderation filters must be unique.',
      context,
    )
    addDuplicateIssue(
      value.targetKinds,
      ['targetKinds'],
      'Target-kind filters must be unique.',
      context,
    )
  })

export const publicDiscussionModerationItemSchema = z
  .object({
    id: identifierSchema,
    target: publicDiscussionCommentTargetSchema,
    actId: identifierSchema,
    targetLabel: z.string().trim().min(1).max(500),
    parentId: identifierSchema.nullable(),
    actor: publicDiscussionActorSchema,
    message: z.string().max(5_000),
    moderation: z.enum(['visible', 'hidden']),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const publicDiscussionModerationListSchema = z
  .object({
    items: z.array(publicDiscussionModerationItemSchema),
    page: pageSchema,
    pageSize: pageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export const publicDiscussionReactionInputSchema = z
  .object({
    target: publicDiscussionReactionTargetSchema,
    reaction: z.enum(['like', 'dislike']),
  })
  .strict()

export const publicDiscussionReactionResultSchema = z
  .object({
    target: publicDiscussionReactionTargetSchema,
    reaction: publicDiscussionReactionSchema,
    likesCount: z.number().int().min(0),
    dislikesCount: z.number().int().min(0),
  })
  .strict()

export const publicDiscussionOverviewSchema = z
  .object({
    aboutHtml: z.string().max(1_000_000),
    statistics: z
      .object({
        publicActs: z.number().int().min(0),
        openActs: z.number().int().min(0),
        participants: z.number().int().min(0),
        visibleComments: z.number().int().min(0),
      })
      .strict(),
    latestActs: z.array(publicDiscussionActCardSchema).max(12),
    upcomingConsultations: z
      .array(publicDiscussionConsultationCardSchema)
      .max(24),
  })
  .strict()

export const publicDiscussionAdminActListInputSchema = z
  .object({
    ...actListInputShape,
    lifecycle: z.array(publicDiscussionLifecycleSchema).max(5).default([]),
    visibility: z.array(publicDiscussionVisibilitySchema).max(2).default([]),
  })
  .strict()
  .superRefine((value, context) => {
    validateActListInput(value, context)
    addDuplicateIssue(
      value.visibility,
      ['visibility'],
      'Visibility filters must be unique.',
      context,
    )
  })

export const publicDiscussionAdminActListSchema = z
  .object({
    items: z.array(publicDiscussionActCardSchema),
    page: pageSchema,
    pageSize: pageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export const publicDiscussionAdminReferencesSchema = z
  .object({
    categories: z.array(publicDiscussionCategorySchema),
    types: z.array(publicDiscussionActTypeSchema),
    tags: z.array(publicDiscussionTagSchema),
    communityStructureUnits: z.array(communityStructureUnitReferenceSchema),
    enterprises: z.array(enterpriseReferenceSchema),
    documents: z.array(documentReferenceSchema),
  })
  .strict()

export const publicDiscussionLifecycleInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

export const publicDiscussionCloseInputSchema =
  publicDiscussionLifecycleInputSchema
    .extend({
      reason: nullableText(500),
    })
    .strict()

export const publicDiscussionVisibilityInputSchema =
  publicDiscussionLifecycleInputSchema
    .extend({
      visibility: publicDiscussionVisibilitySchema,
    })
    .strict()

export const publicDiscussionModerationInputSchema = z
  .object({
    commentId: identifierSchema,
    moderation: z.enum(['visible', 'hidden']),
    expectedUpdatedAt: timestampSchema,
  })
  .strict()

export type PublicDiscussionLifecycle = z.infer<
  typeof publicDiscussionLifecycleSchema
>
export type PublicDiscussionVisibility = z.infer<
  typeof publicDiscussionVisibilitySchema
>
export type PublicDiscussionReaction = z.infer<
  typeof publicDiscussionReactionSchema
>
export type PublicDiscussionModerationListInput = z.infer<
  typeof publicDiscussionModerationListInputSchema
>
export type PublicDiscussionModerationList = z.output<
  typeof publicDiscussionModerationListSchema
>
export type PublicDiscussionReferenceWrite = z.infer<
  typeof publicDiscussionReferenceWriteSchema
>
export type PublicDiscussionReference = z.infer<
  typeof publicDiscussionReferenceSchema
>
export type PublicDiscussionCategory = z.infer<
  typeof publicDiscussionCategorySchema
>
export type PublicDiscussionActType = z.infer<
  typeof publicDiscussionActTypeSchema
>
export type PublicDiscussionTag = z.infer<typeof publicDiscussionTagSchema>
export type PublicDiscussionSettings = z.infer<
  typeof publicDiscussionSettingsSchema
>
export type PublicDiscussionSectionWrite = z.infer<
  typeof publicDiscussionSectionWriteSchema
>
export type PublicDiscussionSection = z.infer<
  typeof publicDiscussionSectionSchema
>
export type PublicDiscussionActCreate = z.infer<
  typeof publicDiscussionActCreateSchema
>
export type PublicDiscussionActUpdate = z.infer<
  typeof publicDiscussionActUpdateSchema
>
export type PublicDiscussionActCard = z.infer<
  typeof publicDiscussionActCardSchema
>
export type PublicDiscussionActDetail = z.infer<
  typeof publicDiscussionActDetailSchema
>
export type PublicDiscussionActAdminDetail = z.infer<
  typeof publicDiscussionActAdminDetailSchema
>
export type PublicDiscussionActListInput = z.infer<
  typeof publicDiscussionActListInputSchema
>
export type PublicDiscussionActList = z.infer<
  typeof publicDiscussionActListSchema
>
export type PublicDiscussionAddress = z.infer<
  typeof publicDiscussionAddressSchema
>
export type PublicDiscussionConsultationCreate = z.infer<
  typeof publicDiscussionConsultationCreateSchema
>
export type PublicDiscussionConsultationUpdate = z.infer<
  typeof publicDiscussionConsultationUpdateSchema
>
export type PublicDiscussionConsultationCard = z.infer<
  typeof publicDiscussionConsultationCardSchema
>
export type PublicDiscussionConsultationDetail = z.infer<
  typeof publicDiscussionConsultationDetailSchema
>
export type PublicDiscussionConsultationAdminDetail = z.infer<
  typeof publicDiscussionConsultationAdminDetailSchema
>
export type PublicDiscussionConsultationListInput = z.infer<
  typeof publicDiscussionConsultationListInputSchema
>
export type PublicDiscussionConsultationList = z.infer<
  typeof publicDiscussionConsultationListSchema
>
export type PublicDiscussionCommentTarget = z.infer<
  typeof publicDiscussionCommentTargetSchema
>
export type PublicDiscussionReactionTarget = z.infer<
  typeof publicDiscussionReactionTargetSchema
>
export type PublicDiscussionCommentCreate = z.infer<
  typeof publicDiscussionCommentCreateSchema
>
export type PublicDiscussionComment = z.infer<
  typeof publicDiscussionCommentSchema
>
export type PublicDiscussionCommentReply = z.infer<
  typeof publicDiscussionCommentReplySchema
>
export type PublicDiscussionCommentListInput = z.infer<
  typeof publicDiscussionCommentListInputSchema
>
export type PublicDiscussionCommentList = z.infer<
  typeof publicDiscussionCommentListSchema
>
export type PublicDiscussionReactionInput = z.infer<
  typeof publicDiscussionReactionInputSchema
>
export type PublicDiscussionReactionResult = z.infer<
  typeof publicDiscussionReactionResultSchema
>
export type PublicDiscussionOverview = z.infer<
  typeof publicDiscussionOverviewSchema
>
export type PublicDiscussionAdminActListInput = z.infer<
  typeof publicDiscussionAdminActListInputSchema
>
export type PublicDiscussionAdminActList = z.infer<
  typeof publicDiscussionAdminActListSchema
>
export type PublicDiscussionAdminReferences = z.infer<
  typeof publicDiscussionAdminReferencesSchema
>
export type PublicDiscussionWriteDocument = TiptapManagedDocument

export { emptyTiptapManagedDocument as emptyPublicDiscussionDocument }

const emptyInputSchema = z.object({}).strict()
const identifierInputSchema = z.object({ id: identifierSchema }).strict()
export const publicDiscussionPublicIdentifierInputSchema = z
  .object({ id: publicDiscussionPublicIdentifierSchema })
  .strict()

const publicReadErrors = {
  NOT_FOUND: {
    message: 'Public Discussions is disabled or the content was not found.',
  },
} as const

const memberErrors = {
  ...publicReadErrors,
  UNAUTHORIZED: { message: 'Municipality membership is required.' },
  FORBIDDEN: { message: 'Participation is not allowed.' },
  CONFLICT: { message: 'The participation target is no longer open.' },
} as const

const adminReadErrors = {
  FEATURE_DISABLED: {
    message: 'Public Discussions is disabled for this municipality.',
  },
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Public Discussions permission is required.' },
} as const

const writeErrors = {
  ...adminReadErrors,
  NOT_FOUND: { message: 'The record or reference was not found.' },
  CONFLICT: {
    message: 'The revision, lifecycle, name, relation, or schedule conflicts.',
  },
} as const

const createDictionaryContract = <TSchema extends z.ZodType>(
  outputSchema: TSchema,
) => ({
  list: oc
    .errors(adminReadErrors)
    .input(z.object({ includeInactive: z.boolean().default(true) }).strict())
    .output(z.array(outputSchema)),
  create: oc
    .errors(writeErrors)
    .input(publicDiscussionDictionaryWriteSchema)
    .output(outputSchema),
  update: oc
    .errors(writeErrors)
    .input(publicDiscussionDictionaryUpdateSchema)
    .output(outputSchema),
  deactivate: oc
    .errors(writeErrors)
    .input(publicDiscussionDictionaryStateInputSchema)
    .output(outputSchema),
  reactivate: oc
    .errors(writeErrors)
    .input(publicDiscussionDictionaryStateInputSchema)
    .output(outputSchema),
})

export const publicDiscussionsContract = {
  overview: oc
    .errors(publicReadErrors)
    .input(emptyInputSchema)
    .output(publicDiscussionOverviewSchema),
  acts: {
    list: oc
      .errors(publicReadErrors)
      .input(publicDiscussionActListInputSchema)
      .output(publicDiscussionActListSchema),
    get: oc
      .errors(publicReadErrors)
      .input(publicDiscussionPublicIdentifierInputSchema)
      .output(publicDiscussionActDetailSchema),
  },
  consultations: {
    list: oc
      .errors(publicReadErrors)
      .input(publicDiscussionConsultationListInputSchema)
      .output(publicDiscussionConsultationListSchema),
    get: oc
      .errors(publicReadErrors)
      .input(publicDiscussionPublicIdentifierInputSchema)
      .output(publicDiscussionConsultationDetailSchema),
  },
  comments: {
    list: oc
      .errors(publicReadErrors)
      .input(publicDiscussionCommentListInputSchema)
      .output(publicDiscussionCommentListSchema),
    create: oc
      .errors(memberErrors)
      .input(publicDiscussionCommentCreateSchema)
      .output(publicDiscussionCommentSchema),
    react: oc
      .errors(memberErrors)
      .input(publicDiscussionReactionInputSchema)
      .output(publicDiscussionReactionResultSchema),
    removeReaction: oc
      .errors(memberErrors)
      .input(
        z.object({ target: publicDiscussionReactionTargetSchema }).strict(),
      )
      .output(publicDiscussionReactionResultSchema),
  },
  admin: {
    references: oc
      .errors(adminReadErrors)
      .input(emptyInputSchema)
      .output(publicDiscussionAdminReferencesSchema),
    settings: {
      get: oc
        .errors(adminReadErrors)
        .input(emptyInputSchema)
        .output(publicDiscussionSettingsSchema),
      update: oc
        .errors(writeErrors)
        .input(
          z
            .object({
              expectedRevision: revisionSchema,
              data: publicDiscussionSettingsWriteSchema,
            })
            .strict(),
        )
        .output(publicDiscussionSettingsSchema),
    },
    acts: {
      list: oc
        .errors(adminReadErrors)
        .input(publicDiscussionAdminActListInputSchema)
        .output(publicDiscussionAdminActListSchema),
      get: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(publicDiscussionActAdminDetailSchema),
      create: oc
        .errors(writeErrors)
        .input(publicDiscussionActCreateSchema)
        .output(publicDiscussionActAdminDetailSchema),
      update: oc
        .errors(writeErrors)
        .input(publicDiscussionActUpdateSchema)
        .output(publicDiscussionActAdminDetailSchema),
      schedule: oc
        .errors(writeErrors)
        .input(publicDiscussionLifecycleInputSchema)
        .output(publicDiscussionActAdminDetailSchema),
      close: oc
        .errors(writeErrors)
        .input(publicDiscussionCloseInputSchema)
        .output(publicDiscussionActAdminDetailSchema),
      visibility: oc
        .errors(writeErrors)
        .input(publicDiscussionVisibilityInputSchema)
        .output(publicDiscussionActAdminDetailSchema),
      archive: oc
        .errors(writeErrors)
        .input(publicDiscussionLifecycleInputSchema)
        .output(publicDiscussionActAdminDetailSchema),
    },
    consultations: {
      list: oc
        .errors(adminReadErrors)
        .input(publicDiscussionConsultationListInputSchema)
        .output(publicDiscussionConsultationListSchema),
      get: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(publicDiscussionConsultationAdminDetailSchema),
      create: oc
        .errors(writeErrors)
        .input(publicDiscussionConsultationCreateSchema)
        .output(publicDiscussionConsultationAdminDetailSchema),
      update: oc
        .errors(writeErrors)
        .input(publicDiscussionConsultationUpdateSchema)
        .output(publicDiscussionConsultationAdminDetailSchema),
      archive: oc
        .errors(writeErrors)
        .input(publicDiscussionLifecycleInputSchema)
        .output(publicDiscussionConsultationAdminDetailSchema),
    },
    comments: {
      list: oc
        .errors(adminReadErrors)
        .input(publicDiscussionModerationListInputSchema)
        .output(publicDiscussionModerationListSchema),
    },
    moderation: oc
      .errors(writeErrors)
      .input(publicDiscussionModerationInputSchema)
      .output(publicDiscussionCommentSchema),
    categories: createDictionaryContract(publicDiscussionCategorySchema),
    types: createDictionaryContract(publicDiscussionActTypeSchema),
    tags: createDictionaryContract(publicDiscussionTagSchema),
  },
}

export type PublicDiscussionsContractClient = ContractRouterClient<
  typeof publicDiscussionsContract
>
