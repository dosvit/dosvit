import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

import { documentConvocationSchema, documentSessionSchema } from './documents'
import { emptyTiptapDocument, tiptapDocumentSchema } from './rich-text'

export { emptyTiptapDocument as emptyBroadcastAboutDocument }

export const broadcastIdentifierSchema = z.string().uuid()
const identifierSchema = broadcastIdentifierSchema
const timestampSchema = z.string().datetime({ offset: true })
const filterIdentifiersSchema = z.array(identifierSchema).max(100)
const nullableText = (maximum: number) =>
  z.string().trim().min(1).max(maximum).nullable()

export const broadcastVideoKindSchema = z.enum([
  'board_meeting',
  'surveillance',
])

export const broadcastVideoStateSchema = z.enum([
  'draft',
  'published',
  'archived',
])

export const broadcastYoutubeVideoIdSchema = z
  .string()
  .regex(
    /^[A-Za-z0-9_-]{11}$/,
    'YouTube video ID must contain exactly 11 URL-safe characters.',
  )

const youtubeHosts = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
])

/**
 * Accepts the provider ID or a small, explicit set of HTTPS YouTube URL
 * shapes. It never treats an arbitrary URL or hostname suffix as YouTube.
 */
export const normalizeBroadcastYoutubeSource = (
  rawSource: string,
): string | null => {
  const source = rawSource.trim()
  if (broadcastYoutubeVideoIdSchema.safeParse(source).success) {
    return source
  }

  let url: URL
  try {
    url = new URL(source)
  } catch {
    return null
  }
  if (
    url.protocol !== 'https:' ||
    url.username !== '' ||
    url.password !== '' ||
    (url.port !== '' && url.port !== '443')
  ) {
    return null
  }

  let candidate: string | null = null
  if (url.hostname === 'youtu.be') {
    const match = url.pathname.match(/^\/([^/?#]+)\/?$/u)
    candidate = match?.[1] ?? null
  } else if (youtubeHosts.has(url.hostname)) {
    if (url.pathname === '/watch') {
      candidate = url.searchParams.get('v')
    } else {
      const match = url.pathname.match(
        /^\/(?:embed|shorts|live)\/([^/?#]+)\/?$/u,
      )
      candidate = match?.[1] ?? null
    }
  } else if (
    ['youtube-nocookie.com', 'www.youtube-nocookie.com'].includes(url.hostname)
  ) {
    const match = url.pathname.match(/^\/embed\/([^/?#]+)\/?$/u)
    candidate = match?.[1] ?? null
  }

  return candidate && broadcastYoutubeVideoIdSchema.safeParse(candidate).success
    ? candidate
    : null
}

export const broadcastYoutubeSourceSchema = z
  .string()
  .trim()
  .min(1)
  .max(2_048)
  .transform((source, context) => {
    const videoId = normalizeBroadcastYoutubeSource(source)
    if (!videoId) {
      context.addIssue({
        code: 'custom',
        message: 'Enter a valid YouTube video ID or approved YouTube URL.',
      })
      return z.NEVER
    }
    return videoId
  })

export const broadcastCoverMediaTypeSchema = z.enum([
  'image/avif',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp',
])

export const broadcastCoverSchema = z
  .object({
    id: identifierSchema,
    originalName: z.string().trim().min(1).max(1_024),
    mediaType: broadcastCoverMediaTypeSchema,
    sizeBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    imageUrl: z.string().url().max(4_096).nullable(),
  })
  .strict()

const broadcastVideoWriteShape = {
  title: z.string().trim().min(1).max(100),
  description: nullableText(300),
  durationLabel: nullableText(50),
  youtubeSource: broadcastYoutubeSourceSchema,
  eventAt: timestampSchema,
  sessionId: identifierSchema.nullable(),
  convocationId: identifierSchema.nullable(),
  coverObjectId: identifierSchema.nullable().default(null),
} as const

const validateKindReferences = (
  video: {
    readonly kind: BroadcastVideoKind
    readonly sessionId: string | null
    readonly convocationId: string | null
  },
  context: z.RefinementCtx,
): void => {
  if (
    video.kind === 'surveillance' &&
    (video.sessionId !== null || video.convocationId !== null)
  ) {
    context.addIssue({
      code: 'custom',
      path: ['sessionId'],
      message: 'Surveillance broadcasts cannot reference council governance.',
    })
  }
}

export const broadcastVideoCreateSchema = z
  .object({
    kind: broadcastVideoKindSchema,
    ...broadcastVideoWriteShape,
  })
  .strict()
  .superRefine(validateKindReferences)

export const broadcastVideoUpdateSchema = z
  .object({
    id: identifierSchema,
    expectedUpdatedAt: timestampSchema,
    kind: broadcastVideoKindSchema,
    ...broadcastVideoWriteShape,
  })
  .strict()
  .superRefine(validateKindReferences)

const broadcastVideoOutputShape = {
  id: identifierSchema,
  kind: broadcastVideoKindSchema,
  title: z.string().trim().min(1).max(100),
  description: nullableText(300),
  durationLabel: nullableText(50),
  youtubeVideoId: broadcastYoutubeVideoIdSchema,
  youtubeWatchUrl: z
    .string()
    .url()
    .startsWith('https://www.youtube.com/watch?'),
  youtubeEmbedUrl: z
    .string()
    .url()
    .startsWith('https://www.youtube-nocookie.com/embed/'),
  eventAt: timestampSchema,
  session: documentSessionSchema.nullable(),
  convocation: documentConvocationSchema.nullable(),
  cover: broadcastCoverSchema.nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
} as const

export const broadcastPublicVideoSchema = z
  .object(broadcastVideoOutputShape)
  .strict()

export const broadcastAdminVideoSchema = z
  .object({
    ...broadcastVideoOutputShape,
    state: broadcastVideoStateSchema,
    archivedAt: timestampSchema.nullable(),
  })
  .strict()

export const broadcastPublicListInputSchema = z
  .object({
    kind: broadcastVideoKindSchema,
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(10),
    search: z.string().trim().min(1).max(200).optional(),
    sessionIds: filterIdentifiersSchema.default([]),
    convocationIds: filterIdentifiersSchema.default([]),
  })
  .strict()

export const broadcastAdminListInputSchema = z
  .object({
    kind: broadcastVideoKindSchema.optional(),
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(20),
    search: z.string().trim().min(1).max(200).optional(),
    state: broadcastVideoStateSchema.optional(),
    sessionId: identifierSchema.optional(),
    convocationId: identifierSchema.optional(),
  })
  .strict()

export const broadcastPublicListSchema = z
  .object({
    items: z.array(broadcastPublicVideoSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
  })
  .strict()

export const broadcastAdminListSchema = z
  .object({
    items: z.array(broadcastAdminVideoSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
  })
  .strict()

export const broadcastReferencesSchema = z
  .object({
    convocations: z.array(documentConvocationSchema),
    sessions: z.array(documentSessionSchema),
  })
  .strict()

export const broadcastAboutPublicSchema = z
  .object({
    kind: broadcastVideoKindSchema,
    body: tiptapDocumentSchema,
    bodyHtml: z.string().max(1_000_000),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const broadcastAboutAdminSchema = broadcastAboutPublicSchema

export const broadcastAboutWriteSchema = z
  .object({
    kind: broadcastVideoKindSchema,
    body: tiptapDocumentSchema,
  })
  .strict()

export const broadcastAboutUpdateSchema = z
  .object({
    sections: z.array(broadcastAboutWriteSchema).length(2),
  })
  .strict()
  .superRefine((input, context) => {
    const kinds = new Set(input.sections.map((section) => section.kind))
    if (
      !kinds.has('board_meeting') ||
      !kinds.has('surveillance') ||
      kinds.size !== 2
    ) {
      context.addIssue({
        code: 'custom',
        path: ['sections'],
        message:
          'About updates must contain each Broadcasts kind exactly once.',
      })
    }
  })

export type BroadcastVideoKind = z.infer<typeof broadcastVideoKindSchema>
export type BroadcastVideoState = z.infer<typeof broadcastVideoStateSchema>
export type BroadcastCover = z.infer<typeof broadcastCoverSchema>
export type BroadcastVideoCreateInput = z.input<
  typeof broadcastVideoCreateSchema
>
export type BroadcastVideoCreate = z.output<typeof broadcastVideoCreateSchema>
export type BroadcastVideoUpdateInput = z.input<
  typeof broadcastVideoUpdateSchema
>
export type BroadcastVideoUpdate = z.output<typeof broadcastVideoUpdateSchema>
export type BroadcastPublicVideo = z.infer<typeof broadcastPublicVideoSchema>
export type BroadcastAdminVideo = z.infer<typeof broadcastAdminVideoSchema>
export type BroadcastPublicListInput = z.infer<
  typeof broadcastPublicListInputSchema
>
export type BroadcastAdminListInput = z.infer<
  typeof broadcastAdminListInputSchema
>
export type BroadcastPublicList = z.infer<typeof broadcastPublicListSchema>
export type BroadcastAdminList = z.infer<typeof broadcastAdminListSchema>
export type BroadcastReferences = z.infer<typeof broadcastReferencesSchema>
export type BroadcastAboutPublic = z.infer<typeof broadcastAboutPublicSchema>
export type BroadcastAboutAdmin = z.infer<typeof broadcastAboutAdminSchema>
export type BroadcastAboutWrite = z.infer<typeof broadcastAboutWriteSchema>

const emptyInputSchema = z.object({}).strict()
const identifierInputSchema = z.object({ id: identifierSchema }).strict()
const kindInputSchema = z.object({ kind: broadcastVideoKindSchema }).strict()
const publicReadErrors = {
  NOT_FOUND: { message: 'Broadcasts is disabled or unavailable.' },
} as const
const publicItemErrors = {
  ...publicReadErrors,
  NOT_FOUND: { message: 'Broadcast was not found.' },
} as const
const adminReadErrors = {
  ...publicReadErrors,
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Broadcasts permission is required.' },
} as const
const writeErrors = {
  ...adminReadErrors,
  NOT_FOUND: { message: 'Broadcast or governance reference was not found.' },
  CONFLICT: { message: 'Broadcast data conflicts with current state.' },
} as const

export const broadcastsContract = {
  list: oc
    .errors(publicReadErrors)
    .input(broadcastPublicListInputSchema)
    .output(broadcastPublicListSchema),
  get: oc
    .errors(publicItemErrors)
    .input(identifierInputSchema)
    .output(broadcastPublicVideoSchema),
  facets: oc
    .errors(publicReadErrors)
    .input(kindInputSchema)
    .output(broadcastReferencesSchema),
  about: oc
    .errors(publicReadErrors)
    .input(kindInputSchema)
    .output(broadcastAboutPublicSchema),
  admin: {
    list: oc
      .errors(adminReadErrors)
      .input(broadcastAdminListInputSchema)
      .output(broadcastAdminListSchema),
    get: oc
      .errors({
        ...adminReadErrors,
        NOT_FOUND: { message: 'Broadcast was not found.' },
      })
      .input(identifierInputSchema)
      .output(broadcastAdminVideoSchema),
    references: oc
      .errors(adminReadErrors)
      .input(emptyInputSchema)
      .output(broadcastReferencesSchema),
    create: oc
      .errors(writeErrors)
      .input(broadcastVideoCreateSchema)
      .output(broadcastAdminVideoSchema),
    update: oc
      .errors(writeErrors)
      .input(broadcastVideoUpdateSchema)
      .output(broadcastAdminVideoSchema),
    publish: oc
      .errors(writeErrors)
      .input(identifierInputSchema)
      .output(broadcastAdminVideoSchema),
    unpublish: oc
      .errors(writeErrors)
      .input(identifierInputSchema)
      .output(broadcastAdminVideoSchema),
    archive: oc
      .errors(writeErrors)
      .input(identifierInputSchema)
      .output(broadcastAdminVideoSchema),
    restore: oc
      .errors(writeErrors)
      .input(identifierInputSchema)
      .output(broadcastAdminVideoSchema),
    remove: oc
      .errors(writeErrors)
      .input(identifierInputSchema)
      .output(identifierInputSchema),
    updateAbout: oc
      .errors(writeErrors)
      .input(broadcastAboutUpdateSchema)
      .output(z.array(broadcastAboutAdminSchema).length(2)),
  },
}

export type BroadcastsContractClient = ContractRouterClient<
  typeof broadcastsContract
>
