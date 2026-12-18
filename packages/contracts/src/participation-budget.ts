import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

const emptyInputSchema = z.object({}).strict()
const revisionSchema = z.number().int().min(1).max(2_147_483_647)
const timestampSchema = z.string().datetime({ offset: true })

const isSafeProviderBaseUrl = (value: string): boolean => {
  try {
    const url = new URL(value)
    return (
      url.protocol === 'https:' &&
      url.username === '' &&
      url.password === '' &&
      url.search === '' &&
      url.hash === '' &&
      url.pathname === '/' &&
      value === `${url.origin}/` &&
      url.hostname.includes('.') &&
      url.hostname !== 'localhost' &&
      !/^\d{1,3}(?:\.\d{1,3}){3}$/u.test(url.hostname)
    )
  } catch {
    return false
  }
}

/**
 * The provider controls a dedicated HTTPS origin per municipality. DOSVIT only
 * accepts an origin root and never accepts credentials, query strings, or IPs.
 */
export const participationBudgetProviderBaseUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2_048)
  .url()
  .refine(isSafeProviderBaseUrl, 'Expected a public HTTPS origin root.')

/** Financial values cross JavaScript boundaries as exact decimal strings. */
export const participationBudgetDecimalSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/u, 'Expected a non-negative decimal.')

export const participationBudgetStageKeySchema = z.enum([
  'submission',
  'review',
  'voting',
  'decision',
  'implementation',
])

export const participationBudgetProjectStatusSchema = z.enum([
  'participant',
  'deleted',
  'rejected',
  'implementation',
  'unknown',
])

export const participationBudgetSettingsSchema = z
  .object({
    providerBaseUrl: participationBudgetProviderBaseUrlSchema.nullable(),
    revision: revisionSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const participationBudgetStageSchema = z
  .object({
    key: participationBudgetStageKeySchema,
    endsAt: timestampSchema,
  })
  .strict()

export const participationBudgetProjectSchema = z
  .object({
    id: z.string().uuid(),
    code: z.string().trim().min(1).max(100),
    name: z.string().trim().min(1).max(500),
    createdAt: timestampSchema,
    category: z
      .object({
        name: z.string().trim().min(1).max(200),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/u),
      })
      .strict()
      .nullable(),
    status: participationBudgetProjectStatusSchema,
    authorDisplayName: z.string().trim().min(1).max(300).nullable(),
    budget: participationBudgetDecimalSchema,
    externalUrl: z
      .string()
      .url()
      .max(2_048)
      .refine(isSafeProviderBaseUrlOrPage),
  })
  .strict()

function isSafeProviderBaseUrlOrPage(value: string): boolean {
  try {
    const url = new URL(value)
    return (
      url.protocol === 'https:' &&
      url.username === '' &&
      url.password === '' &&
      url.hostname.includes('.') &&
      url.hostname !== 'localhost' &&
      !/^\d{1,3}(?:\.\d{1,3}){3}$/u.test(url.hostname)
    )
  } catch {
    return false
  }
}

export const participationBudgetSnapshotSchema = z
  .object({
    providerBaseUrl: participationBudgetProviderBaseUrlSchema,
    sessionStartsAt: timestampSchema.nullable(),
    projectsCount: z.number().int().min(0).max(2_147_483_647),
    budget: participationBudgetDecimalSchema,
    capturedAt: timestampSchema,
    stages: z.array(participationBudgetStageSchema).max(10),
    projects: z.array(participationBudgetProjectSchema).max(4),
  })
  .strict()

const providerLinksSchema = z
  .object({
    home: z.string().url(),
    projects: z.string().url(),
    submitProject: z.string().url(),
  })
  .strict()

export const participationBudgetPresentationSchema = z.discriminatedUnion(
  'status',
  [
    z
      .object({
        status: z.literal('unconfigured'),
        links: z.null(),
        snapshot: z.null(),
      })
      .strict(),
    z
      .object({
        status: z.literal('external-link-only'),
        links: providerLinksSchema,
        snapshot: z.null(),
        reason: z.enum(['no-snapshot', 'provider-changed']),
      })
      .strict(),
    z
      .object({
        status: z.literal('cached-summary'),
        links: providerLinksSchema,
        snapshot: participationBudgetSnapshotSchema,
      })
      .strict(),
  ],
)

export const participationBudgetPageSchema = z
  .object({
    settings: participationBudgetSettingsSchema,
    presentation: participationBudgetPresentationSchema,
  })
  .strict()

export const participationBudgetSettingsUpdateSchema = z
  .object({
    expectedRevision: revisionSchema,
    providerBaseUrl: participationBudgetProviderBaseUrlSchema.nullable(),
  })
  .strict()

export type ParticipationBudgetSettings = z.infer<
  typeof participationBudgetSettingsSchema
>
export type ParticipationBudgetStageKey = z.infer<
  typeof participationBudgetStageKeySchema
>
export type ParticipationBudgetProjectStatus = z.infer<
  typeof participationBudgetProjectStatusSchema
>
export type ParticipationBudgetSnapshot = z.infer<
  typeof participationBudgetSnapshotSchema
>
export type ParticipationBudgetPresentation = z.infer<
  typeof participationBudgetPresentationSchema
>
export type ParticipationBudgetPage = z.infer<
  typeof participationBudgetPageSchema
>
export type ParticipationBudgetSettingsUpdate = z.infer<
  typeof participationBudgetSettingsUpdateSchema
>

const publicErrors = {
  NOT_FOUND: { message: 'Participation Budget is disabled or unavailable.' },
} as const
const adminErrors = {
  ...publicErrors,
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Participation Budget permission is required.' },
} as const

export const participationBudgetContract = {
  public: {
    page: oc
      .errors(publicErrors)
      .input(emptyInputSchema)
      .output(participationBudgetPageSchema),
  },
  admin: {
    overview: oc
      .errors(adminErrors)
      .input(emptyInputSchema)
      .output(participationBudgetPageSchema),
    updateSettings: oc
      .errors({
        ...adminErrors,
        CONFLICT: {
          message: 'Participation Budget settings changed concurrently.',
        },
      })
      .input(participationBudgetSettingsUpdateSchema)
      .output(participationBudgetSettingsSchema),
  },
}

export type ParticipationBudgetContractClient = ContractRouterClient<
  typeof participationBudgetContract
>
