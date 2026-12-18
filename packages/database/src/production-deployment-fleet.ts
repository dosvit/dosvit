import { createHash } from 'node:crypto'

import {
  createLogtoApplicationRedirectPolicy,
  type LogtoApplicationRedirectPolicy,
} from '@dosvit/auth-logto/redirect-policy'
import { z } from 'zod'

const municipalityKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u)

const hostnameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(253)
  .regex(
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u,
  )
  .refine((hostname) => !hostname.endsWith('.invalid'), {
    message: 'Production fleet hostnames must not use the .invalid suffix.',
  })

const kubernetesSecretNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(63)
  .regex(/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/u)

const logtoIdentifierSchema = z.string().trim().min(1).max(80)

const municipalityInputSchema = z
  .object({
    id: z.uuid(),
    key: municipalityKeySchema,
    primaryHostname: hostnameSchema,
    publicHostnames: z.array(hostnameSchema).min(1).max(20),
    adminHostname: hostnameSchema,
    publicTlsSecretName: kubernetesSecretNameSchema.optional(),
    adminTlsSecretName: kubernetesSecretNameSchema.optional(),
  })
  .strict()
  .superRefine((municipality, context) => {
    if (!municipality.publicHostnames.includes(municipality.primaryHostname)) {
      context.addIssue({
        code: 'custom',
        path: ['primaryHostname'],
        message: 'The primary hostname must be present in publicHostnames.',
      })
    }
    if (
      new Set(municipality.publicHostnames).size !==
      municipality.publicHostnames.length
    ) {
      context.addIssue({
        code: 'custom',
        path: ['publicHostnames'],
        message: 'Public municipality hostnames must be unique.',
      })
    }
  })

export const productionDeploymentFleetInputSchema = z
  .object({
    version: z.literal(1),
    apiHostname: hostnameSchema,
    apiTlsSecretName: kubernetesSecretNameSchema.default('dosvit-api-tls'),
    identityHostname: hostnameSchema,
    identityTlsSecretName: kubernetesSecretNameSchema.default(
      'dosvit-identity-tls',
    ),
    logtoPublicApplicationId: logtoIdentifierSchema,
    logtoAdminApplicationId: logtoIdentifierSchema,
    logtoAdminIdTokenAudience: logtoIdentifierSchema,
    logtoSystemOrganizationId: logtoIdentifierSchema,
    municipalities: z.array(municipalityInputSchema).min(1).max(1_000),
  })
  .strict()
  .superRefine((input, context) => {
    const ids = input.municipalities.map(({ id }) => id)
    const keys = input.municipalities.map(({ key }) => key)
    if (new Set(ids).size !== ids.length) {
      context.addIssue({
        code: 'custom',
        path: ['municipalities'],
        message: 'Municipality IDs must be unique.',
      })
    }
    if (new Set(keys).size !== keys.length) {
      context.addIssue({
        code: 'custom',
        path: ['municipalities'],
        message: 'Municipality keys must be unique.',
      })
    }

    if (input.logtoPublicApplicationId === input.logtoAdminApplicationId) {
      context.addIssue({
        code: 'custom',
        path: ['logtoAdminApplicationId'],
        message: 'Public and admin Logto application IDs must be different.',
      })
    }
    if (input.logtoAdminIdTokenAudience !== input.logtoAdminApplicationId) {
      context.addIssue({
        code: 'custom',
        path: ['logtoAdminIdTokenAudience'],
        message:
          'The admin ID-token audience must equal the oauth2-proxy Logto application ID.',
      })
    }

    const owners = new Map<string, string>()
    const claim = (hostname: string, owner: string): void => {
      const existing = owners.get(hostname)
      if (existing) {
        context.addIssue({
          code: 'custom',
          path: ['municipalities'],
          message: `Hostname ${hostname} is assigned to both ${existing} and ${owner}.`,
        })
        return
      }
      owners.set(hostname, owner)
    }

    claim(input.apiHostname, 'api')
    claim(input.identityHostname, 'identity')
    for (const municipality of input.municipalities) {
      for (const hostname of municipality.publicHostnames) {
        claim(hostname, `${municipality.key}:public`)
      }
      claim(municipality.adminHostname, `${municipality.key}:admin`)
    }
  })

export type ProductionDeploymentFleetInput = z.input<
  typeof productionDeploymentFleetInputSchema
>

export type ProductionDeploymentMunicipality = {
  readonly id: string
  readonly key: string
  readonly primaryHostname: string
  readonly publicHostnames: readonly string[]
  readonly adminHostname: string
  readonly publicTlsSecretName: string
  readonly adminTlsSecretName: string
}

export type ProductionDeploymentFleet = {
  readonly version: 1
  readonly apiHostname: string
  readonly apiTlsSecretName: string
  readonly identityHostname: string
  readonly identityTlsSecretName: string
  readonly logtoPublicApplicationId: string
  readonly logtoAdminApplicationId: string
  readonly logtoAdminIdTokenAudience: string
  readonly logtoSystemOrganizationId: string
  readonly municipalities: readonly ProductionDeploymentMunicipality[]
  readonly logtoRedirectPolicy: LogtoApplicationRedirectPolicy
}

const defaultTlsSecretName = (
  municipalityKey: string,
  surface: 'admin' | 'public',
): string => {
  const suffix = `-${surface}-tls`
  const unabridged = `dosvit-${municipalityKey}${suffix}`
  if (unabridged.length <= 63) return unabridged

  const digest = createHash('sha256')
    .update(municipalityKey)
    .digest('hex')
    .slice(0, 8)
  const prefixLength = 63 - `dosvit--${digest}${suffix}`.length
  return `dosvit-${municipalityKey.slice(0, prefixLength)}-${digest}${suffix}`
}

export const createProductionDeploymentFleet = (
  value: unknown,
): ProductionDeploymentFleet => {
  const input = productionDeploymentFleetInputSchema.parse(value)
  const municipalities = input.municipalities
    .map((municipality) => ({
      ...municipality,
      publicHostnames: [...municipality.publicHostnames].sort(),
      publicTlsSecretName:
        municipality.publicTlsSecretName ??
        defaultTlsSecretName(municipality.key, 'public'),
      adminTlsSecretName:
        municipality.adminTlsSecretName ??
        defaultTlsSecretName(municipality.key, 'admin'),
    }))
    .sort((left, right) => {
      if (left.key === right.key) return 0
      return left.key < right.key ? -1 : 1
    })

  const redirectOrigins = municipalities.flatMap((municipality) =>
    municipality.publicHostnames.map((publicHostname) => ({
      municipalityKey: `${municipality.key}:${publicHostname}`,
      publicOrigin: `https://${publicHostname}`,
      adminOrigin: `https://${municipality.adminHostname}`,
    })),
  )

  return {
    version: 1,
    apiHostname: input.apiHostname,
    apiTlsSecretName: input.apiTlsSecretName,
    identityHostname: input.identityHostname,
    identityTlsSecretName: input.identityTlsSecretName,
    logtoPublicApplicationId: input.logtoPublicApplicationId,
    logtoAdminApplicationId: input.logtoAdminApplicationId,
    logtoAdminIdTokenAudience: input.logtoAdminIdTokenAudience,
    logtoSystemOrganizationId: input.logtoSystemOrganizationId,
    municipalities,
    logtoRedirectPolicy: createLogtoApplicationRedirectPolicy(redirectOrigins),
  }
}

const registryRowSchema = z
  .object({
    id: z.uuid(),
    key: municipalityKeySchema,
    hostname: hostnameSchema,
    isPrimary: z.boolean(),
  })
  .strict()

export type ProductionFleetRegistryRow = z.infer<typeof registryRowSchema>

export const createProductionDeploymentFleetInputFromRegistry = (
  rawRows: unknown,
  options: {
    readonly adminDomainSuffix: string
    readonly apiHostname: string
    readonly apiTlsSecretName?: string
    readonly identityHostname: string
    readonly identityTlsSecretName?: string
    readonly logtoPublicApplicationId: string
    readonly logtoAdminApplicationId: string
    readonly logtoAdminIdTokenAudience: string
    readonly logtoSystemOrganizationId: string
  },
): ProductionDeploymentFleetInput => {
  const rows = z.array(registryRowSchema).min(1).parse(rawRows)
  const adminDomainSuffix = hostnameSchema.parse(options.adminDomainSuffix)
  const grouped = new Map<
    string,
    {
      id: string
      key: string
      domains: { hostname: string; isPrimary: boolean }[]
    }
  >()

  for (const row of rows) {
    const current = grouped.get(row.id)
    if (current && current.key !== row.key) {
      throw new Error(`Municipality ${row.id} has inconsistent registry keys.`)
    }
    const municipality = current ?? { id: row.id, key: row.key, domains: [] }
    municipality.domains.push({
      hostname: row.hostname,
      isPrimary: row.isPrimary,
    })
    grouped.set(row.id, municipality)
  }

  const municipalities = [...grouped.values()].map((municipality) => {
    const primaryDomains = municipality.domains.filter(
      ({ isPrimary }) => isPrimary,
    )
    if (primaryDomains.length !== 1 || !primaryDomains[0]) {
      throw new Error(
        `Ready municipality ${municipality.key} must have exactly one primary hostname.`,
      )
    }
    return {
      id: municipality.id,
      key: municipality.key,
      primaryHostname: primaryDomains[0].hostname,
      publicHostnames: municipality.domains.map(({ hostname }) => hostname),
      adminHostname: `${municipality.key}.${adminDomainSuffix}`,
    }
  })

  return productionDeploymentFleetInputSchema.parse({
    version: 1,
    apiHostname: options.apiHostname,
    ...(options.apiTlsSecretName
      ? { apiTlsSecretName: options.apiTlsSecretName }
      : {}),
    identityHostname: options.identityHostname,
    ...(options.identityTlsSecretName
      ? { identityTlsSecretName: options.identityTlsSecretName }
      : {}),
    logtoPublicApplicationId: options.logtoPublicApplicationId,
    logtoAdminApplicationId: options.logtoAdminApplicationId,
    logtoAdminIdTokenAudience: options.logtoAdminIdTokenAudience,
    logtoSystemOrganizationId: options.logtoSystemOrganizationId,
    municipalities,
  })
}
