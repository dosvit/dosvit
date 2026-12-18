import { z } from 'zod'

import { CoreShellImportError } from './core-shell-error'
import type { CoreShellExceptions } from './core-shell-model'

const featureKeySchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)

const featureStateDecisionSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('disabled') }).strict(),
  z
    .object({
      decision: z.literal('enabled'),
      sourceRecordLegacyId: z.string().regex(/^\d+$/),
    })
    .strict(),
])

const municipalityExceptionSchema = z
  .object({
    domainHostnames: z.array(z.string().min(1).max(253)).nonempty().optional(),
    navigationSettingLegacyId: z.string().regex(/^\d+$/).optional(),
    administrativeCenter: z
      .discriminatedUnion('decision', [
        z.object({ decision: z.literal('preserve') }).strict(),
        z
          .object({
            decision: z.literal('replace'),
            territorialUnitLegacyId: z.string().regex(/^\d+$/),
          })
          .strict(),
      ])
      .optional(),
    featureStates: z
      .record(featureKeySchema, featureStateDecisionSchema)
      .optional(),
  })
  .strict()

const exceptionsSchema = z
  .object({
    version: z.literal(1),
    municipalities: z.record(
      z.string().regex(/^\d+$/),
      municipalityExceptionSchema,
    ),
  })
  .strict()

export const emptyCoreShellExceptions: CoreShellExceptions = {
  version: 1,
  municipalities: {},
}

export const parseCoreShellExceptions = (
  input: unknown,
): CoreShellExceptions => {
  const result = exceptionsSchema.safeParse(input)
  if (!result.success) {
    throw new CoreShellImportError(
      'CORE_EXCEPTIONS_INVALID',
      'Core shell exception file does not match version 1 of the strict schema',
    )
  }
  return result.data
}
