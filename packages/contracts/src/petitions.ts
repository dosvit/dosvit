import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

import { communityStructureUnitReferenceSchema } from './community-structure'
import { documentReferenceSchema } from './documents'
import { enterpriseReferenceSchema } from './enterprises-registry'
import { newsArticleCardSchema } from './news'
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

export const petitionLifecycleSchema = z.enum([
  'pending-moderation',
  'collecting',
  'insufficient-support',
  'awaiting-response',
  'answered',
  'rejected',
])

export const petitionPublicLifecycleSchema = z.enum([
  'collecting',
  'insufficient-support',
  'awaiting-response',
  'answered',
])

export const petitionSourceSchema = z.enum(['citizen', 'admin'])

export const petitionAddressModeSchema = z.enum([
  'registration',
  'living',
  'either',
  'both',
  'none',
])

export const petitionNotificationStateSchema = z.enum([
  'pending',
  'delivered',
  'failed',
  'cancelled',
])

export const petitionColorSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/u, 'Color must be a six-digit hexadecimal value.')

export const petitionCategoryCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)

export const petitionCategorySchema = z
  .object({
    id: identifierSchema,
    code: petitionCategoryCodeSchema,
    label: z.string().trim().min(1).max(200),
    color: petitionColorSchema,
    isActive: z.boolean(),
    position: positionSchema,
    revision: revisionSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const petitionCategoryReferenceSchema = z
  .object({
    id: identifierSchema,
    code: petitionCategoryCodeSchema,
    label: z.string().trim().min(1).max(200),
    color: petitionColorSchema,
    isActive: z.boolean(),
  })
  .strict()

export const petitionActiveCategorySchema = petitionCategoryReferenceSchema
  .extend({ isActive: z.literal(true) })
  .strict()

export const petitionActiveCategoryListSchema = z
  .array(petitionActiveCategorySchema)
  .max(500)

export const petitionCategoryWriteSchema = z
  .object({
    code: petitionCategoryCodeSchema,
    label: z.string().trim().min(1).max(200),
    color: petitionColorSchema,
    position: positionSchema,
  })
  .strict()

export const petitionCategoryUpdateSchema = petitionCategoryWriteSchema
  .extend({
    id: identifierSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

export const petitionStateInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
  })
  .strict()

const petitionAddressFieldShape = {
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
} as const

const hasCoordinatePair = (value: {
  readonly latitude: number | null
  readonly longitude: number | null
}): boolean =>
  (value.latitude === null && value.longitude === null) ||
  (value.latitude !== null && value.longitude !== null)

export const petitionAddressWriteSchema = z
  .object({
    displayLabel: z.string().trim().min(1).max(1_000),
    provider: z.enum(['photon', 'manual']),
    providerPlaceId: nullableText(500),
    ...petitionAddressFieldShape,
  })
  .strict()
  .refine(hasCoordinatePair, {
    message: 'Latitude and longitude must be supplied together.',
    path: ['longitude'],
  })

export const petitionAddressSchema = z
  .object({
    displayLabel: z.string().trim().min(1).max(1_000),
    provider: z.enum(['photon', 'manual', 'legacy-unverified']),
    providerPlaceId: nullableText(500),
    ...petitionAddressFieldShape,
  })
  .strict()
  .refine(hasCoordinatePair, {
    message: 'Latitude and longitude must be supplied together.',
    path: ['longitude'],
  })

export const petitionResponsibleWriteSchema = z.discriminatedUnion('kind', [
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

const responsibleSnapshotShape = {
  title: z.string().trim().min(1).max(500),
  publicPath: z.string().startsWith('/').max(500).nullable(),
  isHistorical: z.boolean(),
} as const

export const petitionResponsibleSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('community-structure-unit'),
      unit: communityStructureUnitReferenceSchema.nullable(),
      ...responsibleSnapshotShape,
    })
    .strict(),
  z
    .object({
      kind: z.literal('enterprise'),
      enterprise: enterpriseReferenceSchema.nullable(),
      ...responsibleSnapshotShape,
    })
    .strict(),
])

export const petitionReceptionScheduleWriteSchema = z
  .object({
    id: identifierSchema.optional(),
    displayDays: z.string().trim().min(1).max(300),
    displayTime: z.string().trim().min(1).max(300),
    normalizedDay: z
      .enum([
        'monday',
        'tuesday',
        'wednesday',
        'thursday',
        'friday',
        'saturday',
        'sunday',
      ])
      .nullable(),
    startsAt: z
      .string()
      .regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/u)
      .nullable(),
    endsAt: z
      .string()
      .regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/u)
      .nullable(),
    position: positionSchema,
  })
  .strict()
  .superRefine((value, context) => {
    const normalized = [
      value.normalizedDay,
      value.startsAt,
      value.endsAt,
    ].filter((item) => item !== null)
    if (normalized.length !== 0 && normalized.length !== 3) {
      context.addIssue({
        code: 'custom',
        message: 'A normalized schedule requires day, start, and end.',
        path: ['normalizedDay'],
      })
    }
    if (
      value.startsAt !== null &&
      value.endsAt !== null &&
      value.endsAt <= value.startsAt
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Reception end time must be later than its start.',
        path: ['endsAt'],
      })
    }
  })

export const petitionReceptionContactWriteSchema = z
  .object({
    id: identifierSchema.optional(),
    kind: z.enum(['phone', 'email']),
    value: z.string().trim().min(1).max(320),
    position: positionSchema,
  })
  .strict()
  .superRefine((value, context) => {
    if (value.kind === 'email' && !z.email().safeParse(value.value).success) {
      context.addIssue({
        code: 'custom',
        message: 'Email contact must be a valid email address.',
        path: ['value'],
      })
    }
  })

const receptionPointWriteShape = {
  name: z.string().trim().min(1).max(300),
  address: petitionAddressWriteSchema,
  schedules: z.array(petitionReceptionScheduleWriteSchema).max(50),
  contacts: z.array(petitionReceptionContactWriteSchema).max(50),
  position: positionSchema,
} as const

const validateReceptionPoint = (
  value: {
    readonly schedules: readonly {
      readonly id?: string | undefined
      readonly position: number
    }[]
    readonly contacts: readonly {
      readonly id?: string | undefined
      readonly position: number
    }[]
  },
  context: z.RefinementCtx,
): void => {
  for (const [key, rows] of [
    ['schedules', value.schedules],
    ['contacts', value.contacts],
  ] as const) {
    addDuplicateIssue(
      rows.map(({ position }) => String(position)),
      [key],
      `${key} positions must be unique.`,
      context,
    )
    addDuplicateIssue(
      rows.flatMap(({ id }) => (id ? [id] : [])),
      [key],
      `${key} IDs must be unique.`,
      context,
    )
  }
}

export const petitionReceptionPointWriteSchema = z
  .object(receptionPointWriteShape)
  .strict()
  .superRefine(validateReceptionPoint)

export const petitionReceptionPointUpdateSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    ...receptionPointWriteShape,
  })
  .strict()
  .superRefine(validateReceptionPoint)

export const petitionReceptionScheduleSchema = z
  .object({
    id: identifierSchema,
    displayDays: z.string().trim().min(1).max(300),
    displayTime: z.string().trim().min(1).max(300),
    normalizedDay: z
      .enum([
        'monday',
        'tuesday',
        'wednesday',
        'thursday',
        'friday',
        'saturday',
        'sunday',
      ])
      .nullable(),
    startsAt: nullableText(5),
    endsAt: nullableText(5),
    position: positionSchema,
  })
  .strict()

export const petitionReceptionContactSchema = z
  .object({
    id: identifierSchema,
    kind: z.enum(['phone', 'email']),
    value: z.string().trim().min(1).max(320),
    position: positionSchema,
  })
  .strict()

export const petitionReceptionPointSchema = z
  .object({
    id: identifierSchema,
    name: z.string().trim().min(1).max(300),
    address: petitionAddressSchema,
    schedules: z.array(petitionReceptionScheduleSchema).max(50),
    contacts: z.array(petitionReceptionContactSchema).max(50),
    isActive: z.boolean(),
    position: positionSchema,
    revision: revisionSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const petitionStoredFileSchema = z
  .object({
    relationId: identifierSchema,
    role: z.enum(['cover', 'gallery', 'document', 'response']),
    title: nullableText(300),
    position: positionSchema,
    originalName: z.string().trim().min(1).max(1_024),
    mediaType: z.string().trim().min(1).max(255),
    byteSize: z
      .number()
      .int()
      .positive()
      .max(10 * 1024 * 1024),
  })
  .strict()

export const petitionAdminStoredFileSchema = petitionStoredFileSchema
  .extend({ objectId: identifierSchema })
  .strict()

export const petitionFileWriteSchema = z
  .object({
    objectId: identifierSchema,
    title: nullableText(300),
    position: positionSchema,
  })
  .strict()

const petitionMediaWriteShape = {
  coverObjectId: identifierSchema.nullable(),
  gallery: z.array(petitionFileWriteSchema).max(5),
  documents: z.array(petitionFileWriteSchema).max(5),
} as const

const validateMedia = (
  value: {
    readonly coverObjectId: string | null
    readonly gallery: readonly {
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
  const ids = [
    ...(value.coverObjectId === null ? [] : [value.coverObjectId]),
    ...value.gallery.map(({ objectId }) => objectId),
    ...value.documents.map(({ objectId }) => objectId),
  ]
  if (ids.length > 5) {
    context.addIssue({
      code: 'custom',
      message: 'A Petition submission can contain at most five stored objects.',
      path: ['gallery'],
    })
  }
  addDuplicateIssue(
    ids,
    ['gallery'],
    'A stored object cannot be attached more than once.',
    context,
  )
  for (const key of ['gallery', 'documents'] as const) {
    addDuplicateIssue(
      value[key].map(({ position }) => String(position)),
      [key],
      `${key} positions must be unique.`,
      context,
    )
  }
}

const petitionContentWriteShape = {
  title: z.string().trim().min(1).max(300),
  categoryId: identifierSchema,
  body: tiptapDocumentSchema,
  ...petitionMediaWriteShape,
} as const

export const petitionCreateMineSchema = z
  .object(petitionContentWriteShape)
  .strict()
  .superRefine(validateMedia)

export const petitionCreateForMemberSchema = z
  .object({
    memberProfileId: identifierSchema,
    ...petitionContentWriteShape,
  })
  .strict()
  .superRefine(validateMedia)

export const petitionUpdateContentSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    ...petitionContentWriteShape,
  })
  .strict()
  .superRefine(validateMedia)

export const petitionActorSnapshotSchema = z
  .object({
    actorId: identifierSchema,
    displayName: z.string().trim().min(1).max(300),
    email: z.string().trim().email().max(320).nullable(),
    phone: nullableText(100),
  })
  .strict()

export const petitionLifecycleEventPublicSchema = z
  .object({
    id: identifierSchema,
    from: petitionLifecycleSchema.nullable(),
    to: petitionLifecycleSchema,
    createdAt: timestampSchema,
  })
  .strict()

export const petitionLifecycleEventAdminSchema =
  petitionLifecycleEventPublicSchema
    .extend({
      actor: petitionActorSnapshotSchema,
      reason: nullableText(1_000),
      imported: z.boolean(),
    })
    .strict()

const petitionSummaryShape = {
  id: identifierSchema,
  number: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  title: z.string().trim().min(1).max(300),
  lifecycle: petitionPublicLifecycleSchema,
  category: petitionCategoryReferenceSchema,
  responsible: petitionResponsibleSchema.nullable(),
  signatureCount: z.number().int().min(0),
  requiredSignatureCount: z.number().int().positive(),
  publishedAt: timestampSchema,
  signatureDeadlineAt: timestampSchema,
  answeredAt: timestampSchema.nullable(),
  bodyExcerpt: z.string().trim().max(500),
  publicPath: z.string().startsWith('/petitions/show/').max(500),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
} as const

export const petitionSummarySchema = z
  .object(petitionSummaryShape)
  .strict()
  .superRefine((value, context) => {
    if (
      Date.parse(value.signatureDeadlineAt) <= Date.parse(value.publishedAt)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'The signature deadline must be after publication.',
        path: ['signatureDeadlineAt'],
      })
    }
  })

export const petitionMineSummarySchema = z
  .object({
    id: identifierSchema,
    number: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    title: z.string().trim().min(1).max(300),
    lifecycle: petitionLifecycleSchema,
    category: petitionCategoryReferenceSchema,
    responsible: petitionResponsibleSchema.nullable(),
    signatureCount: z.number().int().min(0),
    requiredSignatureCount: z.number().int().positive(),
    publishedAt: timestampSchema.nullable(),
    signatureDeadlineAt: timestampSchema.nullable(),
    answeredAt: timestampSchema.nullable(),
    bodyExcerpt: z.string().trim().max(500),
    publicPath: z.string().startsWith('/petitions/show/').max(500).nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()
  .superRefine((value, context) => {
    const hasPublishedAt = value.publishedAt !== null
    const hasDeadline = value.signatureDeadlineAt !== null
    if (hasPublishedAt !== hasDeadline) {
      context.addIssue({
        code: 'custom',
        message:
          'Publication and signature deadline must be supplied together.',
        path: ['signatureDeadlineAt'],
      })
      return
    }
    if (
      value.publishedAt !== null &&
      value.signatureDeadlineAt !== null &&
      Date.parse(value.signatureDeadlineAt) <= Date.parse(value.publishedAt)
    ) {
      context.addIssue({
        code: 'custom',
        message: 'The signature deadline must be after publication.',
        path: ['signatureDeadlineAt'],
      })
    }
    if ((value.publicPath !== null) !== hasPublishedAt) {
      context.addIssue({
        code: 'custom',
        message: 'Only published Petitions can have a public path.',
        path: ['publicPath'],
      })
    }
  })

export const petitionMediaSchema = z
  .object({
    cover: petitionStoredFileSchema.nullable(),
    gallery: z.array(petitionStoredFileSchema).max(5),
    documents: z.array(petitionStoredFileSchema).max(5),
    response: z.array(petitionStoredFileSchema).max(5),
  })
  .strict()

export const petitionAdminMediaSchema = z
  .object({
    cover: petitionAdminStoredFileSchema.nullable(),
    gallery: z.array(petitionAdminStoredFileSchema).max(5),
    documents: z.array(petitionAdminStoredFileSchema).max(5),
    response: z.array(petitionAdminStoredFileSchema).max(5),
  })
  .strict()

export const petitionPublicDetailSchema = z
  .object({
    ...petitionSummaryShape,
    bodyHtml: z.string().max(1_000_000),
    responseHtml: z.string().max(1_000_000).nullable(),
    media: petitionMediaSchema,
    history: z.array(petitionLifecycleEventPublicSchema).max(1_000),
    similar: z.array(petitionSummarySchema).max(12),
  })
  .strict()

const petitionOwnerShape = {
  id: identifierSchema,
  number: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  title: z.string().trim().min(1).max(300),
  lifecycle: petitionLifecycleSchema,
  category: petitionCategoryReferenceSchema,
  responsible: petitionResponsibleSchema.nullable(),
  signatureCount: z.number().int().min(0),
  requiredSignatureCount: z.number().int().positive(),
  signatureDurationDays: z.number().int().positive().max(3_650),
  publishedAt: timestampSchema.nullable(),
  signatureDeadlineAt: timestampSchema.nullable(),
  answeredAt: timestampSchema.nullable(),
  bodyHtml: z.string().max(1_000_000),
  responseHtml: z.string().max(1_000_000).nullable(),
  media: petitionMediaSchema,
  history: z.array(petitionLifecycleEventPublicSchema).max(1_000),
  source: petitionSourceSchema,
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  revision: revisionSchema,
} as const

export const petitionMineDetailSchema = z.object(petitionOwnerShape).strict()

export const petitionAdminDetailSchema = z
  .object({
    ...petitionOwnerShape,
    media: petitionAdminMediaSchema,
    author: petitionActorSnapshotSchema,
    submittedBy: petitionActorSnapshotSchema,
    body: tiptapDocumentSchema,
    response: tiptapDocumentSchema.nullable(),
    history: z.array(petitionLifecycleEventAdminSchema).max(1_000),
  })
  .strict()

const petitionListBaseShape = {
  query: z.string().trim().max(200).default(''),
  categoryIds: z.array(identifierSchema).max(100).default([]),
  responsibleIds: z.array(identifierSchema).max(100).default([]),
  signatureCountMin: z.number().int().min(0).nullable().default(null),
  signatureCountMax: z.number().int().min(0).nullable().default(null),
  createdFrom: timestampSchema.nullable().default(null),
  createdTo: timestampSchema.nullable().default(null),
  page: pageSchema.default(1),
} as const

const validateList = (
  value: {
    readonly categoryIds: readonly string[]
    readonly responsibleIds: readonly string[]
    readonly signatureCountMin: number | null
    readonly signatureCountMax: number | null
    readonly createdFrom: string | null
    readonly createdTo: string | null
  },
  context: z.RefinementCtx,
): void => {
  addDuplicateIssue(
    value.categoryIds,
    ['categoryIds'],
    'Category IDs must be unique.',
    context,
  )
  addDuplicateIssue(
    value.responsibleIds,
    ['responsibleIds'],
    'Responsible IDs must be unique.',
    context,
  )
  if (
    value.signatureCountMin !== null &&
    value.signatureCountMax !== null &&
    value.signatureCountMax < value.signatureCountMin
  ) {
    context.addIssue({
      code: 'custom',
      message: 'Signature count range is reversed.',
      path: ['signatureCountMax'],
    })
  }
  if (
    value.createdFrom !== null &&
    value.createdTo !== null &&
    Date.parse(value.createdTo) < Date.parse(value.createdFrom)
  ) {
    context.addIssue({
      code: 'custom',
      message: 'Creation date range is reversed.',
      path: ['createdTo'],
    })
  }
}

export const petitionPublicListInputSchema = z
  .object({
    ...petitionListBaseShape,
    lifecycles: z.array(petitionPublicLifecycleSchema).max(4).default([]),
    pageSize: publicPageSizeSchema.default(24),
    sort: z
      .enum([
        'published-desc',
        'published-asc',
        'signatures-desc',
        'deadline-asc',
      ])
      .default('published-desc'),
  })
  .strict()
  .superRefine((value, context) => {
    validateList(value, context)
    addDuplicateIssue(
      value.lifecycles,
      ['lifecycles'],
      'Lifecycle filters must be unique.',
      context,
    )
  })

export const petitionMemberListInputSchema = z
  .object({
    lifecycles: z.array(petitionLifecycleSchema).max(6).default([]),
    page: pageSchema.default(1),
    pageSize: publicPageSizeSchema.default(20),
  })
  .strict()
  .superRefine((value, context) => {
    addDuplicateIssue(
      value.lifecycles,
      ['lifecycles'],
      'Lifecycle filters must be unique.',
      context,
    )
  })

export const petitionAdminListInputSchema = z
  .object({
    ...petitionListBaseShape,
    lifecycles: z.array(petitionLifecycleSchema).max(6).default([]),
    sources: z.array(petitionSourceSchema).max(2).default([]),
    pageSize: adminPageSizeSchema.default(50),
    sort: z
      .enum([
        'created-desc',
        'created-asc',
        'published-desc',
        'signatures-desc',
        'deadline-asc',
        'number-asc',
        'number-desc',
      ])
      .default('created-desc'),
  })
  .strict()
  .superRefine((value, context) => {
    validateList(value, context)
    addDuplicateIssue(
      value.lifecycles,
      ['lifecycles'],
      'Lifecycle filters must be unique.',
      context,
    )
    addDuplicateIssue(
      value.sources,
      ['sources'],
      'Sources must be unique.',
      context,
    )
  })

export const petitionSummaryListSchema = z
  .object({
    items: z.array(petitionSummarySchema),
    page: pageSchema,
    pageSize: z.number().int().min(1).max(100),
    total: z.number().int().min(0),
  })
  .strict()

export const petitionMineSummaryListSchema = z
  .object({
    items: z.array(petitionMineSummarySchema),
    page: pageSchema,
    pageSize: publicPageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export const petitionAdminListSchema = z
  .object({
    items: z.array(petitionAdminDetailSchema),
    page: pageSchema,
    pageSize: adminPageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export const petitionSignatureStateSchema = z
  .object({
    petitionId: identifierSchema,
    canSign: z.boolean(),
    signedAt: timestampSchema.nullable(),
    reason: z
      .enum([
        'available',
        'anonymous',
        'already-signed',
        'author',
        'ineligible',
        'not-collecting',
        'deadline-passed',
      ])
      .nullable(),
  })
  .strict()

export const petitionSignInputSchema = z
  .object({
    petitionId: identifierSchema,
    consentVersion: z.string().trim().min(1).max(100),
  })
  .strict()

export const petitionSignResultSchema = z
  .object({
    petitionId: identifierSchema,
    signedAt: timestampSchema,
    signatureCount: z.number().int().positive(),
    state: petitionSignatureStateSchema,
  })
  .strict()

const profileRequirementsShape = {
  addressMode: petitionAddressModeSchema,
  requireBirthDate: z.boolean(),
  requirePhone: z.boolean(),
  requireEmail: z.boolean(),
  prohibitAuthorSignature: z.boolean(),
} as const

const consentWriteShape = {
  content: tiptapDocumentSchema,
  version: z.string().trim().min(1).max(100),
  effectiveAt: timestampSchema,
} as const

const settingsWriteShape = {
  requiredSignatureCount: z.number().int().positive().max(10_000_000),
  signatureDurationDays: z.number().int().positive().max(3_650),
  profileRequirements: z.object(profileRequirementsShape).strict(),
  consent: z.object(consentWriteShape).strict(),
  relatedNewsIds: z.array(identifierSchema).max(100),
  relatedDocumentIds: z.array(identifierSchema).max(100),
  moderationReminderHours: z
    .number()
    .int()
    .positive()
    .max(24 * 365)
    .nullable(),
  responseReminderHours: z
    .number()
    .int()
    .positive()
    .max(24 * 365)
    .nullable(),
} as const

export const petitionSettingsWriteSchema = z
  .object(settingsWriteShape)
  .strict()
  .superRefine((value, context) => {
    addDuplicateIssue(
      value.relatedNewsIds,
      ['relatedNewsIds'],
      'Related News IDs must be unique.',
      context,
    )
    addDuplicateIssue(
      value.relatedDocumentIds,
      ['relatedDocumentIds'],
      'Related Document IDs must be unique.',
      context,
    )
  })

export const petitionSettingsSchema = z
  .object({
    requiredSignatureCount: z.number().int().positive().max(10_000_000),
    signatureDurationDays: z.number().int().positive().max(3_650),
    profileRequirements: z.object(profileRequirementsShape).strict(),
    consent: z
      .object({
        ...consentWriteShape,
        contentHtml: z.string().max(1_000_000),
      })
      .strict(),
    relatedNews: z.array(newsArticleCardSchema).max(100),
    relatedDocuments: z.array(documentReferenceSchema).max(100),
    moderationReminderHours: z
      .number()
      .int()
      .positive()
      .max(24 * 365)
      .nullable(),
    responseReminderHours: z
      .number()
      .int()
      .positive()
      .max(24 * 365)
      .nullable(),
    revision: revisionSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const petitionHelpWriteSchema = z
  .object({
    content: tiptapDocumentSchema,
    version: z.string().trim().min(1).max(100),
    effectiveAt: timestampSchema,
  })
  .strict()

export const petitionHelpSchema = petitionHelpWriteSchema
  .extend({
    contentHtml: z.string().max(1_000_000),
    revision: revisionSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const petitionOverviewSchema = z
  .object({
    help: petitionHelpSchema.nullable(),
    consent: z
      .object({
        contentHtml: z.string().max(1_000_000),
        version: z.string().trim().min(1).max(100),
        effectiveAt: timestampSchema,
      })
      .strict(),
    receptionPoints: z.array(petitionReceptionPointSchema).max(100),
    recent: z.array(petitionSummarySchema).max(12),
    relatedNews: z.array(newsArticleCardSchema).max(24),
    relatedDocuments: z.array(documentReferenceSchema).max(24),
    statistics: z
      .object({
        publicPetitions: z.number().int().min(0),
        supportedPetitions: z.number().int().min(0),
        answeredPetitions: z.number().int().min(0),
        signatures: z.number().int().min(0),
      })
      .strict(),
  })
  .strict()

export const petitionRejectInputSchema = petitionStateInputSchema
  .extend({
    reason: z.string().trim().min(1).max(1_000),
  })
  .strict()

export const petitionAnswerInputSchema = z
  .object({
    id: identifierSchema,
    expectedRevision: revisionSchema,
    response: tiptapDocumentSchema,
    responsible: petitionResponsibleWriteSchema,
    responseAttachments: z.array(petitionFileWriteSchema).max(5),
  })
  .strict()
  .superRefine((value, context) => {
    addDuplicateIssue(
      value.responseAttachments.map(({ objectId }) => objectId),
      ['responseAttachments'],
      'Response object IDs must be unique.',
      context,
    )
    addDuplicateIssue(
      value.responseAttachments.map(({ position }) => String(position)),
      ['responseAttachments'],
      'Response attachment positions must be unique.',
      context,
    )
  })

export const petitionAdminReferencesSchema = z
  .object({
    categories: z.array(petitionCategorySchema),
    communityStructureUnits: z.array(communityStructureUnitReferenceSchema),
    enterprises: z.array(enterpriseReferenceSchema),
    news: z.array(newsArticleCardSchema),
    documents: z.array(documentReferenceSchema),
  })
  .strict()

export const petitionSignerSchema = z
  .object({
    actor: petitionActorSnapshotSchema,
    signedAt: timestampSchema,
    consentVersion: nullableText(100),
    imported: z.boolean(),
  })
  .strict()

export const petitionSignerListInputSchema = z
  .object({
    petitionId: identifierSchema,
    query: z.string().trim().max(200).default(''),
    page: pageSchema.default(1),
    pageSize: adminPageSizeSchema.default(50),
  })
  .strict()

export const petitionSignerListSchema = z
  .object({
    items: z.array(petitionSignerSchema),
    page: pageSchema,
    pageSize: adminPageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

const countByLabelSchema = z
  .object({
    key: z.string().trim().min(1).max(500),
    label: z.string().trim().min(1).max(500),
    count: z.number().int().min(0),
  })
  .strict()

export const petitionAdminStatisticsSchema = z
  .object({
    petitions: z.number().int().min(0),
    uniqueAuthors: z.number().int().min(0),
    signatures: z.number().int().min(0),
    uniqueSigners: z.number().int().min(0),
    byCategory: z.array(countByLabelSchema),
    byLifecycle: z.array(countByLabelSchema),
    byResponsible: z.array(countByLabelSchema),
  })
  .strict()

export const petitionDownloadInputSchema = z
  .object({ relationId: identifierSchema })
  .strict()

export const petitionDownloadSchema = z
  .object({
    url: z.string().url(),
    filename: z.string().trim().min(1).max(1_024),
    mediaType: z.string().trim().min(1).max(255),
    expiresAt: timestampSchema,
  })
  .strict()

export const petitionExportSchema = z
  .object({
    download: petitionDownloadSchema,
    rowCount: z.number().int().min(0),
  })
  .strict()

export const petitionNotificationDeliverySchema = z
  .object({
    id: identifierSchema,
    petitionId: identifierSchema,
    templateKey: z.string().trim().min(1).max(200),
    state: petitionNotificationStateSchema,
    attemptCount: z.number().int().min(0).max(1_000),
    nextAttemptAt: timestampSchema.nullable(),
    deliveredAt: timestampSchema.nullable(),
    lastErrorCode: nullableText(200),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const petitionNotificationListInputSchema = z
  .object({
    petitionId: identifierSchema.nullable().default(null),
    states: z.array(petitionNotificationStateSchema).max(4).default([]),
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

export const petitionNotificationListSchema = z
  .object({
    items: z.array(petitionNotificationDeliverySchema),
    page: pageSchema,
    pageSize: adminPageSizeSchema,
    total: z.number().int().min(0),
  })
  .strict()

export type PetitionLifecycle = z.infer<typeof petitionLifecycleSchema>
export type PetitionPublicLifecycle = z.infer<
  typeof petitionPublicLifecycleSchema
>
export type PetitionSource = z.infer<typeof petitionSourceSchema>
export type PetitionCategory = z.infer<typeof petitionCategorySchema>
export type PetitionActiveCategory = z.infer<
  typeof petitionActiveCategorySchema
>
export type PetitionAddress = z.infer<typeof petitionAddressSchema>
export type PetitionResponsibleWrite = z.infer<
  typeof petitionResponsibleWriteSchema
>
export type PetitionResponsible = z.infer<typeof petitionResponsibleSchema>
export type PetitionReceptionPoint = z.infer<
  typeof petitionReceptionPointSchema
>
export type PetitionReceptionPointWrite = z.infer<
  typeof petitionReceptionPointWriteSchema
>
export type PetitionCreateMine = z.infer<typeof petitionCreateMineSchema>
export type PetitionCreateForMember = z.infer<
  typeof petitionCreateForMemberSchema
>
export type PetitionUpdateContent = z.infer<typeof petitionUpdateContentSchema>
export type PetitionSummary = z.infer<typeof petitionSummarySchema>
export type PetitionMineSummary = z.infer<typeof petitionMineSummarySchema>
export type PetitionPublicDetail = z.infer<typeof petitionPublicDetailSchema>
export type PetitionMineDetail = z.infer<typeof petitionMineDetailSchema>
export type PetitionAdminDetail = z.infer<typeof petitionAdminDetailSchema>
export type PetitionSettings = z.infer<typeof petitionSettingsSchema>
export type PetitionSettingsWrite = z.infer<typeof petitionSettingsWriteSchema>
export type PetitionWriteDocument = TiptapDocument

export { emptyTiptapDocument as emptyPetitionDocument }

const emptyInputSchema = z.object({}).strict()
const identifierInputSchema = z.object({ id: identifierSchema }).strict()

const publicReadErrors = {
  NOT_FOUND: {
    message: 'Petitions is disabled or the public Petition was not found.',
  },
} as const

const memberReadErrors = {
  ...publicReadErrors,
  UNAUTHORIZED: { message: 'Municipality membership is required.' },
  FORBIDDEN: { message: 'The Petition does not belong to this member.' },
} as const

const memberWriteErrors = {
  ...memberReadErrors,
  CONFLICT: {
    message:
      'The profile, category, file, consent, lifecycle, deadline, or signature conflicts.',
  },
} as const

const adminReadErrors = {
  FEATURE_DISABLED: {
    message: 'Petitions is disabled for this municipality.',
  },
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Petitions permission is required.' },
} as const

const writeErrors = {
  ...adminReadErrors,
  NOT_FOUND: { message: 'The record or reference was not found.' },
  CONFLICT: {
    message:
      'The revision, lifecycle, deadline, relation, number, file, or dictionary conflicts.',
  },
} as const

export const petitionsContract = {
  public: {
    activeCategories: oc
      .errors(publicReadErrors)
      .input(emptyInputSchema)
      .output(petitionActiveCategoryListSchema),
    overview: oc
      .errors(publicReadErrors)
      .input(emptyInputSchema)
      .output(petitionOverviewSchema),
    list: oc
      .errors(publicReadErrors)
      .input(petitionPublicListInputSchema)
      .output(petitionSummaryListSchema),
    get: oc
      .errors(publicReadErrors)
      .input(identifierInputSchema)
      .output(petitionPublicDetailSchema),
    rules: oc
      .errors(publicReadErrors)
      .input(emptyInputSchema)
      .output(petitionHelpSchema.nullable()),
    download: oc
      .errors(publicReadErrors)
      .input(petitionDownloadInputSchema)
      .output(petitionDownloadSchema),
  },
  member: {
    listMine: oc
      .errors(memberReadErrors)
      .input(petitionMemberListInputSchema)
      .output(petitionMineSummaryListSchema),
    listSigned: oc
      .errors(memberReadErrors)
      .input(petitionMemberListInputSchema)
      .output(petitionSummaryListSchema),
    getMine: oc
      .errors(memberReadErrors)
      .input(identifierInputSchema)
      .output(petitionMineDetailSchema),
    createMine: oc
      .errors(memberWriteErrors)
      .input(petitionCreateMineSchema)
      .output(petitionMineDetailSchema),
    signatureState: oc
      .errors(memberReadErrors)
      .input(z.object({ petitionId: identifierSchema }).strict())
      .output(petitionSignatureStateSchema),
    sign: oc
      .errors(memberWriteErrors)
      .input(petitionSignInputSchema)
      .output(petitionSignResultSchema),
    downloadMine: oc
      .errors(memberReadErrors)
      .input(petitionDownloadInputSchema)
      .output(petitionDownloadSchema),
  },
  admin: {
    references: oc
      .errors(adminReadErrors)
      .input(emptyInputSchema)
      .output(petitionAdminReferencesSchema),
    list: oc
      .errors(adminReadErrors)
      .input(petitionAdminListInputSchema)
      .output(petitionAdminListSchema),
    get: oc
      .errors(writeErrors)
      .input(identifierInputSchema)
      .output(petitionAdminDetailSchema),
    createForMember: oc
      .errors(writeErrors)
      .input(petitionCreateForMemberSchema)
      .output(petitionAdminDetailSchema),
    updateContent: oc
      .errors(writeErrors)
      .input(petitionUpdateContentSchema)
      .output(petitionAdminDetailSchema),
    publish: oc
      .errors(writeErrors)
      .input(petitionStateInputSchema)
      .output(petitionAdminDetailSchema),
    reject: oc
      .errors(writeErrors)
      .input(petitionRejectInputSchema)
      .output(petitionAdminDetailSchema),
    completeCollection: oc
      .errors(writeErrors)
      .input(petitionStateInputSchema)
      .output(petitionAdminDetailSchema),
    answer: oc
      .errors(writeErrors)
      .input(petitionAnswerInputSchema)
      .output(petitionAdminDetailSchema),
    download: oc
      .errors(writeErrors)
      .input(petitionDownloadInputSchema)
      .output(petitionDownloadSchema),
    categories: {
      list: oc
        .errors(adminReadErrors)
        .input(
          z.object({ includeInactive: z.boolean().default(true) }).strict(),
        )
        .output(z.array(petitionCategorySchema)),
      create: oc
        .errors(writeErrors)
        .input(petitionCategoryWriteSchema)
        .output(petitionCategorySchema),
      update: oc
        .errors(writeErrors)
        .input(petitionCategoryUpdateSchema)
        .output(petitionCategorySchema),
      deactivate: oc
        .errors(writeErrors)
        .input(petitionStateInputSchema)
        .output(petitionCategorySchema),
      reactivate: oc
        .errors(writeErrors)
        .input(petitionStateInputSchema)
        .output(petitionCategorySchema),
    },
    receptionPoints: {
      list: oc
        .errors(adminReadErrors)
        .input(
          z.object({ includeInactive: z.boolean().default(true) }).strict(),
        )
        .output(z.array(petitionReceptionPointSchema)),
      create: oc
        .errors(writeErrors)
        .input(petitionReceptionPointWriteSchema)
        .output(petitionReceptionPointSchema),
      update: oc
        .errors(writeErrors)
        .input(petitionReceptionPointUpdateSchema)
        .output(petitionReceptionPointSchema),
      deactivate: oc
        .errors(writeErrors)
        .input(petitionStateInputSchema)
        .output(petitionReceptionPointSchema),
      reactivate: oc
        .errors(writeErrors)
        .input(petitionStateInputSchema)
        .output(petitionReceptionPointSchema),
    },
    settings: {
      get: oc
        .errors(adminReadErrors)
        .input(emptyInputSchema)
        .output(petitionSettingsSchema),
      update: oc
        .errors(writeErrors)
        .input(
          z
            .object({
              expectedRevision: revisionSchema,
              data: petitionSettingsWriteSchema,
            })
            .strict(),
        )
        .output(petitionSettingsSchema),
    },
    help: {
      get: oc
        .errors(adminReadErrors)
        .input(emptyInputSchema)
        .output(petitionHelpSchema),
      update: oc
        .errors(writeErrors)
        .input(
          z
            .object({
              expectedRevision: revisionSchema,
              data: petitionHelpWriteSchema,
            })
            .strict(),
        )
        .output(petitionHelpSchema),
    },
    signers: {
      list: oc
        .errors(adminReadErrors)
        .input(petitionSignerListInputSchema)
        .output(petitionSignerListSchema),
      export: oc
        .errors(writeErrors)
        .input(
          z
            .object({
              petitionId: identifierSchema,
              format: z.enum(['csv', 'xlsx']),
            })
            .strict(),
        )
        .output(petitionExportSchema),
    },
    statistics: oc
      .errors(adminReadErrors)
      .input(petitionAdminListInputSchema)
      .output(petitionAdminStatisticsSchema),
    notifications: {
      list: oc
        .errors(adminReadErrors)
        .input(petitionNotificationListInputSchema)
        .output(petitionNotificationListSchema),
      retry: oc
        .errors(writeErrors)
        .input(z.object({ deliveryId: identifierSchema }).strict())
        .output(petitionNotificationDeliverySchema),
    },
  },
}

export type PetitionsContractClient = ContractRouterClient<
  typeof petitionsContract
>
