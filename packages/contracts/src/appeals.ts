import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

import { communityStructureUnitReferenceSchema } from './community-structure'
import { documentReferenceSchema } from './documents'
import { enterpriseReferenceSchema } from './enterprises-registry'
import {
  emptyTiptapDocument,
  type TiptapDocument,
  tiptapDocumentSchema,
} from './rich-text'

const identifierSchema = z.string().uuid()
const timestampSchema = z.string().datetime({ offset: true })
const revisionSchema = z.number().int().min(0).max(2_147_483_647)
const positionSchema = z.number().int().min(0).max(1_000_000)
const pageSchema = z.number().int().min(1).max(100_000)
const publicPageSizeSchema = z.number().int().min(1).max(50)
const adminPageSizeSchema = z.number().int().min(1).max(100)
const querySchema = z.string().trim().max(200)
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

const addDateRangeIssue = (
  from: string | null,
  to: string | null,
  context: z.RefinementCtx,
): void => {
  if (from !== null && to !== null && Date.parse(to) < Date.parse(from)) {
    context.addIssue({
      code: 'custom',
      message: 'The end of the date range cannot precede its start.',
      path: ['createdTo'],
    })
  }
}

export const appealTypeSchema = z.enum(['proposal', 'complaint', 'application'])

export const appealSourceSchema = z.enum(['citizen', 'admin'])

export const appealStatusBehaviorSchema = z.enum([
  'submitted',
  'in-review',
  'action-required',
  'resolved',
  'rejected',
  'legacy-other',
])

export const appealNewStatusBehaviorSchema = z.enum([
  'submitted',
  'in-review',
  'action-required',
  'resolved',
  'rejected',
])

export const appealAddressModeSchema = z.enum([
  'registration',
  'living',
  'either',
  'both',
  'none',
])

export const appealAddressProviderSchema = z.enum([
  'photon',
  'manual',
  'legacy-unverified',
])

export const appealNotificationStateSchema = z.enum([
  'pending',
  'delivered',
  'failed',
  'cancelled',
])

export const appealColorSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/u, 'Color must be a six-digit hexadecimal value.')

export const appealDictionaryCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)

export const appealTopicSchema = z
  .object({
    id: identifierSchema,
    code: appealDictionaryCodeSchema,
    label: z.string().trim().min(1).max(200),
    color: appealColorSchema.nullable(),
    isActive: z.boolean(),
    position: positionSchema,
    revision: revisionSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const appealTopicReferenceSchema = z
  .object({
    id: identifierSchema,
    code: appealDictionaryCodeSchema,
    label: z.string().trim().min(1).max(200),
    color: appealColorSchema.nullable(),
  })
  .strict()

export const appealTopicWriteSchema = z
  .object({
    code: appealDictionaryCodeSchema,
    label: z.string().trim().min(1).max(200),
    color: appealColorSchema.nullable(),
    position: positionSchema,
  })
  .strict()

export const appealTopicUpdateSchema = appealTopicWriteSchema
  .extend({
    id: identifierSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

export const appealDictionaryStateInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

export const appealStatusSchema = z
  .object({
    id: identifierSchema,
    code: appealDictionaryCodeSchema,
    label: z.string().trim().min(1).max(200),
    color: appealColorSchema,
    behavior: appealStatusBehaviorSchema,
    isPublic: z.boolean(),
    isInitial: z.boolean(),
    isTerminal: z.boolean(),
    isActive: z.boolean(),
    position: positionSchema,
    revision: revisionSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const appealStatusReferenceSchema = z
  .object({
    id: identifierSchema,
    code: appealDictionaryCodeSchema,
    label: z.string().trim().min(1).max(200),
    color: appealColorSchema,
    behavior: appealStatusBehaviorSchema,
  })
  .strict()

export const appealStatusWriteSchema = z
  .object({
    code: appealDictionaryCodeSchema,
    label: z.string().trim().min(1).max(200),
    color: appealColorSchema,
    behavior: appealNewStatusBehaviorSchema,
    isPublic: z.boolean(),
    isInitial: z.boolean(),
    isTerminal: z.boolean(),
    position: positionSchema,
  })
  .strict()

export const appealStatusUpdateSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    code: appealDictionaryCodeSchema,
    label: z.string().trim().min(1).max(200),
    color: appealColorSchema,
    behavior: appealStatusBehaviorSchema,
    isPublic: z.boolean(),
    isInitial: z.boolean(),
    isTerminal: z.boolean(),
    position: positionSchema,
  })
  .strict()
  .superRefine((value, context) => {
    if (value.behavior === 'legacy-other' && value.isInitial) {
      context.addIssue({
        code: 'custom',
        message: 'A legacy-only status cannot be an initial status.',
        path: ['isInitial'],
      })
    }
  })

export const appealTransitionRuleSchema = z
  .object({
    id: identifierSchema,
    fromStatusId: identifierSchema,
    toStatusId: identifierSchema,
    requiresResponse: z.boolean(),
    requiresResponsible: z.boolean(),
    isActive: z.boolean(),
    revision: revisionSchema,
  })
  .strict()
  .superRefine((value, context) => {
    if (value.fromStatusId === value.toStatusId) {
      context.addIssue({
        code: 'custom',
        message: 'A status transition must change the status.',
        path: ['toStatusId'],
      })
    }
  })

export const appealTransitionRuleWriteSchema = z
  .object({
    id: identifierSchema.optional(),
    fromStatusId: identifierSchema,
    toStatusId: identifierSchema,
    requiresResponse: z.boolean(),
    requiresResponsible: z.boolean(),
    isActive: z.boolean(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.fromStatusId === value.toStatusId) {
      context.addIssue({
        code: 'custom',
        message: 'A status transition must change the status.',
        path: ['toStatusId'],
      })
    }
  })

const appealAddressFieldShape = {
  country: nullableText(200),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/u)
    .nullable(),
  region: nullableText(300),
  district: nullableText(300),
  locality: nullableText(300),
  street: nullableText(300),
  building: nullableText(80),
  apartment: nullableText(80),
  postcode: nullableText(20),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  territorialUnitId: identifierSchema.nullable(),
} as const

const hasCoordinatePair = (value: {
  readonly latitude: number | null
  readonly longitude: number | null
}): boolean =>
  (value.latitude === null && value.longitude === null) ||
  (value.latitude !== null && value.longitude !== null)

export const appealAddressSchema = z
  .object({
    displayLabel: z.string().trim().min(1).max(1_000),
    provider: appealAddressProviderSchema,
    providerPlaceId: nullableText(500),
    ...appealAddressFieldShape,
  })
  .strict()
  .refine(hasCoordinatePair, {
    message: 'Latitude and longitude must be supplied together.',
    path: ['longitude'],
  })

export const appealAddressWriteSchema = z
  .object({
    displayLabel: z.string().trim().min(1).max(1_000),
    provider: z.enum(['photon', 'manual']),
    providerPlaceId: nullableText(500),
    ...appealAddressFieldShape,
  })
  .strict()
  .refine(hasCoordinatePair, {
    message: 'Latitude and longitude must be supplied together.',
    path: ['longitude'],
  })

export const appealAddressSelectionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('none') }).strict(),
  z.object({ kind: z.literal('profile-registration') }).strict(),
  z.object({ kind: z.literal('profile-living') }).strict(),
  z
    .object({
      kind: z.literal('custom'),
      address: appealAddressWriteSchema,
    })
    .strict(),
])

export const appealPublicAddressSchema = z
  .object({
    displayLabel: z.string().trim().min(1).max(1_000),
    locality: nullableText(300),
    latitude: z.number().min(-90).max(90).nullable(),
    longitude: z.number().min(-180).max(180).nullable(),
  })
  .strict()
  .refine(hasCoordinatePair, {
    message: 'Latitude and longitude must be supplied together.',
    path: ['longitude'],
  })

export const appealResponsibleWriteSchema = z.discriminatedUnion('kind', [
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
])

const appealResponsibleSnapshotShape = {
  title: z.string().trim().min(1).max(500),
  publicPath: z.string().startsWith('/').max(500).nullable(),
  isHistorical: z.boolean(),
} as const

export const appealResponsibleSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('community-structure-unit'),
      unit: communityStructureUnitReferenceSchema.nullable(),
      ...appealResponsibleSnapshotShape,
    })
    .strict(),
  z
    .object({
      kind: z.literal('enterprise'),
      enterprise: enterpriseReferenceSchema.nullable(),
      ...appealResponsibleSnapshotShape,
    })
    .strict(),
])

export const appealStoredFileSchema = z
  .object({
    relationId: identifierSchema,
    role: z.enum(['cover', 'gallery', 'video', 'document']),
    title: nullableText(300),
    position: positionSchema,
    originalName: z.string().trim().min(1).max(1_024),
    mediaType: z.enum([
      'image/jpeg',
      'image/png',
      'video/mp4',
      'application/pdf',
    ]),
    byteSize: z
      .number()
      .int()
      .positive()
      .max(10 * 1024 * 1024),
  })
  .strict()

export const appealFileWriteSchema = z
  .object({
    objectId: identifierSchema,
    title: nullableText(300),
    position: positionSchema,
  })
  .strict()

const appealMediaWriteShape = {
  coverObjectId: identifierSchema.nullable(),
  gallery: z.array(appealFileWriteSchema).max(5),
  videos: z.array(appealFileWriteSchema).max(5),
  documents: z.array(appealFileWriteSchema).max(5),
} as const

const validateMedia = (
  value: {
    readonly coverObjectId: string | null
    readonly gallery: readonly {
      readonly objectId: string
      readonly position: number
    }[]
    readonly videos: readonly {
      readonly objectId: string
      readonly position: number
    }[]
    readonly documents: readonly {
      readonly objectId: string
      readonly position: number
    }[]
  },
  context: z.RefinementCtx,
): void => {
  const allObjectIds = [
    ...(value.coverObjectId === null ? [] : [value.coverObjectId]),
    ...value.gallery.map(({ objectId }) => objectId),
    ...value.videos.map(({ objectId }) => objectId),
    ...value.documents.map(({ objectId }) => objectId),
  ]
  if (allObjectIds.length > 5) {
    context.addIssue({
      code: 'custom',
      message: 'An Appeal can contain at most five stored objects.',
      path: ['gallery'],
    })
  }
  addDuplicateIssue(
    allObjectIds,
    ['gallery'],
    'A stored object cannot be attached more than once.',
    context,
  )
  for (const key of ['gallery', 'videos', 'documents'] as const) {
    addDuplicateIssue(
      value[key].map(({ position }) => String(position)),
      [key],
      `${key} positions must be unique.`,
      context,
    )
  }
}

export const appealMediaWriteSchema = z
  .object(appealMediaWriteShape)
  .strict()
  .superRefine(validateMedia)

const appealContentWriteShape = {
  type: appealTypeSchema,
  topicId: identifierSchema,
  isPublic: z.boolean(),
  body: tiptapDocumentSchema,
  address: appealAddressSelectionSchema,
  ...appealMediaWriteShape,
} as const

const validateContentWrite = (
  value: z.infer<z.ZodObject<typeof appealContentWriteShape>>,
  context: z.RefinementCtx,
): void => {
  validateMedia(value, context)
}

export const appealCreateMineSchema = z
  .object(appealContentWriteShape)
  .strict()
  .superRefine(validateContentWrite)

export const appealCreateForMemberSchema = z
  .object({
    memberProfileId: identifierSchema,
    ...appealContentWriteShape,
  })
  .strict()
  .superRefine(validateContentWrite)

export const appealUpdateContentSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    ...appealContentWriteShape,
  })
  .strict()
  .superRefine(validateContentWrite)

export const appealActorSnapshotSchema = z
  .object({
    actorId: identifierSchema,
    displayName: z.string().trim().min(1).max(300),
    email: z.string().trim().email().max(320).nullable(),
    phone: nullableText(100),
  })
  .strict()

export const appealStatusEventSchema = z
  .object({
    id: identifierSchema,
    fromStatus: appealStatusSchema.nullable(),
    toStatus: appealStatusSchema,
    actor: appealActorSnapshotSchema,
    reason: nullableText(1_000),
    createdAt: timestampSchema,
    imported: z.boolean(),
  })
  .strict()

export const appealPublicStatusEventSchema = z
  .object({
    id: identifierSchema,
    fromStatus: appealStatusReferenceSchema.nullable(),
    toStatus: appealStatusReferenceSchema,
    createdAt: timestampSchema,
  })
  .strict()

const appealSummaryShape = {
  id: identifierSchema,
  number: z.string().trim().min(1).max(100),
  type: appealTypeSchema,
  topic: appealTopicReferenceSchema,
  status: appealStatusReferenceSchema,
  responsible: appealResponsibleSchema.nullable(),
  publicAddress: appealPublicAddressSchema.nullable(),
  bodyExcerpt: z.string().trim().max(500),
  publicPath: z.string().startsWith('/appeals/list/').max(500),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
} as const

export const appealSummarySchema = z.object(appealSummaryShape).strict()

export const appealMediaSchema = z
  .object({
    cover: appealStoredFileSchema.nullable(),
    gallery: z.array(appealStoredFileSchema).max(5),
    videos: z.array(appealStoredFileSchema).max(5),
    documents: z.array(appealStoredFileSchema).max(5),
  })
  .strict()

export const appealPublicDetailSchema = z
  .object({
    ...appealSummaryShape,
    bodyHtml: z.string().max(1_000_000),
    responseHtml: z.string().max(1_000_000).nullable(),
    media: appealMediaSchema,
    history: z.array(appealPublicStatusEventSchema).max(1_000),
  })
  .strict()

const appealOwnerDetailShape = {
  ...appealSummaryShape,
  source: appealSourceSchema,
  isPublic: z.boolean(),
  bodyHtml: z.string().max(1_000_000),
  responseHtml: z.string().max(1_000_000).nullable(),
  address: appealAddressSchema.nullable(),
  media: appealMediaSchema,
  history: z.array(appealPublicStatusEventSchema).max(1_000),
  revision: revisionSchema,
} as const

export const appealMineDetailSchema = z.object(appealOwnerDetailShape).strict()

export const appealAdminDetailSchema = z
  .object({
    ...appealOwnerDetailShape,
    author: appealActorSnapshotSchema,
    submittedBy: appealActorSnapshotSchema,
    body: tiptapDocumentSchema,
    response: tiptapDocumentSchema.nullable(),
    history: z.array(appealStatusEventSchema).max(1_000),
  })
  .strict()

const appealListBaseShape = {
  query: querySchema.default(''),
  type: z.array(appealTypeSchema).max(3).default([]),
  topicIds: z.array(identifierSchema).max(100).default([]),
  statusIds: z.array(identifierSchema).max(100).default([]),
  responsibleIds: z.array(identifierSchema).max(100).default([]),
  createdFrom: timestampSchema.nullable().default(null),
  createdTo: timestampSchema.nullable().default(null),
  page: pageSchema.default(1),
} as const

const validateListInput = (
  value: {
    readonly type: readonly string[]
    readonly topicIds: readonly string[]
    readonly statusIds: readonly string[]
    readonly responsibleIds: readonly string[]
    readonly createdFrom: string | null
    readonly createdTo: string | null
  },
  context: z.RefinementCtx,
): void => {
  for (const [path, values] of [
    ['type', value.type],
    ['topicIds', value.topicIds],
    ['statusIds', value.statusIds],
    ['responsibleIds', value.responsibleIds],
  ] as const) {
    addDuplicateIssue(values, [path], `${path} must be unique.`, context)
  }
  addDateRangeIssue(value.createdFrom, value.createdTo, context)
}

export const appealPublicListInputSchema = z
  .object({
    ...appealListBaseShape,
    pageSize: publicPageSizeSchema.default(24),
    sort: z
      .enum(['created-desc', 'created-asc', 'updated-desc'])
      .default('created-desc'),
    hasMapPosition: z.boolean().nullable().default(null),
  })
  .strict()
  .superRefine(validateListInput)

export const appealMineListInputSchema = z
  .object({
    statusIds: z.array(identifierSchema).max(100).default([]),
    page: pageSchema.default(1),
    pageSize: publicPageSizeSchema.default(20),
  })
  .strict()
  .superRefine((value, context) => {
    addDuplicateIssue(
      value.statusIds,
      ['statusIds'],
      'Status IDs must be unique.',
      context,
    )
  })

export const appealAdminListInputSchema = z
  .object({
    ...appealListBaseShape,
    sources: z.array(appealSourceSchema).max(2).default([]),
    privacy: z.enum(['all', 'public', 'private']).default('all'),
    behaviors: z.array(appealStatusBehaviorSchema).max(6).default([]),
    pageSize: adminPageSizeSchema.default(50),
    sort: z
      .enum([
        'created-desc',
        'created-asc',
        'updated-desc',
        'number-asc',
        'number-desc',
      ])
      .default('created-desc'),
  })
  .strict()
  .superRefine((value, context) => {
    validateListInput(value, context)
    addDuplicateIssue(
      value.sources,
      ['sources'],
      'Sources must be unique.',
      context,
    )
    addDuplicateIssue(
      value.behaviors,
      ['behaviors'],
      'Behaviors must be unique.',
      context,
    )
  })

export const appealSummaryListSchema = z
  .object({
    items: z.array(appealSummarySchema),
    page: pageSchema,
    pageSize: z.number().int().min(1).max(100),
    total: z.number().int().min(0),
  })
  .strict()

export const appealAdminListSchema = z
  .object({
    items: z.array(appealAdminDetailSchema),
    page: pageSchema,
    pageSize: adminPageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export const appealPolicyContentSchema = z
  .object({
    contentHtml: z.string().max(1_000_000),
    version: z.string().trim().min(1).max(100),
    effectiveAt: timestampSchema,
  })
  .strict()

const appealProfileRequirementsShape = {
  addressMode: appealAddressModeSchema,
  requireBirthDate: z.boolean(),
  requirePhone: z.boolean(),
  requireEmail: z.boolean(),
  requireSocialStatus: z.boolean(),
  requirePreferentialCategory: z.boolean(),
} as const

const appealPolicyWriteShape = {
  content: tiptapDocumentSchema,
  version: z.string().trim().min(1).max(100),
  effectiveAt: timestampSchema,
} as const

const appealSettingsWriteShape = {
  profileRequirements: z.object(appealProfileRequirementsShape).strict(),
  rules: z.object(appealPolicyWriteShape).strict(),
  terms: z.object(appealPolicyWriteShape).strict(),
  relatedDocumentIds: z.array(identifierSchema).max(100),
  reminderAfterHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 365)
    .nullable(),
} as const

export const appealSettingsWriteSchema = z
  .object(appealSettingsWriteShape)
  .strict()
  .superRefine((value, context) => {
    addDuplicateIssue(
      value.relatedDocumentIds,
      ['relatedDocumentIds'],
      'Related Document IDs must be unique.',
      context,
    )
  })

export const appealSettingsSchema = z
  .object({
    profileRequirements: z.object(appealProfileRequirementsShape).strict(),
    rules: z
      .object({
        ...appealPolicyWriteShape,
        contentHtml: z.string().max(1_000_000),
      })
      .strict(),
    terms: z
      .object({
        ...appealPolicyWriteShape,
        contentHtml: z.string().max(1_000_000),
      })
      .strict(),
    relatedDocuments: z.array(documentReferenceSchema).max(100),
    reminderAfterHours: z
      .number()
      .int()
      .min(1)
      .max(24 * 365)
      .nullable(),
    revision: revisionSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const appealOverviewSchema = z
  .object({
    hotline: z
      .object({
        label: z.string().trim().min(1).max(300),
        phone: nullableText(100),
        email: z.string().trim().email().max(320).nullable(),
      })
      .strict()
      .nullable(),
    rules: appealPolicyContentSchema,
    terms: appealPolicyContentSchema,
    relatedDocuments: z.array(documentReferenceSchema).max(24),
    statistics: z
      .object({
        publicAppeals: z.number().int().min(0),
        resolvedAppeals: z.number().int().min(0),
      })
      .strict(),
    latest: z.array(appealSummarySchema).max(12),
  })
  .strict()

export const appealTransitionInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    targetStatusId: identifierSchema,
    reason: nullableText(1_000),
    response: tiptapDocumentSchema.nullable(),
    responsible: appealResponsibleWriteSchema.nullable(),
  })
  .strict()

export const appealAdminReferencesSchema = z
  .object({
    workflowRevision: revisionSchema,
    topics: z.array(appealTopicSchema),
    statuses: z.array(appealStatusSchema),
    transitionRules: z.array(appealTransitionRuleSchema),
    communityStructureUnits: z.array(communityStructureUnitReferenceSchema),
    enterprises: z.array(enterpriseReferenceSchema),
    documents: z.array(documentReferenceSchema),
  })
  .strict()

const countByLabelSchema = z
  .object({
    key: z.string().trim().min(1).max(500),
    label: z.string().trim().min(1).max(500),
    count: z.number().int().min(0),
  })
  .strict()

export const appealAdminStatisticsSchema = z
  .object({
    total: z.number().int().min(0),
    uniqueAuthors: z.number().int().min(0),
    public: z.number().int().min(0),
    private: z.number().int().min(0),
    byType: z.array(countByLabelSchema),
    byTopic: z.array(countByLabelSchema),
    byStatus: z.array(countByLabelSchema),
    byLocality: z.array(countByLabelSchema),
  })
  .strict()

export const appealDownloadInputSchema = z
  .object({
    relationId: identifierSchema,
  })
  .strict()

export const appealDownloadSchema = z
  .object({
    url: z.string().url(),
    filename: z.string().trim().min(1).max(1_024),
    mediaType: z.string().trim().min(1).max(255),
    expiresAt: timestampSchema,
  })
  .strict()

export const appealExportInputSchema = z
  .object({
    filters: appealAdminListInputSchema,
    format: z.enum(['csv', 'xlsx']),
  })
  .strict()

export const appealExportSchema = z
  .object({
    download: appealDownloadSchema,
    rowCount: z.number().int().min(0),
  })
  .strict()

export const appealNotificationDeliverySchema = z
  .object({
    id: identifierSchema,
    appealId: identifierSchema,
    templateKey: z.string().trim().min(1).max(200),
    state: appealNotificationStateSchema,
    attemptCount: z.number().int().min(0).max(1_000),
    nextAttemptAt: timestampSchema.nullable(),
    deliveredAt: timestampSchema.nullable(),
    lastErrorCode: nullableText(200),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const appealNotificationListInputSchema = z
  .object({
    appealId: identifierSchema.nullable().default(null),
    states: z.array(appealNotificationStateSchema).max(4).default([]),
    page: pageSchema.default(1),
    pageSize: adminPageSizeSchema.default(50),
  })
  .strict()
  .superRefine((value, context) => {
    addDuplicateIssue(
      value.states,
      ['states'],
      'Notification states must be unique.',
      context,
    )
  })

export const appealNotificationListSchema = z
  .object({
    items: z.array(appealNotificationDeliverySchema),
    page: pageSchema,
    pageSize: adminPageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export type AppealType = z.infer<typeof appealTypeSchema>
export type AppealSource = z.infer<typeof appealSourceSchema>
export type AppealStatusBehavior = z.infer<typeof appealStatusBehaviorSchema>
export type AppealTopic = z.infer<typeof appealTopicSchema>
export type AppealStatus = z.infer<typeof appealStatusSchema>
export type AppealAddress = z.infer<typeof appealAddressSchema>
export type AppealResponsible = z.infer<typeof appealResponsibleSchema>
export type AppealCreateMine = z.infer<typeof appealCreateMineSchema>
export type AppealCreateForMember = z.infer<typeof appealCreateForMemberSchema>
export type AppealUpdateContent = z.infer<typeof appealUpdateContentSchema>
export type AppealSummary = z.infer<typeof appealSummarySchema>
export type AppealPublicDetail = z.infer<typeof appealPublicDetailSchema>
export type AppealMineDetail = z.infer<typeof appealMineDetailSchema>
export type AppealAdminDetail = z.infer<typeof appealAdminDetailSchema>
export type AppealSettings = z.infer<typeof appealSettingsSchema>
export type AppealSettingsWrite = z.infer<typeof appealSettingsWriteSchema>
export type AppealWriteDocument = TiptapDocument

export { emptyTiptapDocument as emptyAppealDocument }

const emptyInputSchema = z.object({}).strict()
const identifierInputSchema = z.object({ id: identifierSchema }).strict()

const publicReadErrors = {
  NOT_FOUND: {
    message: 'Appeals is disabled or the public Appeal was not found.',
  },
} as const

const memberReadErrors = {
  ...publicReadErrors,
  UNAUTHORIZED: { message: 'Municipality membership is required.' },
  FORBIDDEN: { message: 'The Appeal does not belong to this member.' },
} as const

const memberWriteErrors = {
  ...memberReadErrors,
  CONFLICT: {
    message:
      'The profile, initial workflow state, relation, file, or submission conflicts.',
  },
} as const

const adminReadErrors = {
  FEATURE_DISABLED: {
    message: 'Appeals is disabled for this municipality.',
  },
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Appeals permission is required.' },
} as const

const writeErrors = {
  ...adminReadErrors,
  NOT_FOUND: { message: 'The record or reference was not found.' },
  CONFLICT: {
    message:
      'The revision, workflow transition, relation, number, file, or dictionary conflicts.',
  },
} as const

export const appealsContract = {
  public: {
    overview: oc
      .errors(publicReadErrors)
      .input(emptyInputSchema)
      .output(appealOverviewSchema),
    topics: oc
      .errors(publicReadErrors)
      .input(emptyInputSchema)
      .output(z.array(appealTopicReferenceSchema).max(100)),
    list: oc
      .errors(publicReadErrors)
      .input(appealPublicListInputSchema)
      .output(appealSummaryListSchema),
    get: oc
      .errors(publicReadErrors)
      .input(identifierInputSchema)
      .output(appealPublicDetailSchema),
    rules: oc
      .errors(publicReadErrors)
      .input(emptyInputSchema)
      .output(appealPolicyContentSchema),
    terms: oc
      .errors(publicReadErrors)
      .input(emptyInputSchema)
      .output(appealPolicyContentSchema),
    download: oc
      .errors(publicReadErrors)
      .input(appealDownloadInputSchema)
      .output(appealDownloadSchema),
  },
  member: {
    listMine: oc
      .errors(memberReadErrors)
      .input(appealMineListInputSchema)
      .output(appealSummaryListSchema),
    getMine: oc
      .errors(memberReadErrors)
      .input(identifierInputSchema)
      .output(appealMineDetailSchema),
    createMine: oc
      .errors(memberWriteErrors)
      .input(appealCreateMineSchema)
      .output(appealMineDetailSchema),
    downloadMine: oc
      .errors(memberReadErrors)
      .input(appealDownloadInputSchema)
      .output(appealDownloadSchema),
  },
  admin: {
    references: oc
      .errors(adminReadErrors)
      .input(emptyInputSchema)
      .output(appealAdminReferencesSchema),
    list: oc
      .errors(adminReadErrors)
      .input(appealAdminListInputSchema)
      .output(appealAdminListSchema),
    get: oc
      .errors(writeErrors)
      .input(identifierInputSchema)
      .output(appealAdminDetailSchema),
    createForMember: oc
      .errors(writeErrors)
      .input(appealCreateForMemberSchema)
      .output(appealAdminDetailSchema),
    updateContent: oc
      .errors(writeErrors)
      .input(appealUpdateContentSchema)
      .output(appealAdminDetailSchema),
    transition: oc
      .errors(writeErrors)
      .input(appealTransitionInputSchema)
      .output(appealAdminDetailSchema),
    download: oc
      .errors(writeErrors)
      .input(appealDownloadInputSchema)
      .output(appealDownloadSchema),
    topics: {
      list: oc
        .errors(adminReadErrors)
        .input(
          z.object({ includeInactive: z.boolean().default(true) }).strict(),
        )
        .output(z.array(appealTopicSchema)),
      create: oc
        .errors(writeErrors)
        .input(appealTopicWriteSchema)
        .output(appealTopicSchema),
      update: oc
        .errors(writeErrors)
        .input(appealTopicUpdateSchema)
        .output(appealTopicSchema),
      deactivate: oc
        .errors(writeErrors)
        .input(appealDictionaryStateInputSchema)
        .output(appealTopicSchema),
      reactivate: oc
        .errors(writeErrors)
        .input(appealDictionaryStateInputSchema)
        .output(appealTopicSchema),
    },
    statuses: {
      list: oc
        .errors(adminReadErrors)
        .input(
          z.object({ includeInactive: z.boolean().default(true) }).strict(),
        )
        .output(z.array(appealStatusSchema)),
      create: oc
        .errors(writeErrors)
        .input(appealStatusWriteSchema)
        .output(appealStatusSchema),
      update: oc
        .errors(writeErrors)
        .input(appealStatusUpdateSchema)
        .output(appealStatusSchema),
      deactivate: oc
        .errors(writeErrors)
        .input(appealDictionaryStateInputSchema)
        .output(appealStatusSchema),
      reactivate: oc
        .errors(writeErrors)
        .input(appealDictionaryStateInputSchema)
        .output(appealStatusSchema),
    },
    workflow: {
      replace: oc
        .errors(writeErrors)
        .input(
          z
            .object({
              expectedRevision: revisionSchema,
              transitions: z.array(appealTransitionRuleWriteSchema).max(1_000),
            })
            .strict(),
        )
        .output(z.array(appealTransitionRuleSchema)),
    },
    settings: {
      get: oc
        .errors(adminReadErrors)
        .input(emptyInputSchema)
        .output(appealSettingsSchema),
      update: oc
        .errors(writeErrors)
        .input(
          z
            .object({
              expectedRevision: revisionSchema,
              data: appealSettingsWriteSchema,
            })
            .strict(),
        )
        .output(appealSettingsSchema),
    },
    statistics: oc
      .errors(adminReadErrors)
      .input(appealAdminListInputSchema)
      .output(appealAdminStatisticsSchema),
    export: oc
      .errors(writeErrors)
      .input(appealExportInputSchema)
      .output(appealExportSchema),
    notifications: {
      list: oc
        .errors(adminReadErrors)
        .input(appealNotificationListInputSchema)
        .output(appealNotificationListSchema),
      retry: oc
        .errors(writeErrors)
        .input(z.object({ deliveryId: identifierSchema }).strict())
        .output(appealNotificationDeliverySchema),
    },
  },
}

export type AppealsContractClient = ContractRouterClient<typeof appealsContract>
