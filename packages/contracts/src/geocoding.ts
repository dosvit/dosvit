import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

const nullableText = (maximum: number) =>
  z.string().trim().min(1).max(maximum).nullable()

export const geocodingSuggestionSchema = z
  .object({
    reference: nullableText(500),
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
    locality: nullableText(300),
    street: nullableText(300),
    building: nullableText(80),
    postcode: nullableText(20),
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
  })
  .strict()

export const geocodingManualEntrySchema = z
  .object({
    kind: z.literal('manual-entry'),
    displayLabel: z.string().trim().min(2).max(200).nullable(),
  })
  .strict()

export const geocodingSearchInputSchema = z
  .object({
    query: z.string().trim().min(2).max(200),
    limit: z.number().int().min(1).max(8).default(5),
  })
  .strict()

const geocodingSearchSuccessSchema = z
  .object({
    status: z.literal('ok'),
    query: z.string().trim().min(2).max(200),
    suggestions: z.array(geocodingSuggestionSchema).max(8),
    manualEntry: geocodingManualEntrySchema,
  })
  .strict()

const geocodingSearchUnavailableSchema = z
  .object({
    status: z.literal('unavailable'),
    query: z.string().trim().min(2).max(200),
    manualEntry: geocodingManualEntrySchema,
  })
  .strict()

export const geocodingSearchOutputSchema = z.discriminatedUnion('status', [
  geocodingSearchSuccessSchema,
  geocodingSearchUnavailableSchema,
])

export const geocodingReverseInputSchema = z
  .object({
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
  })
  .strict()

const geocodingReverseSuccessSchema = z
  .object({
    status: z.literal('ok'),
    suggestion: geocodingSuggestionSchema.nullable(),
    manualEntry: geocodingManualEntrySchema,
  })
  .strict()

const geocodingReverseUnavailableSchema = z
  .object({
    status: z.literal('unavailable'),
    manualEntry: geocodingManualEntrySchema,
  })
  .strict()

export const geocodingReverseOutputSchema = z.discriminatedUnion('status', [
  geocodingReverseSuccessSchema,
  geocodingReverseUnavailableSchema,
])

/**
 * The product contract deliberately exposes normalized address data and an
 * opaque reference only. Provider selection, language, country restriction,
 * municipality bias, timeout policy, and throttling remain server concerns.
 */
export const geocodingContract = {
  search: oc
    .input(geocodingSearchInputSchema)
    .output(geocodingSearchOutputSchema),
  reverse: oc
    .input(geocodingReverseInputSchema)
    .output(geocodingReverseOutputSchema),
}

export type GeocodingSuggestion = z.output<typeof geocodingSuggestionSchema>
export type GeocodingSearchInput = z.input<typeof geocodingSearchInputSchema>
export type GeocodingSearchOutput = z.output<typeof geocodingSearchOutputSchema>
export type GeocodingReverseInput = z.input<typeof geocodingReverseInputSchema>
export type GeocodingReverseOutput = z.output<
  typeof geocodingReverseOutputSchema
>
export type GeocodingContractClient = ContractRouterClient<
  typeof geocodingContract
>
