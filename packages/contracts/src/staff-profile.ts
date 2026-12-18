import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

const emptyInputSchema = z.object({}).strict()
const revisionSchema = z.number().int().min(0).max(2_147_483_647)
const nullablePositionSchema = z.string().trim().min(1).max(300).nullable()

export const staffProfileSchema = z
  .object({
    id: z.uuid(),
    displayName: z.string().trim().min(1).max(500),
    email: z.string().trim().email().max(254).nullable(),
    phone: z.string().trim().min(1).max(40).nullable(),
    position: nullablePositionSchema,
    revision: revisionSchema,
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict()

export const staffProfileUpdateSchema = z
  .object({
    expectedRevision: revisionSchema,
    position: nullablePositionSchema,
  })
  .strict()

const authenticatedErrors = {
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Municipality staff access is required.' },
} as const

export const staffProfileContract = {
  me: {
    get: oc
      .errors(authenticatedErrors)
      .input(emptyInputSchema)
      .output(staffProfileSchema),
    update: oc
      .errors({
        ...authenticatedErrors,
        CONFLICT: { message: 'The staff profile was changed elsewhere.' },
      })
      .input(staffProfileUpdateSchema)
      .output(staffProfileSchema),
  },
}

export type StaffProfile = z.output<typeof staffProfileSchema>
export type StaffProfileUpdate = z.input<typeof staffProfileUpdateSchema>
export type StaffProfileContractClient = ContractRouterClient<
  typeof staffProfileContract
>
