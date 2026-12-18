import { describe, expect, it, vi } from 'vitest'

import {
  dosvitAccountCenterFields,
  type LogtoAccountCenterPort,
  reconcileDosvitAccountCenter,
  verifyDosvitAccountCenter,
} from './account-center'

const currentSettings = {
  enabled: true,
  fields: dosvitAccountCenterFields,
  webauthnRelatedOrigins: ['http://localhost:3000', 'http://localhost:3001'],
} as const

const createPort = (
  settings: LogtoAccountCenterPort extends {
    getSettings(): Promise<infer Value>
  }
    ? Value
    : never,
): LogtoAccountCenterPort => ({
  getSettings: vi.fn(async () => settings),
  updateSettings: vi.fn(async (next) => next),
})

describe('DOSVIT Logto Account Center policy', () => {
  it('keeps a matching policy unchanged and normalizes duplicate origins', async () => {
    const port = createPort(currentSettings)

    await reconcileDosvitAccountCenter(port, [
      'http://localhost:3001',
      'http://localhost:3000',
      'http://localhost:3000',
    ])

    expect(port.updateSettings).not.toHaveBeenCalled()
  })

  it('enables password, identity, MFA, and session self-service', async () => {
    const port = createPort({
      enabled: false,
      fields: {},
      webauthnRelatedOrigins: [],
    })

    await reconcileDosvitAccountCenter(port, ['https://hromada.example'])

    expect(port.updateSettings).toHaveBeenCalledWith({
      enabled: true,
      fields: dosvitAccountCenterFields,
      webauthnRelatedOrigins: ['https://hromada.example'],
    })
  })

  it('fails verification on drift and rejects path-bearing origins', async () => {
    const port = createPort({
      ...currentSettings,
      fields: { ...currentSettings.fields, mfa: 'Off' },
    })

    await expect(
      verifyDosvitAccountCenter(port, currentSettings.webauthnRelatedOrigins),
    ).rejects.toThrow('does not match')
    await expect(
      reconcileDosvitAccountCenter(port, ['https://hromada.example/path']),
    ).rejects.toThrow('origin is invalid')
  })
})
