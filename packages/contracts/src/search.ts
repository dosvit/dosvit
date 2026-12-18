import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

const featureKeyPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u

const isSameOriginPath = (value: string): boolean => {
  let decoded: string
  try {
    decoded = decodeURIComponent(value)
  } catch {
    return false
  }

  return (
    value.startsWith('/') &&
    !value.startsWith('//') &&
    !value.includes('?') &&
    !value.includes('#') &&
    !decoded.split('/').includes('..')
  )
}

export const publicSearchInputSchema = z
  .object({
    query: z.string().trim().min(2).max(200),
    page: z.number().int().min(1).max(500).default(1),
    pageSize: z.number().int().min(1).max(20).default(10),
  })
  .strict()

export const publicSearchItemSchema = z
  .object({
    id: z.string().uuid(),
    featureKey: z.string().min(1).max(64).regex(featureKeyPattern),
    title: z.string().trim().min(1).max(300),
    summary: z.string().trim().max(1_000).nullable(),
    path: z.string().min(1).max(2_048).refine(isSameOriginPath, {
      message: 'Search result path must be a safe same-origin path.',
    }),
  })
  .strict()

export const publicSearchSuccessSchema = z
  .object({
    status: z.literal('ok'),
    query: z.string().min(2).max(200),
    items: z.array(publicSearchItemSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(20),
    total: z.number().int().min(0),
  })
  .strict()

export const publicSearchUnavailableSchema = z
  .object({
    status: z.literal('unavailable'),
  })
  .strict()

export const publicSearchOutputSchema = z.discriminatedUnion('status', [
  publicSearchSuccessSchema,
  publicSearchUnavailableSchema,
])

export type PublicSearchInput = z.infer<typeof publicSearchInputSchema>
export type PublicSearchItem = z.infer<typeof publicSearchItemSchema>
export type PublicSearchOutput = z.infer<typeof publicSearchOutputSchema>

export const searchContract = {
  public: oc.input(publicSearchInputSchema).output(publicSearchOutputSchema),
}

export type SearchContractClient = ContractRouterClient<typeof searchContract>
