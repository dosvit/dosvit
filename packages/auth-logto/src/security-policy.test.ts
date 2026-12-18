import { describe, expect, it, vi } from 'vitest'

import {
  desiredDosvitSecurityPolicy,
  type LogtoSecurityPolicy,
  type LogtoSecurityPolicyPort,
  reconcileDosvitSecurityPolicy,
  verifyDosvitSecurityPolicy,
} from './security-policy'

const createPort = (
  policy: LogtoSecurityPolicy,
  emailConnectorCount = 0,
): LogtoSecurityPolicyPort => ({
  getPolicy: vi.fn(async () => policy),
  updatePolicy: vi.fn(async (next) => next),
  countEmailConnectors: vi.fn(async () => emailConnectorCount),
})

describe('DOSVIT Logto security policy', () => {
  it('uses Ukrainian UI, explicit linking, strong passwords, and optional MFA', () => {
    expect(
      desiredDosvitSecurityPolicy({ emailRecoveryEnabled: false }),
    ).toMatchObject({
      languageInfo: { autoDetect: false, fallbackLanguage: 'uk-UA' },
      passwordPolicy: {
        length: { min: 12, max: 128 },
        characterTypes: { min: 2 },
        rejects: {
          pwned: true,
          repetitionAndSequence: true,
          userInfo: true,
        },
      },
      mfa: {
        factors: ['Totp', 'WebAuthn', 'BackupCode'],
        policy: 'UserControlled',
        organizationRequiredMfaPolicy: 'Mandatory',
      },
      forgotPasswordMethods: null,
      socialSignIn: {
        automaticAccountLinking: false,
        skipRequiredIdentifiers: false,
      },
    })
  })

  it('requires one email connector before enabling account recovery', async () => {
    const desired = desiredDosvitSecurityPolicy({
      emailRecoveryEnabled: true,
    })

    await expect(
      reconcileDosvitSecurityPolicy(createPort(desired), {
        emailRecoveryEnabled: true,
      }),
    ).rejects.toThrow('requires exactly one Logto email connector')

    const ready = createPort(desired, 1)
    await expect(
      verifyDosvitSecurityPolicy(ready, { emailRecoveryEnabled: true }),
    ).resolves.toBeUndefined()
    expect(ready.countEmailConnectors).toHaveBeenCalledOnce()
  })

  it('repairs policy drift without rewriting an exact policy', async () => {
    const desired = desiredDosvitSecurityPolicy({
      emailRecoveryEnabled: false,
    })
    const exact = createPort(desired)
    await reconcileDosvitSecurityPolicy(exact, {
      emailRecoveryEnabled: false,
    })
    expect(exact.updatePolicy).not.toHaveBeenCalled()

    const drifted = createPort({
      ...desired,
      socialSignIn: {
        ...desired.socialSignIn,
        automaticAccountLinking: true,
      },
    })
    await reconcileDosvitSecurityPolicy(drifted, {
      emailRecoveryEnabled: false,
    })
    expect(drifted.updatePolicy).toHaveBeenCalledWith(desired)
  })
})
