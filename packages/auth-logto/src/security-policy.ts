import { createManagementApi } from '@logto/api/management'

import { LOGTO_OSS_MANAGEMENT_API_INDICATOR } from './config'
import {
  LogtoManagementApiError,
  type RemoteLogtoManagementOptions,
} from './management-api'

export type LogtoSecurityPolicy = {
  readonly languageInfo: {
    readonly autoDetect: boolean
    readonly fallbackLanguage: string
  }
  readonly passwordPolicy: {
    readonly length: { readonly min: number; readonly max: number }
    readonly characterTypes: { readonly min: number }
    readonly rejects: {
      readonly pwned: boolean
      readonly repetitionAndSequence: boolean
      readonly userInfo: boolean
      readonly words: readonly string[]
    }
  }
  readonly mfa: {
    readonly factors: readonly (
      | 'Totp'
      | 'WebAuthn'
      | 'BackupCode'
      | 'EmailVerificationCode'
      | 'PhoneVerificationCode'
    )[]
    readonly policy:
      | 'UserControlled'
      | 'Mandatory'
      | 'PromptOnlyAtSignIn'
      | 'PromptAtSignInAndSignUp'
      | 'NoPrompt'
      | 'PromptAtSignInAndSignUpMandatory'
      | 'PromptOnlyAtSignInMandatory'
    readonly organizationRequiredMfaPolicy: 'NoPrompt' | 'Mandatory'
  }
  readonly sentinelPolicy: {
    readonly maxAttempts: number
    readonly lockoutDuration: number
  }
  readonly forgotPasswordMethods:
    | readonly ('EmailVerificationCode' | 'PhoneVerificationCode')[]
    | null
  readonly socialSignIn: {
    readonly automaticAccountLinking: boolean
    readonly skipRequiredIdentifiers: boolean
  }
}

export type LogtoSecurityPolicyPort = {
  getPolicy(): Promise<LogtoSecurityPolicy>
  updatePolicy(policy: LogtoSecurityPolicy): Promise<LogtoSecurityPolicy>
  countEmailConnectors(): Promise<number>
}

export type DosvitSecurityPolicyOptions = {
  readonly emailRecoveryEnabled: boolean
}

/**
 * Citizens may opt into MFA. A municipality can require MFA through Logto's
 * organization flag without changing this global policy. Silent email-based
 * account merging is disabled; linking is always an explicit user action.
 */
export const desiredDosvitSecurityPolicy = ({
  emailRecoveryEnabled,
}: DosvitSecurityPolicyOptions): LogtoSecurityPolicy => ({
  languageInfo: {
    autoDetect: false,
    fallbackLanguage: 'uk-UA',
  },
  passwordPolicy: {
    length: { min: 12, max: 128 },
    characterTypes: { min: 2 },
    rejects: {
      pwned: true,
      repetitionAndSequence: true,
      userInfo: true,
      words: [],
    },
  },
  mfa: {
    factors: ['Totp', 'WebAuthn', 'BackupCode'],
    policy: 'UserControlled',
    organizationRequiredMfaPolicy: 'Mandatory',
  },
  sentinelPolicy: {
    maxAttempts: 10,
    lockoutDuration: 15 * 60,
  },
  forgotPasswordMethods: emailRecoveryEnabled
    ? ['EmailVerificationCode']
    : null,
  socialSignIn: {
    automaticAccountLinking: false,
    skipRequiredIdentifiers: false,
  },
})

const samePolicy = (
  actual: LogtoSecurityPolicy,
  desired: LogtoSecurityPolicy,
): boolean => JSON.stringify(actual) === JSON.stringify(desired)

const assertEmailRecoveryReady = async (
  port: LogtoSecurityPolicyPort,
  options: DosvitSecurityPolicyOptions,
): Promise<void> => {
  if (!options.emailRecoveryEnabled) return

  const connectorCount = await port.countEmailConnectors()
  if (connectorCount !== 1) {
    throw new Error(
      `Email recovery requires exactly one Logto email connector; found ${connectorCount}.`,
    )
  }
}

export const reconcileDosvitSecurityPolicy = async (
  port: LogtoSecurityPolicyPort,
  options: DosvitSecurityPolicyOptions,
): Promise<LogtoSecurityPolicy> => {
  await assertEmailRecoveryReady(port, options)
  const desired = desiredDosvitSecurityPolicy(options)
  const current = await port.getPolicy()
  if (samePolicy(current, desired)) return current

  return port.updatePolicy(desired)
}

export const verifyDosvitSecurityPolicy = async (
  port: LogtoSecurityPolicyPort,
  options: DosvitSecurityPolicyOptions,
): Promise<void> => {
  await assertEmailRecoveryReady(port, options)
  const current = await port.getPolicy()
  if (!samePolicy(current, desiredDosvitSecurityPolicy(options))) {
    throw new Error(
      'Logto sign-in security settings do not match DOSVIT policy.',
    )
  }
}

type ManagementApiClient = ReturnType<typeof createManagementApi>['apiClient']

const createPort = (client: ManagementApiClient): LogtoSecurityPolicyPort => ({
  async getPolicy() {
    const result = await client.GET('/api/sign-in-exp')
    if (!result.response.ok || !result.data) {
      throw new LogtoManagementApiError(
        'get sign-in security policy',
        result.response.status,
      )
    }

    return {
      languageInfo: {
        autoDetect: result.data.languageInfo.autoDetect,
        fallbackLanguage: result.data.languageInfo.fallbackLanguage,
      },
      passwordPolicy: result.data.passwordPolicy,
      mfa: {
        factors: result.data.mfa.factors,
        policy: result.data.mfa.policy,
        organizationRequiredMfaPolicy:
          result.data.mfa.organizationRequiredMfaPolicy ?? 'NoPrompt',
      },
      sentinelPolicy: {
        maxAttempts: result.data.sentinelPolicy.maxAttempts ?? 100,
        lockoutDuration: result.data.sentinelPolicy.lockoutDuration ?? 60 * 60,
      },
      forgotPasswordMethods: result.data.forgotPasswordMethods,
      socialSignIn: {
        automaticAccountLinking:
          result.data.socialSignIn.automaticAccountLinking ?? false,
        skipRequiredIdentifiers:
          result.data.socialSignIn.skipRequiredIdentifiers ?? false,
      },
    }
  },

  async updatePolicy(policy) {
    const result = await client.PATCH('/api/sign-in-exp', {
      body: {
        languageInfo: {
          autoDetect: policy.languageInfo.autoDetect,
          fallbackLanguage: 'uk-UA',
        },
        passwordPolicy: {
          ...policy.passwordPolicy,
          rejects: {
            ...policy.passwordPolicy.rejects,
            words: [...policy.passwordPolicy.rejects.words],
          },
        },
        mfa: {
          ...policy.mfa,
          factors: [...policy.mfa.factors],
        },
        sentinelPolicy: policy.sentinelPolicy,
        forgotPasswordMethods: policy.forgotPasswordMethods
          ? [...policy.forgotPasswordMethods]
          : null,
        socialSignIn: policy.socialSignIn,
      },
    })
    if (!result.response.ok) {
      throw new LogtoManagementApiError(
        'update sign-in security policy',
        result.response.status,
      )
    }
    return policy
  },

  async countEmailConnectors() {
    const result = await client.GET('/api/connectors', {
      params: { query: { target: 'email' } },
    })
    if (!result.response.ok || !result.data) {
      throw new LogtoManagementApiError(
        'list email connectors',
        result.response.status,
      )
    }
    return result.data.filter(({ type }) => type === 'Email').length
  },
})

export const createRemoteLogtoSecurityPolicyPort = ({
  apiIndicator,
  clientId,
  clientSecret,
  endpoint,
}: RemoteLogtoManagementOptions): LogtoSecurityPolicyPort => {
  const { apiClient } = createManagementApi('default', {
    clientId,
    clientSecret,
    baseUrl: endpoint.replace(/\/+$/u, ''),
    apiIndicator: apiIndicator ?? LOGTO_OSS_MANAGEMENT_API_INDICATOR,
  })

  return createPort(apiClient)
}
