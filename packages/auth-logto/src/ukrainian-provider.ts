import { z } from 'zod'

export const ukrainianIdentityProviderKeys = [
  'bankid-nbu',
  'id-gov-ua',
  'bankid-privat',
] as const

export type UkrainianIdentityProviderKey =
  (typeof ukrainianIdentityProviderKeys)[number]

/** Exact source aliases found in the legacy Auth provider convention. */
export const legacyExternalProviderAliases = {
  nbu: 'bankid-nbu',
  idgovua: 'id-gov-ua',
  privat: 'bankid-privat',
  facebook: 'facebook',
} as const

const environmentVariableNameSchema = z.string().regex(/^[A-Z][A-Z0-9_]*$/u)

const httpsUrlSchema = z.url().refine((value) => {
  const url = new URL(value)
  return (
    url.protocol === 'https:' && !url.username && !url.password && !url.hash
  )
}, 'Expected a credential-free HTTPS URL.')

const httpsOriginSchema = httpsUrlSchema.transform((value, context) => {
  const url = new URL(value)
  if (url.pathname !== '/' || url.search) {
    context.addIssue({
      code: 'custom',
      message: 'Expected an HTTPS origin without a path or query.',
    })
    return z.NEVER
  }
  return url.origin
})

/**
 * NBU BankID and the retained ID.GOV.UA/Privat flows are provider-specific
 * authorization-code APIs with encrypted identity payloads. A small broker
 * terminates that protocol and presents ordinary OIDC to Logto. DOSVIT never
 * handles upstream credentials or identity payloads in feature code.
 */
export const ukrainianProviderConnectorSchema = z
  .strictObject({
    providerKey: z.enum(ukrainianIdentityProviderKeys),
    mode: z.literal('brokered-oidc'),
    connectorTarget: z.string().min(1).max(128),
    brokerIssuer: httpsOriginSchema,
    contractReference: httpsUrlSchema,
    contractReviewedAt: z.iso.date(),
    subjectMappingVersion: z.string().min(1).max(40),
    secretEnvironmentVariables: z
      .array(environmentVariableNameSchema)
      .min(2)
      .refine(
        (values) => new Set(values).size === values.length,
        'Secret environment-variable references must be unique.',
      ),
  })
  .refine(
    ({ connectorTarget, providerKey }) => connectorTarget === providerKey,
    'The Logto connector target must equal the canonical provider key.',
  )

export type UkrainianProviderConnector = z.output<
  typeof ukrainianProviderConnectorSchema
>

export type UkrainianProviderReadinessEvidence = {
  readonly providerKey: UkrainianIdentityProviderKey
  readonly mode: 'brokered-oidc'
  readonly connectorTarget: string
  readonly brokerIssuer: string
  readonly contractReference: string
  readonly contractReviewedAt: string
  readonly subjectMappingVersion: string
  readonly configuredSecretCount: number
  readonly ready: true
}

/**
 * Fails closed until a reviewed provider contract and every referenced secret
 * are available. The returned evidence contains references and counts only.
 */
export const verifyUkrainianProviderReadiness = (
  input: unknown,
  environment: Readonly<Record<string, string | undefined>>,
): UkrainianProviderReadinessEvidence => {
  const config = ukrainianProviderConnectorSchema.parse(input)
  const missing = config.secretEnvironmentVariables.filter(
    (name) => !environment[name]?.trim(),
  )
  if (missing.length > 0) {
    throw new Error(
      `Ukrainian identity provider ${config.providerKey} is missing secret references: ${missing.join(', ')}.`,
    )
  }

  return {
    providerKey: config.providerKey,
    mode: config.mode,
    connectorTarget: config.connectorTarget,
    brokerIssuer: config.brokerIssuer,
    contractReference: config.contractReference,
    contractReviewedAt: config.contractReviewedAt,
    subjectMappingVersion: config.subjectMappingVersion,
    configuredSecretCount: config.secretEnvironmentVariables.length,
    ready: true,
  }
}
