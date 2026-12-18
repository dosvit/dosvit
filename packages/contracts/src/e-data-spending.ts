import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

import { tiptapDocumentSchema } from './rich-text'

const identifierSchema = z.string().uuid()
const timestampSchema = z.iso.datetime({ offset: true })
const dateSchema = z.iso.date()
const revisionSchema = z.number().int().min(0).max(2_147_483_647)
const emptyInputSchema = z.object({}).strict()

const httpsUrlSchema = z
  .string()
  .url()
  .max(4_096)
  .refine((value) => {
    const url = new URL(value)
    return (
      url.protocol === 'https:' && url.username === '' && url.password === ''
    )
  }, 'Expected an HTTPS URL without embedded credentials.')

/** Money never crosses the E-data contract as a JavaScript number. */
export const eDataSpendingDecimalSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/u, 'Expected a non-negative decimal.')

export const eDataSpendingSourceKindSchema = z.enum(['transaction', 'contract'])

export const eDataSpendingOwnerKindSchema = z.enum([
  'community-structure',
  'enterprise',
])

export const eDataSpendingOwnerSchema = z
  .object({
    kind: eDataSpendingOwnerKindSchema,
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

export const eDataSpendingMoneySchema = z
  .object({
    amount: eDataSpendingDecimalSchema,
    currency: z.string().trim().min(1).max(16),
  })
  .strict()

export const eDataSpendingFreshnessStateSchema = z.enum([
  'never-imported',
  'fresh',
  'stale',
  'failed',
])

export const eDataSpendingFreshnessSchema = z
  .object({
    state: eDataSpendingFreshnessStateSchema,
    lastSuccessfulImportAt: timestampSchema.nullable(),
    lastAttemptAt: timestampSchema.nullable(),
  })
  .strict()

export const eDataSpendingTransactionSchema = z
  .object({
    id: identifierSchema,
    documentNumber: z.string().trim().min(1).max(500).nullable(),
    documentDate: dateSchema.nullable(),
    transactionDate: timestampSchema,
    paymentType: z.string().trim().min(1).max(200).nullable(),
    sourceName: z.string().trim().min(1).max(500).nullable(),
    amount: eDataSpendingMoneySchema,
    payer: z
      .object({
        edrpou: z.string().trim().min(1).max(32),
        name: z.string().trim().min(1).max(1_000),
      })
      .strict(),
    recipient: z
      .object({
        edrpou: z.string().trim().min(1).max(32),
        name: z.string().trim().min(1).max(1_000),
      })
      .strict(),
    paymentDetails: z.string().trim().min(1).max(20_000),
    additionalDetails: z.string().trim().min(1).max(20_000).nullable(),
    owners: z.array(eDataSpendingOwnerSchema).min(1).max(100),
    externalUrl: httpsUrlSchema.nullable(),
  })
  .strict()

export const eDataSpendingContractorSchema = z
  .object({
    displayName: z.string().trim().min(1).max(1_000),
    publishedIdentifier: z.string().trim().min(1).max(200).nullable(),
    sourceType: z.string().trim().min(1).max(100),
  })
  .strict()

export const eDataSpendingContractRecordSchema = z
  .object({
    id: identifierSchema,
    disposerEdrpou: z.string().trim().min(1).max(32),
    documentNumber: z.string().trim().min(1).max(500),
    documentDate: dateSchema.nullable(),
    signedDate: dateSchema.nullable(),
    subject: z.string().trim().min(1).max(20_000),
    reason: z.string().trim().min(1).max(20_000).nullable(),
    amount: eDataSpendingMoneySchema,
    contractors: z.array(eDataSpendingContractorSchema).max(200),
    owners: z.array(eDataSpendingOwnerSchema).min(1).max(100),
    externalUrl: httpsUrlSchema.nullable(),
  })
  .strict()

const pageShape = {
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(30),
} as const

const listFilterShape = {
  search: z.string().trim().min(1).max(300).optional(),
  ownerIds: z.array(identifierSchema).max(100).default([]),
  dateFrom: dateSchema.optional(),
  dateTo: dateSchema.optional(),
} as const

const validateDateRange = (
  value: {
    readonly dateFrom?: string | undefined
    readonly dateTo?: string | undefined
  },
  context: z.RefinementCtx,
): void => {
  if (
    value.dateFrom !== undefined &&
    value.dateTo !== undefined &&
    value.dateFrom > value.dateTo
  ) {
    context.addIssue({
      code: 'custom',
      path: ['dateTo'],
      message: 'Range end must not be earlier than range start.',
    })
  }
}

export const eDataSpendingTransactionListInputSchema = z
  .object({
    ...pageShape,
    ...listFilterShape,
    sort: z
      .enum(['transaction-date-desc', 'transaction-date-asc', 'amount-desc'])
      .default('transaction-date-desc'),
  })
  .strict()
  .superRefine(validateDateRange)

export const eDataSpendingContractListInputSchema = z
  .object({
    ...pageShape,
    ...listFilterShape,
    amountFrom: eDataSpendingDecimalSchema.optional(),
    amountTo: eDataSpendingDecimalSchema.optional(),
    currency: z.string().trim().min(1).max(16).optional(),
    sort: z
      .enum([
        'signed-date-desc',
        'signed-date-asc',
        'amount-desc',
        'amount-asc',
      ])
      .default('signed-date-desc'),
  })
  .strict()
  .superRefine((value, context) => {
    validateDateRange(value, context)
    if (
      value.amountFrom !== undefined &&
      value.amountTo !== undefined &&
      compareEDataSpendingDecimals(value.amountFrom, value.amountTo) > 0
    ) {
      context.addIssue({
        code: 'custom',
        path: ['amountTo'],
        message: 'Maximum amount must not be lower than minimum amount.',
      })
    }
  })

export const eDataSpendingTransactionListSchema = z
  .object({
    items: z.array(eDataSpendingTransactionSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
    freshness: eDataSpendingFreshnessSchema,
  })
  .strict()

export const eDataSpendingContractListSchema = z
  .object({
    items: z.array(eDataSpendingContractRecordSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    total: z.number().int().min(0),
    freshness: eDataSpendingFreshnessSchema,
  })
  .strict()

const ownerFacetSchema = z
  .object({
    owner: eDataSpendingOwnerSchema,
    count: z.number().int().min(0),
  })
  .strict()

export const eDataSpendingTransactionFacetsSchema = z
  .object({
    owners: z.array(ownerFacetSchema),
    currencies: z.array(z.string().trim().min(1).max(16)),
    dateMinimum: dateSchema.nullable(),
    dateMaximum: dateSchema.nullable(),
  })
  .strict()

export const eDataSpendingContractFacetsSchema = z
  .object({
    owners: z.array(ownerFacetSchema),
    currencies: z.array(
      z
        .object({
          currency: z.string().trim().min(1).max(16),
          amountMinimum: eDataSpendingDecimalSchema,
          amountMaximum: eDataSpendingDecimalSchema,
        })
        .strict(),
    ),
    dateMinimum: dateSchema.nullable(),
    dateMaximum: dateSchema.nullable(),
  })
  .strict()

export const eDataSpendingAboutSchema = z
  .object({
    document: tiptapDocumentSchema,
    html: z.string().max(1_000_000),
    revision: revisionSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const eDataSpendingAboutUpdateSchema = z
  .object({
    expectedRevision: revisionSchema,
    document: tiptapDocumentSchema,
  })
  .strict()

export const eDataSpendingImportRunStateSchema = z.enum([
  'running',
  'succeeded',
  'failed',
])

export const eDataSpendingImportTriggerSchema = z.enum([
  'fixture',
  'scheduled',
  'manual',
  'migration',
])

export const eDataSpendingImportRunSchema = z
  .object({
    id: identifierSchema,
    sourceKind: eDataSpendingSourceKindSchema,
    trigger: eDataSpendingImportTriggerSchema,
    state: eDataSpendingImportRunStateSchema,
    startedAt: timestampSchema,
    finishedAt: timestampSchema.nullable(),
    fetched: z.number().int().min(0),
    accepted: z.number().int().min(0),
    updated: z.number().int().min(0),
    unchanged: z.number().int().min(0),
    rejected: z.number().int().min(0),
    adapterContractVersion: z.string().trim().min(1).max(100),
    failureCode: z.string().trim().min(1).max(100).nullable(),
  })
  .strict()

export const eDataSpendingCheckpointSchema = z
  .object({
    sourceKind: eDataSpendingSourceKindSchema,
    ownerEdrpou: z.string().trim().min(1).max(32),
    adapterContractVersion: z.string().trim().min(1).max(100),
    scopeFingerprint: z.string().regex(/^[a-f0-9]{64}$/u),
    continuationToken: z.string().max(1_000).nullable(),
    updatedAt: timestampSchema,
  })
  .strict()

export const eDataSpendingAmountByCurrencySchema = z
  .object({
    currency: z.string().trim().min(1).max(16),
    amount: eDataSpendingDecimalSchema,
  })
  .strict()

export const eDataSpendingAdminOverviewSchema = z
  .object({
    current: z
      .object({
        transactions: z.number().int().min(0),
        contracts: z.number().int().min(0),
      })
      .strict(),
    retained: z
      .object({
        transactions: z.number().int().min(0),
        contracts: z.number().int().min(0),
      })
      .strict(),
    transactionAmounts: z.array(eDataSpendingAmountByCurrencySchema),
    contractAmounts: z.array(eDataSpendingAmountByCurrencySchema),
    transactionsByRecipient: z.array(
      z
        .object({
          edrpou: z.string().trim().min(1).max(32),
          name: z.string().trim().min(1).max(1_000),
          count: z.number().int().min(0),
        })
        .strict(),
    ),
    contractsByOwner: z.array(
      z
        .object({
          edrpou: z.string().trim().min(1).max(32),
          title: z.string().trim().min(1).max(500),
          count: z.number().int().min(0),
        })
        .strict(),
    ),
    freshness: z
      .object({
        transaction: eDataSpendingFreshnessSchema,
        contract: eDataSpendingFreshnessSchema,
      })
      .strict(),
    lastRuns: z
      .object({
        transaction: eDataSpendingImportRunSchema.nullable(),
        contract: eDataSpendingImportRunSchema.nullable(),
      })
      .strict(),
    checkpoints: z.array(eDataSpendingCheckpointSchema),
  })
  .strict()

export const eDataSpendingSyncRequestSchema = z
  .object({ sourceKind: eDataSpendingSourceKindSchema })
  .strict()

export const eDataSpendingSyncAcceptedSchema = z
  .object({
    queued: z.literal(true),
    sourceKind: eDataSpendingSourceKindSchema,
  })
  .strict()

export type EDataSpendingDecimal = z.infer<typeof eDataSpendingDecimalSchema>
export type EDataSpendingSourceKind = z.infer<
  typeof eDataSpendingSourceKindSchema
>
export type EDataSpendingOwner = z.infer<typeof eDataSpendingOwnerSchema>
export type EDataSpendingMoney = z.infer<typeof eDataSpendingMoneySchema>
export type EDataSpendingFreshness = z.infer<
  typeof eDataSpendingFreshnessSchema
>
export type EDataSpendingTransaction = z.infer<
  typeof eDataSpendingTransactionSchema
>
export type EDataSpendingContractor = z.infer<
  typeof eDataSpendingContractorSchema
>
export type EDataSpendingContractRecord = z.infer<
  typeof eDataSpendingContractRecordSchema
>
export type EDataSpendingTransactionListInput = z.infer<
  typeof eDataSpendingTransactionListInputSchema
>
export type EDataSpendingContractListInput = z.infer<
  typeof eDataSpendingContractListInputSchema
>
export type EDataSpendingTransactionList = z.infer<
  typeof eDataSpendingTransactionListSchema
>
export type EDataSpendingContractList = z.infer<
  typeof eDataSpendingContractListSchema
>
export type EDataSpendingTransactionFacets = z.infer<
  typeof eDataSpendingTransactionFacetsSchema
>
export type EDataSpendingContractFacets = z.infer<
  typeof eDataSpendingContractFacetsSchema
>
export type EDataSpendingAbout = z.infer<typeof eDataSpendingAboutSchema>
export type EDataSpendingImportRun = z.infer<
  typeof eDataSpendingImportRunSchema
>
export type EDataSpendingCheckpoint = z.infer<
  typeof eDataSpendingCheckpointSchema
>
export type EDataSpendingAdminOverview = z.infer<
  typeof eDataSpendingAdminOverviewSchema
>
export type EDataSpendingSyncRequest = z.infer<
  typeof eDataSpendingSyncRequestSchema
>
export type EDataSpendingSyncAccepted = z.infer<
  typeof eDataSpendingSyncAcceptedSchema
>

const publicErrors = {
  NOT_FOUND: { message: 'E-data Spending is disabled or unavailable.' },
} as const
const adminErrors = {
  ...publicErrors,
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'E-data Spending permission is required.' },
} as const
const synchronizationErrors = {
  ...adminErrors,
  SERVICE_UNAVAILABLE: {
    message: 'E-data Spending synchronization is temporarily unavailable.',
  },
} as const

export const eDataSpendingContract = {
  public: {
    listTransactions: oc
      .errors(publicErrors)
      .input(eDataSpendingTransactionListInputSchema)
      .output(eDataSpendingTransactionListSchema),
    transactionFacets: oc
      .errors(publicErrors)
      .input(emptyInputSchema)
      .output(eDataSpendingTransactionFacetsSchema),
    listContracts: oc
      .errors(publicErrors)
      .input(eDataSpendingContractListInputSchema)
      .output(eDataSpendingContractListSchema),
    contractFacets: oc
      .errors(publicErrors)
      .input(emptyInputSchema)
      .output(eDataSpendingContractFacetsSchema),
    about: oc
      .errors(publicErrors)
      .input(emptyInputSchema)
      .output(eDataSpendingAboutSchema),
  },
  admin: {
    overview: oc
      .errors(adminErrors)
      .input(emptyInputSchema)
      .output(eDataSpendingAdminOverviewSchema),
    getAbout: oc
      .errors(adminErrors)
      .input(emptyInputSchema)
      .output(eDataSpendingAboutSchema),
    updateAbout: oc
      .errors({
        ...adminErrors,
        CONFLICT: { message: 'E-data Spending About changed concurrently.' },
      })
      .input(eDataSpendingAboutUpdateSchema)
      .output(eDataSpendingAboutSchema),
    requestSync: oc
      .errors(synchronizationErrors)
      .input(eDataSpendingSyncRequestSchema)
      .output(eDataSpendingSyncAcceptedSchema),
  },
}

export type EDataSpendingContractClient = ContractRouterClient<
  typeof eDataSpendingContract
>

const splitDecimal = (value: string): readonly [bigint, number] => {
  const [integer = '0', fraction = ''] = value.split('.')
  return [BigInt(`${integer}${fraction}`), fraction.length]
}

/** Contract validation uses the same exact comparison policy as the server. */
export const compareEDataSpendingDecimals = (
  left: string,
  right: string,
): number => {
  const [leftValue, leftScale] = splitDecimal(left)
  const [rightValue, rightScale] = splitDecimal(right)
  const scale = Math.max(leftScale, rightScale)
  const scaledLeft = leftValue * 10n ** BigInt(scale - leftScale)
  const scaledRight = rightValue * 10n ** BigInt(scale - rightScale)
  return scaledLeft < scaledRight ? -1 : scaledLeft > scaledRight ? 1 : 0
}
