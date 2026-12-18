import { describe, expect, it } from 'vitest'

import {
  legacyExternalProviderAliases,
  ukrainianProviderConnectorSchema,
  verifyUkrainianProviderReadiness,
} from './ukrainian-provider'

const connector = {
  providerKey: 'bankid-nbu',
  mode: 'brokered-oidc',
  connectorTarget: 'bankid-nbu',
  brokerIssuer: 'https://identity-broker.example.test',
  contractReference: 'https://bank.gov.ua/ua/bank-id-nbu/documents',
  contractReviewedAt: '2026-08-01',
  subjectMappingVersion: 'nbu-2026-01',
  secretEnvironmentVariables: [
    'DOSVIT_BANKID_NBU_CLIENT_ID',
    'DOSVIT_BANKID_NBU_CLIENT_SECRET',
    'DOSVIT_BANKID_NBU_PRIVATE_KEY',
  ],
} as const

describe('Ukrainian identity provider boundary', () => {
  it('pins every retained legacy alias to one canonical provider key', () => {
    expect(legacyExternalProviderAliases).toEqual({
      nbu: 'bankid-nbu',
      idgovua: 'id-gov-ua',
      privat: 'bankid-privat',
      facebook: 'facebook',
    })
  })

  it('accepts only the brokered OIDC boundary for provider-specific flows', () => {
    expect(
      ukrainianProviderConnectorSchema.safeParse({
        ...connector,
        mode: 'direct-oidc',
      }).success,
    ).toBe(false)
    expect(
      ukrainianProviderConnectorSchema.safeParse({
        ...connector,
        connectorTarget: 'shared-bankid',
      }).success,
    ).toBe(false)
  })

  it('reports readiness without exposing any configured secret value', () => {
    const environment = {
      DOSVIT_BANKID_NBU_CLIENT_ID: 'fictional-client-id',
      DOSVIT_BANKID_NBU_CLIENT_SECRET: 'fictional-client-secret',
      DOSVIT_BANKID_NBU_PRIVATE_KEY: 'fictional-private-key',
    }
    const evidence = verifyUkrainianProviderReadiness(connector, environment)

    expect(evidence).toMatchObject({
      providerKey: 'bankid-nbu',
      mode: 'brokered-oidc',
      configuredSecretCount: 3,
      ready: true,
    })
    const serialized = JSON.stringify(evidence)
    for (const value of Object.values(environment)) {
      expect(serialized).not.toContain(value)
    }
  })

  it('fails closed on missing secrets or an unreviewed HTTP contract', () => {
    expect(() => verifyUkrainianProviderReadiness(connector, {})).toThrow(
      'missing secret references',
    )
    expect(
      ukrainianProviderConnectorSchema.safeParse({
        ...connector,
        contractReference: 'http://identity.example.test/contract',
      }).success,
    ).toBe(false)
  })
})
