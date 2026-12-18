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

/**
 * Money crosses the API as a decimal string. The legacy Float fields could not
 * preserve procurement amounts exactly and JavaScript numbers are not a safe
 * persistence format for financial data.
 */
export const prozorroDecimalSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/u, 'Expected a non-negative decimal.')

export const prozorroTenderStatusGroupSchema = z.enum([
  'active',
  'completed',
  'unsuccessful',
  'cancelled',
  'other',
])

export const prozorroTenderOwnerKindSchema = z.enum([
  'community-structure',
  'enterprise',
])

export const prozorroTenderOwnerSchema = z
  .object({
    kind: prozorroTenderOwnerKindSchema,
    id: identifierSchema,
    edrpou: z.string().trim().min(1).max(32),
    title: z.string().trim().min(1).max(500),
    publicPath: z
      .string()
      .trim()
      .regex(/^\/(?!\/)/u, 'Expected an absolute path on this host.')
      .max(2_048)
      .nullable(),
  })
  .strict()

export const prozorroMoneySchema = z
  .object({
    amount: prozorroDecimalSchema,
    currency: z.string().trim().min(1).max(16),
    valueAddedTaxIncluded: z.boolean().nullable(),
  })
  .strict()

export const prozorroPeriodSchema = z
  .object({
    startAt: nullableTimestampSchema,
    endAt: nullableTimestampSchema,
  })
  .strict()

const publicTenderShape = {
  id: identifierSchema,
  sourceId: z.string().trim().min(1).max(200),
  tenderId: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(4_000),
  description: z.string().max(100_000).nullable(),
  procuringEntityEdrpou: z.string().trim().min(1).max(32),
  owners: z.array(prozorroTenderOwnerSchema).max(100),
  status: z.string().trim().min(1).max(200),
  statusGroup: prozorroTenderStatusGroupSchema,
  procurementMethod: z.string().trim().min(1).max(200),
  procurementMethodType: z.string().trim().min(1).max(200),
  numberOfBids: z.number().int().min(0).nullable(),
  publishedAt: nullableTimestampSchema,
  sourceModifiedAt: timestampSchema,
  enquiryPeriod: prozorroPeriodSchema,
  tenderPeriod: prozorroPeriodSchema,
  value: prozorroMoneySchema.nullable(),
  externalUrl: httpsUrlSchema,
} as const

export const prozorroTenderPublicSchema = z.object(publicTenderShape).strict()

export const prozorroTenderAdminSchema = z
  .object({
    ...publicTenderShape,
    sourcePayloadSha256: z.string().regex(/^[a-f0-9]{64}$/u),
    lastSeenImportRunId: identifierSchema,
    lastSeenAt: timestampSchema,
    isCurrent: z.boolean(),
  })
  .strict()

const compareDecimalStrings = (left: string, right: string): number => {
  const [leftInteger = '', leftFraction = ''] = left.split('.')
  const [rightInteger = '', rightFraction = ''] = right.split('.')
  if (leftInteger.length !== rightInteger.length) {
    return leftInteger.length - rightInteger.length
  }
  const integerComparison = leftInteger.localeCompare(rightInteger)
  if (integerComparison !== 0) {
    return integerComparison
  }
  const fractionLength = Math.max(leftFraction.length, rightFraction.length)
  return leftFraction
    .padEnd(fractionLength, '0')
    .localeCompare(rightFraction.padEnd(fractionLength, '0'))
}

const listFilterShape = {
  search: z.string().trim().min(1).max(200).optional(),
  ownerIds: z.array(identifierSchema).max(100).default([]),
  edrpous: z.array(z.string().trim().min(1).max(32)).max(100).default([]),
  statuses: z.array(z.string().trim().min(1).max(200)).max(100).default([]),
  statusGroups: z.array(prozorroTenderStatusGroupSchema).max(5).default([]),
  procurementMethodTypes: z
    .array(z.string().trim().min(1).max(200))
    .max(100)
    .default([]),
  valueFrom: prozorroDecimalSchema.optional(),
  valueTo: prozorroDecimalSchema.optional(),
  publishedFrom: timestampSchema.optional(),
  publishedTo: timestampSchema.optional(),
  tenderStartsFrom: timestampSchema.optional(),
  tenderStartsTo: timestampSchema.optional(),
  tenderEndsFrom: timestampSchema.optional(),
  tenderEndsTo: timestampSchema.optional(),
} as const

const validateRange = (
  input: {
    readonly valueFrom?: string | undefined
    readonly valueTo?: string | undefined
    readonly publishedFrom?: string | undefined
    readonly publishedTo?: string | undefined
    readonly tenderStartsFrom?: string | undefined
    readonly tenderStartsTo?: string | undefined
    readonly tenderEndsFrom?: string | undefined
    readonly tenderEndsTo?: string | undefined
  },
  context: z.RefinementCtx,
): void => {
  if (
    input.valueFrom !== undefined &&
    input.valueTo !== undefined &&
    compareDecimalStrings(input.valueFrom, input.valueTo) > 0
  ) {
    context.addIssue({
      code: 'custom',
      path: ['valueTo'],
      message: 'Maximum value must not be lower than minimum value.',
    })
  }
  for (const [fromKey, toKey] of [
    ['publishedFrom', 'publishedTo'],
    ['tenderStartsFrom', 'tenderStartsTo'],
    ['tenderEndsFrom', 'tenderEndsTo'],
  ] as const) {
    const from = input[fromKey]
    const to = input[toKey]
    if (
      from !== undefined &&
      to !== undefined &&
      Date.parse(from) > Date.parse(to)
    ) {
      context.addIssue({
        code: 'custom',
        path: [toKey],
        message: 'Range end must not be earlier than range start.',
      })
    }
  }
}

export const prozorroTenderListInputSchema = z
  .object({
    ...listFilterShape,
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(50),
    sort: z
      .enum([
        'source-modified-desc',
        'published-desc',
        'tender-start-asc',
        'value-asc',
        'value-desc',
      ])
      .default('source-modified-desc'),
  })
  .strict()
  .superRefine(validateRange)

export const prozorroTenderStatisticsInputSchema = z
  .object({
    publishedFrom: timestampSchema.optional(),
    publishedTo: timestampSchema.optional(),
    tenderStartsFrom: timestampSchema.optional(),
    tenderStartsTo: timestampSchema.optional(),
    tenderEndsFrom: timestampSchema.optional(),
    tenderEndsTo: timestampSchema.optional(),
  })
  .strict()
  .superRefine(validateRange)

export const prozorroTenderListSchema = z
  .object({
    items: z.array(prozorroTenderPublicSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
    lastSuccessfulImportAt: nullableTimestampSchema,
    relatedDocumentsTagId: identifierSchema.nullable(),
  })
  .strict()

export const prozorroTenderFacetItemSchema = z
  .object({
    value: z.string(),
    label: z.string(),
    count: z.number().int().min(0),
  })
  .strict()

export const prozorroTenderFacetsSchema = z
  .object({
    owners: z.array(
      z
        .object({
          owner: prozorroTenderOwnerSchema,
          count: z.number().int().min(0),
        })
        .strict(),
    ),
    statuses: z.array(prozorroTenderFacetItemSchema),
    procurementMethodTypes: z.array(prozorroTenderFacetItemSchema),
    valueMinimum: prozorroDecimalSchema.nullable(),
    valueMaximum: prozorroDecimalSchema.nullable(),
  })
  .strict()

export const prozorroTenderAmountByCurrencySchema = z
  .object({
    currency: z.string().trim().min(1).max(16),
    amount: prozorroDecimalSchema,
  })
  .strict()

export const prozorroTenderStatisticsSchema = z
  .object({
    groups: z.array(
      z
        .object({
          group: prozorroTenderStatusGroupSchema,
          count: z.number().int().min(0),
          valueByCurrency: z.array(prozorroTenderAmountByCurrencySchema),
        })
        .strict(),
    ),
    byStatus: z.array(
      z
        .object({
          status: z.string().trim().min(1).max(200),
          count: z.number().int().min(0),
        })
        .strict(),
    ),
    byEdrpou: z.array(
      z
        .object({
          edrpou: z.string().trim().min(1).max(32),
          active: z.number().int().min(0),
          completed: z.number().int().min(0),
        })
        .strict(),
    ),
    total: z.number().int().min(0),
    lastSuccessfulImportAt: nullableTimestampSchema,
  })
  .strict()

export const prozorroTenderSettingsSchema = z
  .object({
    relatedDocumentsTagId: identifierSchema.nullable(),
    revision: revisionSchema,
  })
  .strict()

export const prozorroTenderSettingsUpdateSchema = z
  .object({
    expectedRevision: revisionSchema,
    relatedDocumentsTagId: identifierSchema.nullable(),
  })
  .strict()

export const prozorroImportRunStateSchema = z.enum([
  'running',
  'succeeded',
  'failed',
])

export const prozorroImportRunSchema = z
  .object({
    id: identifierSchema,
    idempotencyKey: z.string().trim().min(1).max(300),
    state: prozorroImportRunStateSchema,
    startedAt: timestampSchema,
    finishedAt: nullableTimestampSchema,
    discovered: z.number().int().min(0),
    fetched: z.number().int().min(0),
    created: z.number().int().min(0),
    updated: z.number().int().min(0),
    unchanged: z.number().int().min(0),
    rejected: z.number().int().min(0),
    retired: z.number().int().min(0),
    failureCode: z.string().trim().min(1).max(100).nullable(),
  })
  .strict()

export const prozorroAdminOverviewSchema = z
  .object({
    settings: prozorroTenderSettingsSchema,
    currentTenderCount: z.number().int().min(0),
    retainedTenderCount: z.number().int().min(0),
    lastImport: prozorroImportRunSchema.nullable(),
  })
  .strict()

export type ProzorroDecimal = z.infer<typeof prozorroDecimalSchema>
export type ProzorroTenderStatusGroup = z.infer<
  typeof prozorroTenderStatusGroupSchema
>
export type ProzorroTenderOwner = z.infer<typeof prozorroTenderOwnerSchema>
export type ProzorroMoney = z.infer<typeof prozorroMoneySchema>
export type ProzorroTenderPublic = z.infer<typeof prozorroTenderPublicSchema>
export type ProzorroTenderAdmin = z.infer<typeof prozorroTenderAdminSchema>
export type ProzorroTenderListInput = z.infer<
  typeof prozorroTenderListInputSchema
>
export type ProzorroTenderStatisticsInput = z.infer<
  typeof prozorroTenderStatisticsInputSchema
>
export type ProzorroTenderList = z.infer<typeof prozorroTenderListSchema>
export type ProzorroTenderFacets = z.infer<typeof prozorroTenderFacetsSchema>
export type ProzorroTenderStatistics = z.infer<
  typeof prozorroTenderStatisticsSchema
>
export type ProzorroTenderSettings = z.infer<
  typeof prozorroTenderSettingsSchema
>
export type ProzorroImportRun = z.infer<typeof prozorroImportRunSchema>
export type ProzorroAdminOverview = z.infer<typeof prozorroAdminOverviewSchema>

const publicErrors = {
  NOT_FOUND: { message: 'Prozorro Tenders is disabled or unavailable.' },
} as const
const adminErrors = {
  ...publicErrors,
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Prozorro Tenders permission is required.' },
} as const
const settingsErrors = {
  ...adminErrors,
  CONFLICT: { message: 'Prozorro Tenders settings changed concurrently.' },
} as const

export const prozorroTendersContract = {
  public: {
    list: oc
      .errors(publicErrors)
      .input(prozorroTenderListInputSchema)
      .output(prozorroTenderListSchema),
    facets: oc
      .errors(publicErrors)
      .input(emptyInputSchema)
      .output(prozorroTenderFacetsSchema),
    statistics: oc
      .errors(publicErrors)
      .input(prozorroTenderStatisticsInputSchema)
      .output(prozorroTenderStatisticsSchema),
  },
  admin: {
    overview: oc
      .errors(adminErrors)
      .input(emptyInputSchema)
      .output(prozorroAdminOverviewSchema),
    updateSettings: oc
      .errors(settingsErrors)
      .input(prozorroTenderSettingsUpdateSchema)
      .output(prozorroTenderSettingsSchema),
  },
}

export type ProzorroTendersContractClient = ContractRouterClient<
  typeof prozorroTendersContract
>
