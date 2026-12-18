import { type ContractRouterClient, oc } from '@orpc/contract'
import { z } from 'zod'

const timestampSchema = z.string().datetime({ offset: true })
const emptyInputSchema = z.object({}).strict()
const identifierInputSchema = z.object({ id: z.string().uuid() }).strict()

export const linksColorTokens = [
  'GreyLight',
  'GreyDark',
  'PinkDark',
  'RedLight',
  'RedBright',
  'RedSemi',
  'Orange',
  'Green',
  'GreenLight',
  'GreenSoft',
  'GreenDark',
  'BlueGreen',
  'BrightBlue',
  'BlueSemi',
  'BlueLight',
  'BlueDark',
  'BrownLight',
  'Blue',
  'Brown',
  'OrangeDark',
] as const

export const linksColorTokenSchema = z.enum(linksColorTokens)
export const linksLabelSchema = z.string().trim().min(1).max(191)

const isSafeExternalUrl = (value: string): boolean => {
  // WHATWG URL parsing repairs forms such as `https:///host`; navigation
  // records must already use the canonical absolute `scheme://host` shape.
  if (!/^https?:\/\/[^/\\]/iu.test(value)) {
    return false
  }

  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    return false
  }

  return (
    (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
    parsed.hostname.length > 0 &&
    parsed.username.length === 0 &&
    parsed.password.length === 0
  )
}

/**
 * Links are navigation data, never server-side fetch targets. Accept only
 * absolute HTTP(S) destinations without embedded credentials.
 */
export const linksUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2_048)
  .refine(isSafeExternalUrl, {
    message:
      'URL must be an absolute HTTP(S) address without embedded credentials.',
  })

export const linksContentSchema = z
  .object({
    label: linksLabelSchema,
    url: linksUrlSchema,
    colorToken: linksColorTokenSchema,
  })
  .strict()

export const linksCreateInputSchema = linksContentSchema
  .extend({
    isActive: z.boolean(),
  })
  .strict()

export const linksUpdateInputSchema = linksContentSchema
  .extend({
    id: z.string().uuid(),
  })
  .strict()

export const linksSetActiveInputSchema = z
  .object({
    id: z.string().uuid(),
    isActive: z.boolean(),
  })
  .strict()

export const linksPublicItemSchema = linksContentSchema
  .extend({
    id: z.string().uuid(),
  })
  .strict()

export const linksAdminItemSchema = linksPublicItemSchema
  .extend({
    isActive: z.boolean(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict()

export const linksRemoveOutputSchema = identifierInputSchema

export type LinksColorToken = z.infer<typeof linksColorTokenSchema>
export type LinksContent = z.infer<typeof linksContentSchema>
export type LinksCreateInput = z.infer<typeof linksCreateInputSchema>
export type LinksUpdateInput = z.infer<typeof linksUpdateInputSchema>
export type LinksSetActiveInput = z.infer<typeof linksSetActiveInputSchema>
export type LinksPublicItem = z.infer<typeof linksPublicItemSchema>
export type LinksAdminItem = z.infer<typeof linksAdminItemSchema>

const publicReadErrors = {
  NOT_FOUND: { message: 'Links is disabled or unavailable.' },
} as const

const commonAdminErrors = {
  ...publicReadErrors,
  UNAUTHORIZED: { message: 'Authentication is required.' },
  FORBIDDEN: { message: 'Links permission is required.' },
} as const

const writeErrors = {
  ...commonAdminErrors,
  NOT_FOUND: { message: 'Link was not found.' },
} as const

/**
 * The deliberately small Links API: one public read and five explicit
 * administration procedures. Activation is separate from content editing.
 */
export const linksContract = {
  list: oc
    .errors(publicReadErrors)
    .input(emptyInputSchema)
    .output(z.array(linksPublicItemSchema)),
  admin: {
    list: oc
      .errors(commonAdminErrors)
      .input(emptyInputSchema)
      .output(z.array(linksAdminItemSchema)),
    create: oc
      .errors(commonAdminErrors)
      .input(linksCreateInputSchema)
      .output(linksAdminItemSchema),
    update: oc
      .errors(writeErrors)
      .input(linksUpdateInputSchema)
      .output(linksAdminItemSchema),
    setActive: oc
      .errors(writeErrors)
      .input(linksSetActiveInputSchema)
      .output(linksAdminItemSchema),
    remove: oc
      .errors(writeErrors)
      .input(identifierInputSchema)
      .output(linksRemoveOutputSchema),
  },
}

export type LinksContractClient = ContractRouterClient<typeof linksContract>
