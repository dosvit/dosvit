import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

const identifierSchema = z.string().uuid()
const timestampSchema = z.string().datetime({ offset: true })
const revisionSchema = z.number().int().min(0).max(2_147_483_647)
const nullableText = (maximum: number) =>
  z.string().trim().min(1).max(maximum).nullable()

const addressFields = {
  displayLabel: z.string().trim().min(1).max(1_000),
  providerPlaceId: nullableText(500),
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

export const memberProfileAddressSchema = z
  .object({
    provider: z.enum(['photon', 'manual', 'legacy-unverified']),
    ...addressFields,
  })
  .strict()
  .refine(hasCoordinatePair, {
    message: 'Latitude and longitude must be supplied together.',
    path: ['longitude'],
  })

export const memberProfileAddressWriteSchema = z
  .object({
    provider: z.enum(['photon', 'manual']),
    ...addressFields,
  })
  .strict()
  .refine(hasCoordinatePair, {
    message: 'Latitude and longitude must be supplied together.',
    path: ['longitude'],
  })

export const memberProfileBirthDateSchema = z.iso
  .date()
  .refine((value) => value >= '1900-01-01', {
    message: 'Birth date must not precede 1900-01-01.',
  })
  .refine((value) => value <= new Date().toISOString().slice(0, 10), {
    message: 'Birth date must not be in the future.',
  })

export const memberProfileSchema = z
  .object({
    id: identifierSchema,
    displayName: z.string().trim().min(1).max(500),
    email: z.string().trim().email().max(254).nullable(),
    phone: nullableText(40),
    birthDate: memberProfileBirthDateSchema.nullable(),
    registrationAddress: memberProfileAddressSchema.nullable(),
    livingAddress: memberProfileAddressSchema.nullable(),
    socialStatus: nullableText(300),
    preferentialCategory: nullableText(300),
    revision: revisionSchema,
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const memberProfileUpdateSchema = z
  .object({
    expectedRevision: revisionSchema,
    birthDate: memberProfileBirthDateSchema.nullable(),
    registrationAddress: memberProfileAddressWriteSchema.nullable(),
    livingAddress: memberProfileAddressWriteSchema.nullable(),
    socialStatus: nullableText(300),
    preferentialCategory: nullableText(300),
  })
  .strict()

export const memberProfileMissingFieldSchema = z.enum([
  'display-name',
  'email',
  'phone',
  'birth-date',
  'registration-address',
  'living-address',
  'social-status',
  'preferential-category',
])

export const memberPickerItemSchema = z
  .object({
    memberProfileId: identifierSchema,
    displayName: z.string().trim().min(1).max(500),
    email: z.string().trim().email().max(254).nullable(),
    phone: nullableText(40),
    missingFields: z.array(memberProfileMissingFieldSchema).max(8),
    updatedAt: timestampSchema,
  })
  .strict()

export const memberPickerSearchSchema = z
  .object({
    query: z.string().trim().max(200).default(''),
    page: z.number().int().min(1).max(100_000).default(1),
    pageSize: z.number().int().min(1).max(50).default(20),
  })
  .strict()

export const memberPickerResultSchema = z
  .object({
    items: z.array(memberPickerItemSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(50),
    total: z.number().int().min(0),
  })
  .strict()

const emptyInputSchema = z.object({}).strict()
const authenticatedErrors = {
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Municipality organization access is required.' },
} as const

export const memberProfileContract = {
  me: {
    get: oc
      .errors(authenticatedErrors)
      .input(emptyInputSchema)
      .output(memberProfileSchema),
    update: oc
      .errors({
        ...authenticatedErrors,
        CONFLICT: { message: 'The member profile was changed elsewhere.' },
      })
      .input(memberProfileUpdateSchema)
      .output(memberProfileSchema),
  },
  admin: {
    search: oc
      .errors(authenticatedErrors)
      .input(memberPickerSearchSchema)
      .output(memberPickerResultSchema),
  },
}

export type MemberProfileAddress = z.output<typeof memberProfileAddressSchema>
export type MemberProfileAddressWrite = z.input<
  typeof memberProfileAddressWriteSchema
>
export type MemberProfile = z.output<typeof memberProfileSchema>
export type MemberProfileUpdate = z.input<typeof memberProfileUpdateSchema>
export type MemberProfileMissingField = z.output<
  typeof memberProfileMissingFieldSchema
>
export type MemberPickerItem = z.output<typeof memberPickerItemSchema>
export type MemberPickerSearch = z.input<typeof memberPickerSearchSchema>
export type MemberPickerResult = z.output<typeof memberPickerResultSchema>
export type MemberProfileContractClient = ContractRouterClient<
  typeof memberProfileContract
>
