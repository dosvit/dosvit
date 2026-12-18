import { oc } from '@orpc/contract'
import { z } from 'zod'

const emptyInputSchema = z.object({}).strict()

export const authorizationSnapshotSchema = z
  .object({
    organizationId: z.string().trim().min(1).max(200),
    profiles: z
      .object({
        citizen: z.boolean(),
        staff: z.boolean(),
        platformOperator: z.boolean(),
      })
      .strict(),
    scopes: z
      .array(z.string().trim().min(1).max(200))
      .max(500)
      .refine((scopes) => new Set(scopes).size === scopes.length, {
        message: 'Authorization scopes must be unique.',
      }),
  })
  .strict()

export type AuthorizationSnapshot = z.infer<typeof authorizationSnapshotSchema>

export const authorizationContract = {
  current: oc
    .errors({
      UNAUTHORIZED: { message: 'Authentication is required.' },
      FORBIDDEN: {
        message: 'The organization does not match this municipality.',
      },
    })
    .input(emptyInputSchema)
    .output(authorizationSnapshotSchema),
}
