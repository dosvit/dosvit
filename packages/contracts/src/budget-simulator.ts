import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

const emptyInputSchema = z.object({}).strict()
const revisionSchema = z.number().int().min(1).max(2_147_483_647)
const timestampSchema = z.string().datetime({ offset: true })

/** One provider-owned path segment; callers can never supply an origin. */
export const budgetSimulatorProviderPathSchema = z
  .string()
  .trim()
  .min(1)
  .max(50)
  .regex(
    /^[a-z0-9](?:[a-z0-9_-]{0,48}[a-z0-9])?$/u,
    'Expected one lowercase provider path segment.',
  )

export const budgetSimulatorSettingsSchema = z
  .object({
    providerPath: budgetSimulatorProviderPathSchema.nullable(),
    revision: revisionSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const budgetSimulatorPresentationSchema = z.discriminatedUnion(
  'status',
  [
    z
      .object({
        status: z.literal('unconfigured'),
        providerHost: z.literal('simulator.cost.ua'),
        externalUrl: z.null(),
        embedUrl: z.null(),
        embedAllowed: z.literal(false),
      })
      .strict(),
    z
      .object({
        status: z.literal('external-link-only'),
        providerHost: z.literal('simulator.cost.ua'),
        externalUrl: z
          .string()
          .url()
          .refine(
            (value) => new URL(value).origin === 'https://simulator.cost.ua',
            'Expected the approved Budget Simulator provider origin.',
          ),
        embedUrl: z.null(),
        embedAllowed: z.literal(false),
        reason: z.literal('provider-unverified'),
      })
      .strict(),
  ],
)

export const budgetSimulatorPageSchema = z
  .object({
    settings: budgetSimulatorSettingsSchema,
    presentation: budgetSimulatorPresentationSchema,
  })
  .strict()

export const budgetSimulatorSettingsUpdateSchema = z
  .object({
    expectedRevision: revisionSchema,
    providerPath: budgetSimulatorProviderPathSchema.nullable(),
  })
  .strict()

export type BudgetSimulatorSettings = z.infer<
  typeof budgetSimulatorSettingsSchema
>
export type BudgetSimulatorPresentation = z.infer<
  typeof budgetSimulatorPresentationSchema
>
export type BudgetSimulatorPage = z.infer<typeof budgetSimulatorPageSchema>
export type BudgetSimulatorSettingsUpdate = z.infer<
  typeof budgetSimulatorSettingsUpdateSchema
>

const publicErrors = {
  NOT_FOUND: { message: 'Budget Simulator is disabled or unavailable.' },
} as const
const adminErrors = {
  ...publicErrors,
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Budget Simulator permission is required.' },
} as const

export const budgetSimulatorContract = {
  public: {
    page: oc
      .errors(publicErrors)
      .input(emptyInputSchema)
      .output(budgetSimulatorPageSchema),
  },
  admin: {
    overview: oc
      .errors(adminErrors)
      .input(emptyInputSchema)
      .output(budgetSimulatorPageSchema),
    updateSettings: oc
      .errors({
        ...adminErrors,
        CONFLICT: {
          message: 'Budget Simulator settings changed concurrently.',
        },
      })
      .input(budgetSimulatorSettingsUpdateSchema)
      .output(budgetSimulatorSettingsSchema),
  },
}

export type BudgetSimulatorContractClient = ContractRouterClient<
  typeof budgetSimulatorContract
>
