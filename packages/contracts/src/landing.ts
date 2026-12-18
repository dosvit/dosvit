import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

const identifierSchema = z.string().uuid()
const timestampSchema = z.string().datetime({ offset: true })
const emptyInputSchema = z.object({}).strict()
const identifierInputSchema = z.object({ id: identifierSchema }).strict()

const nullableTrimmedText = (maximum: number) =>
  z.string().trim().min(1).max(maximum).nullable()

const orderedIdListSchema = z
  .array(identifierSchema)
  .max(1_000)
  .refine((values) => new Set(values).size === values.length, {
    message: 'Ordered IDs must be unique.',
  })

const isSafeExternalUrl = (value: string): boolean => {
  if (!/^https?:\/\/[^/\\]/iu.test(value)) {
    return false
  }

  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    return false
  }

  return (
    (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
    parsed.hostname.length > 0 &&
    parsed.username.length === 0 &&
    parsed.password.length === 0
  )
}

export const landingExternalUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2_048)
  .refine(isSafeExternalUrl, {
    message:
      'URL must be an absolute HTTP(S) address without embedded credentials.',
  })

export const landingFeatureKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(63)
  .regex(/^[a-z][a-z0-9-]{0,62}$/u, 'Feature key is not canonical.')

export const landingContributionKeys = [
  'documents.latest-documents',
  'news.latest-news',
  'services.latest-services',
  'calendar.latest-events',
  'links.external-links',
  'survey.latest-surveys',
  'participation-budget.participation-budget',
] as const

export const landingContributionKeySchema = z.enum(landingContributionKeys)

export const landingEmblemSizeSchema = z.enum([
  'hidden',
  'small',
  'medium',
  'large',
])
export const landingTitleSizeSchema = z.enum(['small', 'medium', 'large'])
export const landingEmblemAlignmentSchema = z.enum(['left', 'center'])
export const landingContentSurfaceSchema = z.enum(['cover', 'separate'])
export const landingCoverModeSchema = z.enum(['single', 'slider', 'video'])
export const landingInformerSizeSchema = z.enum(['small', 'medium', 'large'])
export const landingShortcutCornerSchema = z.enum([
  'sharp',
  'medium',
  'rounded',
])
export const landingShortcutShapeSchema = z.enum(['square', 'rectangular'])
export const landingShortcutSizeSchema = z.enum(['small', 'large'])
export const landingYoutubeVideoIdSchema = z
  .string()
  .regex(
    /^[A-Za-z0-9_-]{11}$/u,
    'YouTube video ID must contain exactly 11 URL-safe characters.',
  )

const appearanceShape = {
  emblemSize: landingEmblemSizeSchema,
  titleSize: landingTitleSizeSchema,
  emblemAlignment: landingEmblemAlignmentSchema,
  identitySurface: landingContentSurfaceSchema,
  informersSurface: landingContentSurfaceSchema,
  coverMode: landingCoverModeSchema,
  showCommunityHead: z.boolean(),
  informerSize: landingInformerSizeSchema,
  informerCardsHaveBackground: z.boolean(),
  welcomeEnabled: z.boolean(),
  welcomeText: nullableTrimmedText(300),
  shortcutCorner: landingShortcutCornerSchema,
  shortcutShape: landingShortcutShapeSchema,
  shortcutSize: landingShortcutSizeSchema,
  youtubeVideoId: landingYoutubeVideoIdSchema.nullable(),
} as const

type AppearanceInvariantInput = {
  readonly emblemAlignment: z.infer<typeof landingEmblemAlignmentSchema>
  readonly identitySurface: z.infer<typeof landingContentSurfaceSchema>
  readonly informersSurface: z.infer<typeof landingContentSurfaceSchema>
  readonly coverMode: z.infer<typeof landingCoverModeSchema>
  readonly showCommunityHead: boolean
  readonly welcomeEnabled: boolean
  readonly welcomeText: string | null
  readonly shortcutShape: z.infer<typeof landingShortcutShapeSchema>
  readonly shortcutSize: z.infer<typeof landingShortcutSizeSchema>
  readonly youtubeVideoId: string | null
}

const validateAppearance = (
  appearance: AppearanceInvariantInput,
  context: z.RefinementCtx,
): void => {
  if (appearance.emblemAlignment === 'center' && appearance.showCommunityHead) {
    context.addIssue({
      code: 'custom',
      path: ['showCommunityHead'],
      message: 'The community head requires left-aligned identity.',
    })
  }

  if (
    appearance.identitySurface === 'separate' &&
    appearance.informersSurface === 'separate'
  ) {
    context.addIssue({
      code: 'custom',
      path: ['informersSurface'],
      message: 'Identity and informers cannot both be outside the cover.',
    })
  }

  if (
    appearance.shortcutShape === 'rectangular' &&
    appearance.shortcutSize !== 'large'
  ) {
    context.addIssue({
      code: 'custom',
      path: ['shortcutSize'],
      message: 'Rectangular shortcuts must use the large size.',
    })
  }

  if (
    appearance.shortcutSize === 'small' &&
    appearance.shortcutShape !== 'square'
  ) {
    context.addIssue({
      code: 'custom',
      path: ['shortcutShape'],
      message: 'Small shortcuts must be square.',
    })
  }

  if (appearance.welcomeEnabled && appearance.welcomeText === null) {
    context.addIssue({
      code: 'custom',
      path: ['welcomeText'],
      message: 'Enabled welcome text cannot be empty.',
    })
  }

  if (appearance.coverMode === 'video' && appearance.youtubeVideoId === null) {
    context.addIssue({
      code: 'custom',
      path: ['youtubeVideoId'],
      message: 'Video cover mode requires a YouTube video ID.',
    })
  }
}

export const landingImageSchema = z
  .object({
    id: identifierSchema,
    originalName: z.string().trim().min(1).max(1_024),
    mediaType: z.string().trim().min(3).max(255),
    sizeBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    imageUrl: z.string().url().max(4_096),
  })
  .strict()

export const landingAppearanceWriteSchema = z
  .object({
    ...appearanceShape,
    coverObjectId: identifierSchema.nullable(),
  })
  .strict()
  .superRefine(validateAppearance)

export const landingPublicAppearanceSchema = z
  .object({
    ...appearanceShape,
    cover: landingImageSchema.nullable(),
  })
  .strict()
  .superRefine(validateAppearance)

export const landingAdminAppearanceSchema = landingPublicAppearanceSchema
  .extend({
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const landingGalleryItemSchema = z
  .object({
    id: identifierSchema,
    object: landingImageSchema,
    altText: nullableTrimmedText(300),
    sortOrder: z.number().int().min(0).max(3),
  })
  .strict()
export const landingAdminGalleryItemSchema = landingGalleryItemSchema
  .extend({
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const landingGalleryItemWriteSchema = z
  .object({
    id: identifierSchema,
    objectId: identifierSchema,
    altText: nullableTrimmedText(300),
  })
  .strict()

export const landingGalleryReplaceSchema = z
  .object({
    items: z.array(landingGalleryItemWriteSchema).max(4),
  })
  .strict()
  .superRefine((input, context) => {
    const ids = input.items.map((item) => item.id)
    const objectIds = input.items.map((item) => item.objectId)
    if (new Set(ids).size !== ids.length) {
      context.addIssue({
        code: 'custom',
        path: ['items'],
        message: 'Gallery item IDs must be unique.',
      })
    }
    if (new Set(objectIds).size !== objectIds.length) {
      context.addIssue({
        code: 'custom',
        path: ['items'],
        message: 'Gallery object IDs must be unique.',
      })
    }
  })

const informerContentShape = {
  value: z.string().trim().min(1).max(6),
  title: z.string().trim().min(1).max(70),
  description: nullableTrimmedText(90),
} as const

export const landingInformerCreateSchema = z
  .object(informerContentShape)
  .strict()
export const landingInformerUpdateSchema = z
  .object({ id: identifierSchema, ...informerContentShape })
  .strict()
export const landingInformerSchema = z
  .object({
    id: identifierSchema,
    ...informerContentShape,
    sortOrder: z.number().int().min(0).max(5),
  })
  .strict()
export const landingAdminInformerSchema = landingInformerSchema
  .extend({
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const landingShortcutSchema = z
  .object({
    id: identifierSchema,
    featureKey: landingFeatureKeySchema,
    sortOrder: z.number().int().min(0).max(11),
  })
  .strict()
export const landingAdminShortcutSchema = landingShortcutSchema
  .extend({
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()
export const landingShortcutsReplaceSchema = z
  .object({
    featureKeys: z.array(landingFeatureKeySchema).max(12),
  })
  .strict()
  .refine(
    (input) => new Set(input.featureKeys).size === input.featureKeys.length,
    {
      message: 'Shortcut feature keys must be unique.',
      path: ['featureKeys'],
    },
  )

export const landingSectionSchema = z
  .object({
    id: identifierSchema,
    contributionKey: landingContributionKeySchema,
    sortOrder: z.number().int().min(0).max(6),
  })
  .strict()
export const landingAdminSectionSchema = landingSectionSchema
  .extend({
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()
export const landingSectionsReplaceSchema = z
  .object({
    contributionKeys: z.array(landingContributionKeySchema).max(7),
  })
  .strict()
  .refine(
    (input) =>
      new Set(input.contributionKeys).size === input.contributionKeys.length,
    {
      message: 'Contribution keys must be unique.',
      path: ['contributionKeys'],
    },
  )

const partnerContentShape = {
  logoObjectId: identifierSchema,
  label: z.string().trim().min(1).max(200),
  url: landingExternalUrlSchema,
} as const

export const landingPartnerCreateSchema = z
  .object({ ...partnerContentShape, isActive: z.boolean() })
  .strict()
export const landingPartnerUpdateSchema = z
  .object({ id: identifierSchema, ...partnerContentShape })
  .strict()
export const landingPartnerSchema = z
  .object({
    id: identifierSchema,
    logo: landingImageSchema,
    label: z.string().trim().min(1).max(200),
    url: landingExternalUrlSchema,
    sortOrder: z.number().int().min(0).max(999),
  })
  .strict()
export const landingAdminPartnerSchema = landingPartnerSchema
  .extend({
    isActive: z.boolean(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

const usefulLinkContentShape = {
  title: z.string().trim().min(1).max(100),
  url: landingExternalUrlSchema,
} as const

export const landingUsefulLinkCreateSchema = z
  .object({ ...usefulLinkContentShape, isActive: z.boolean() })
  .strict()
export const landingUsefulLinkUpdateSchema = z
  .object({ id: identifierSchema, ...usefulLinkContentShape })
  .strict()
export const landingUsefulLinkSchema = z
  .object({
    id: identifierSchema,
    ...usefulLinkContentShape,
    sortOrder: z.number().int().min(0).max(999),
  })
  .strict()
export const landingAdminUsefulLinkSchema = landingUsefulLinkSchema
  .extend({
    isActive: z.boolean(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const landingSetActiveSchema = z
  .object({
    id: identifierSchema,
    isActive: z.boolean(),
  })
  .strict()
export const landingReorderSchema = z
  .object({ orderedIds: orderedIdListSchema })
  .strict()

export const landingCommunityHeadSchema = z
  .object({
    id: identifierSchema,
    name: z.string().trim().min(1).max(300),
    position: z.string().trim().min(1).max(200),
    profilePath: z.string().startsWith('/').max(512),
    photoUrl: z.string().url().max(4_096).nullable(),
  })
  .strict()

export const landingPageSchema = z
  .object({
    appearance: landingPublicAppearanceSchema,
    gallery: z.array(landingGalleryItemSchema).max(4),
    informers: z.array(landingInformerSchema).max(6),
    shortcuts: z.array(landingShortcutSchema).max(12),
    sections: z.array(landingSectionSchema).max(7),
    partners: z.array(landingPartnerSchema).max(1_000),
    usefulLinks: z.array(landingUsefulLinkSchema).max(1_000),
    communityHead: landingCommunityHeadSchema.nullable(),
  })
  .strict()

export const landingEditorSchema = z
  .object({
    appearance: landingAdminAppearanceSchema,
    gallery: z.array(landingAdminGalleryItemSchema).max(4),
    informers: z.array(landingAdminInformerSchema).max(6),
    shortcuts: z.array(landingAdminShortcutSchema).max(12),
    sections: z.array(landingAdminSectionSchema).max(7),
    partners: z.array(landingAdminPartnerSchema).max(1_000),
    usefulLinks: z.array(landingAdminUsefulLinkSchema).max(1_000),
  })
  .strict()

export type LandingContributionKey = z.infer<
  typeof landingContributionKeySchema
>
export type LandingAppearanceWrite = z.infer<
  typeof landingAppearanceWriteSchema
>
export type LandingPublicAppearance = z.infer<
  typeof landingPublicAppearanceSchema
>
export type LandingAdminAppearance = z.infer<
  typeof landingAdminAppearanceSchema
>
export type LandingImage = z.infer<typeof landingImageSchema>
export type LandingGalleryItem = z.infer<typeof landingGalleryItemSchema>
export type LandingAdminGalleryItem = z.infer<
  typeof landingAdminGalleryItemSchema
>
export type LandingGalleryItemWrite = z.infer<
  typeof landingGalleryItemWriteSchema
>
export type LandingInformerCreate = z.infer<typeof landingInformerCreateSchema>
export type LandingInformerUpdate = z.infer<typeof landingInformerUpdateSchema>
export type LandingInformer = z.infer<typeof landingInformerSchema>
export type LandingAdminInformer = z.infer<typeof landingAdminInformerSchema>
export type LandingShortcut = z.infer<typeof landingShortcutSchema>
export type LandingAdminShortcut = z.infer<typeof landingAdminShortcutSchema>
export type LandingSection = z.infer<typeof landingSectionSchema>
export type LandingAdminSection = z.infer<typeof landingAdminSectionSchema>
export type LandingPartnerCreate = z.infer<typeof landingPartnerCreateSchema>
export type LandingPartnerUpdate = z.infer<typeof landingPartnerUpdateSchema>
export type LandingPartner = z.infer<typeof landingPartnerSchema>
export type LandingAdminPartner = z.infer<typeof landingAdminPartnerSchema>
export type LandingUsefulLinkCreate = z.infer<
  typeof landingUsefulLinkCreateSchema
>
export type LandingUsefulLinkUpdate = z.infer<
  typeof landingUsefulLinkUpdateSchema
>
export type LandingUsefulLink = z.infer<typeof landingUsefulLinkSchema>
export type LandingAdminUsefulLink = z.infer<
  typeof landingAdminUsefulLinkSchema
>
export type LandingCommunityHead = z.infer<typeof landingCommunityHeadSchema>
export type LandingPage = z.infer<typeof landingPageSchema>
export type LandingEditor = z.infer<typeof landingEditorSchema>

const featureNotFoundErrors = {
  NOT_FOUND: { message: 'Landing is disabled or unavailable.' },
} as const

const commonAdminErrors = {
  ...featureNotFoundErrors,
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Landing permission is required.' },
} as const

const writeErrors = {
  ...commonAdminErrors,
  NOT_FOUND: { message: 'Landing row or object was not found.' },
  CONFLICT: { message: 'Landing write conflicts with current data.' },
} as const

const removeOutputSchema = identifierInputSchema

export const landingContract = {
  page: oc
    .errors(featureNotFoundErrors)
    .input(emptyInputSchema)
    .output(landingPageSchema),
  admin: {
    getEditor: oc
      .errors(commonAdminErrors)
      .input(emptyInputSchema)
      .output(landingEditorSchema),
    updateAppearance: oc
      .errors(writeErrors)
      .input(landingAppearanceWriteSchema)
      .output(landingAdminAppearanceSchema),
    gallery: {
      replace: oc
        .errors(writeErrors)
        .input(landingGalleryReplaceSchema)
        .output(z.array(landingAdminGalleryItemSchema).max(4)),
    },
    informers: {
      create: oc
        .errors(writeErrors)
        .input(landingInformerCreateSchema)
        .output(landingAdminInformerSchema),
      update: oc
        .errors(writeErrors)
        .input(landingInformerUpdateSchema)
        .output(landingAdminInformerSchema),
      remove: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(removeOutputSchema),
      reorder: oc
        .errors(writeErrors)
        .input(landingReorderSchema)
        .output(z.array(landingAdminInformerSchema).max(6)),
    },
    shortcuts: {
      replace: oc
        .errors(writeErrors)
        .input(landingShortcutsReplaceSchema)
        .output(z.array(landingAdminShortcutSchema).max(12)),
    },
    sections: {
      replace: oc
        .errors(writeErrors)
        .input(landingSectionsReplaceSchema)
        .output(z.array(landingAdminSectionSchema).max(7)),
    },
    partners: {
      create: oc
        .errors(writeErrors)
        .input(landingPartnerCreateSchema)
        .output(landingAdminPartnerSchema),
      update: oc
        .errors(writeErrors)
        .input(landingPartnerUpdateSchema)
        .output(landingAdminPartnerSchema),
      setActive: oc
        .errors(writeErrors)
        .input(landingSetActiveSchema)
        .output(landingAdminPartnerSchema),
      remove: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(removeOutputSchema),
      reorder: oc
        .errors(writeErrors)
        .input(landingReorderSchema)
        .output(z.array(landingAdminPartnerSchema).max(1_000)),
    },
    usefulLinks: {
      create: oc
        .errors(writeErrors)
        .input(landingUsefulLinkCreateSchema)
        .output(landingAdminUsefulLinkSchema),
      update: oc
        .errors(writeErrors)
        .input(landingUsefulLinkUpdateSchema)
        .output(landingAdminUsefulLinkSchema),
      setActive: oc
        .errors(writeErrors)
        .input(landingSetActiveSchema)
        .output(landingAdminUsefulLinkSchema),
      remove: oc
        .errors(writeErrors)
        .input(identifierInputSchema)
        .output(removeOutputSchema),
      reorder: oc
        .errors(writeErrors)
        .input(landingReorderSchema)
        .output(z.array(landingAdminUsefulLinkSchema).max(1_000)),
    },
  },
}

export type LandingContractClient = ContractRouterClient<typeof landingContract>
