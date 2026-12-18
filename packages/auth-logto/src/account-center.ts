import { createManagementApi } from '@logto/api/management'

import { LOGTO_OSS_MANAGEMENT_API_INDICATOR } from './config'
import {
  LogtoManagementApiError,
  type RemoteLogtoManagementOptions,
} from './management-api'

export type LogtoAccountCenterFieldAccess = 'Off' | 'ReadOnly' | 'Edit'

export type LogtoAccountCenterFields = {
  readonly name?: LogtoAccountCenterFieldAccess
  readonly avatar?: LogtoAccountCenterFieldAccess
  readonly profile?: LogtoAccountCenterFieldAccess
  readonly email?: LogtoAccountCenterFieldAccess
  readonly phone?: LogtoAccountCenterFieldAccess
  readonly password?: LogtoAccountCenterFieldAccess
  readonly username?: LogtoAccountCenterFieldAccess
  readonly social?: LogtoAccountCenterFieldAccess
  readonly customData?: LogtoAccountCenterFieldAccess
  readonly mfa?: LogtoAccountCenterFieldAccess
  readonly passkey?: LogtoAccountCenterFieldAccess
  readonly session?: LogtoAccountCenterFieldAccess
}

export type LogtoAccountCenterSettings = {
  readonly enabled: boolean
  readonly fields: LogtoAccountCenterFields
  readonly webauthnRelatedOrigins: readonly string[]
}

export type LogtoAccountCenterPort = {
  getSettings(): Promise<LogtoAccountCenterSettings>
  updateSettings(
    settings: LogtoAccountCenterSettings,
  ): Promise<LogtoAccountCenterSettings>
}

export const dosvitAccountCenterFields = {
  name: 'Edit',
  avatar: 'Edit',
  profile: 'Off',
  email: 'Edit',
  phone: 'Edit',
  password: 'Edit',
  username: 'Edit',
  social: 'Edit',
  customData: 'Off',
  mfa: 'Edit',
  session: 'Edit',
} as const satisfies LogtoAccountCenterFields

const normalizeOrigin = (value: string): string => {
  const url = new URL(value)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username.length > 0 ||
    url.password.length > 0 ||
    url.pathname !== '/' ||
    url.search.length > 0 ||
    url.hash.length > 0
  ) {
    throw new Error(`Account Center WebAuthn origin is invalid: ${value}`)
  }
  return url.origin
}

export const desiredDosvitAccountCenterSettings = (
  webauthnRelatedOrigins: readonly string[],
): LogtoAccountCenterSettings => ({
  enabled: true,
  fields: dosvitAccountCenterFields,
  webauthnRelatedOrigins: [
    ...new Set(webauthnRelatedOrigins.map(normalizeOrigin)),
  ].sort(),
})

const sameSettings = (
  current: LogtoAccountCenterSettings,
  desired: LogtoAccountCenterSettings,
): boolean => {
  if (
    current.enabled !== desired.enabled ||
    current.webauthnRelatedOrigins.length !==
      desired.webauthnRelatedOrigins.length
  ) {
    return false
  }

  const sameOrigins = desired.webauthnRelatedOrigins.every((origin) =>
    current.webauthnRelatedOrigins.includes(origin),
  )
  const sameFields = Object.entries(desired.fields).every(
    ([name, access]) =>
      current.fields[name as keyof LogtoAccountCenterFields] === access,
  )
  return sameOrigins && sameFields
}

export const reconcileDosvitAccountCenter = async (
  port: LogtoAccountCenterPort,
  webauthnRelatedOrigins: readonly string[],
): Promise<LogtoAccountCenterSettings> => {
  const desired = desiredDosvitAccountCenterSettings(webauthnRelatedOrigins)
  const current = await port.getSettings()
  if (sameSettings(current, desired)) {
    return current
  }

  return port.updateSettings(desired)
}

export const verifyDosvitAccountCenter = async (
  port: LogtoAccountCenterPort,
  webauthnRelatedOrigins: readonly string[],
): Promise<void> => {
  const desired = desiredDosvitAccountCenterSettings(webauthnRelatedOrigins)
  const current = await port.getSettings()
  if (!sameSettings(current, desired)) {
    throw new Error('Logto Account Center does not match the DOSVIT policy.')
  }
}

type ManagementApiClient = ReturnType<typeof createManagementApi>['apiClient']

const createPort = (client: ManagementApiClient): LogtoAccountCenterPort => ({
  async getSettings() {
    const result = await client.GET('/api/account-center')
    if (!result.response.ok || !result.data) {
      throw new LogtoManagementApiError(
        'get Account Center settings',
        result.response.status,
      )
    }
    return {
      enabled: result.data.enabled,
      fields: result.data.fields,
      webauthnRelatedOrigins: result.data.webauthnRelatedOrigins,
    }
  },

  async updateSettings(settings) {
    const result = await client.PATCH('/api/account-center', {
      body: {
        enabled: settings.enabled,
        fields: settings.fields,
        webauthnRelatedOrigins: [...settings.webauthnRelatedOrigins],
      },
    })
    if (!result.response.ok || !result.data) {
      throw new LogtoManagementApiError(
        'update Account Center settings',
        result.response.status,
      )
    }
    return {
      enabled: result.data.enabled,
      fields: result.data.fields,
      webauthnRelatedOrigins: result.data.webauthnRelatedOrigins,
    }
  },
})

export const createRemoteLogtoAccountCenterPort = ({
  apiIndicator,
  clientId,
  clientSecret,
  endpoint,
}: RemoteLogtoManagementOptions): LogtoAccountCenterPort => {
  const normalizedEndpoint = endpoint.replace(/\/+$/, '')
  const { apiClient } = createManagementApi('default', {
    clientId,
    clientSecret,
    baseUrl: normalizedEndpoint,
    apiIndicator: apiIndicator ?? LOGTO_OSS_MANAGEMENT_API_INDICATOR,
  })

  return createPort(apiClient)
}
