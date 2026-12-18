import { z } from 'zod'

const hostnameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(253)
  .regex(
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u,
  )

const adminHostMapSchema = z.record(hostnameSchema, hostnameSchema)

export class AdminMunicipalityRoutingConfigurationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AdminMunicipalityRoutingConfigurationError'
  }
}

let cachedSerializedHostMap = ''
let cachedHostMap = new Map<string, string>()

const parseAdminHostMap = (
  serializedHostMap: string | undefined,
): ReadonlyMap<string, string> => {
  const serialized = serializedHostMap?.trim() || '{}'
  if (serialized === cachedSerializedHostMap) return cachedHostMap

  let value: unknown
  try {
    value = JSON.parse(serialized)
  } catch {
    throw new AdminMunicipalityRoutingConfigurationError(
      'NUXT_DOSVIT_ADMIN_HOST_MAP must contain valid JSON.',
    )
  }
  const parsed = adminHostMapSchema.safeParse(value)
  if (!parsed.success) {
    throw new AdminMunicipalityRoutingConfigurationError(
      'NUXT_DOSVIT_ADMIN_HOST_MAP must map valid admin hostnames to municipality hostnames.',
    )
  }

  cachedSerializedHostMap = serialized
  cachedHostMap = new Map(Object.entries(parsed.data))
  return cachedHostMap
}

export const resolveAdminMunicipalityHost = (
  configuredHost: string | undefined,
  requestHostname: string,
  serializedHostMap?: string,
): string => {
  const override = configuredHost?.trim()
  if (override) return override

  const normalizedRequestHostname = requestHostname.trim().toLowerCase()
  return (
    parseAdminHostMap(serializedHostMap).get(normalizedRequestHostname) ??
    normalizedRequestHostname
  )
}
