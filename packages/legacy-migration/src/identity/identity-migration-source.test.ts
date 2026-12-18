import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import type { MigrationManifest } from '../migration-manifest'
import {
  assertIdentityMigrationManifest,
  identityMigrationSourceVersion,
  parseIdentityMigrationSourceEnvelope,
  parseIdentityMigrationSourceEnvelopeJson,
} from './identity-migration-source'

const fingerprint = `hmac-sha256:${'a'.repeat(64)}`
const envelope = {
  version: 1,
  municipalityId: '11111111-1111-4111-8111-111111111111',
  municipalityKey: 'test-hromada',
  logtoOrganizationId: 'org_test_hromada',
  identities: [
    {
      kind: 'citizen',
      legacyId: '20',
      email: 'Citizen@Example.Test',
      displayName: 'Олена Громадянка',
      active: true,
      providerIdentities: [
        { providerKey: 'bankid-nbu', subjectFingerprint: fingerprint },
      ],
    },
  ],
  decisions: [
    {
      sourceKey: 'citizen:20',
      action: 'link-existing-logto-user',
      organizationRole: 'member',
      logtoUserId: 'user_20',
    },
  ],
  providerConnectors: { 'bankid-nbu': 'bankid-nbu-connector' },
} as const

describe('identity migration source envelope', () => {
  it('strictly parses reviewed identities, decisions, and provider targets', () => {
    expect(parseIdentityMigrationSourceEnvelope(envelope)).toMatchObject({
      municipalityKey: 'test-hromada',
      identities: [{ legacyId: '20' }],
      decisions: [{ sourceKey: 'citizen:20' }],
    })
  })

  it('requires a connector target for every fingerprinted provider', () => {
    expect(() =>
      parseIdentityMigrationSourceEnvelope({
        ...envelope,
        providerConnectors: {},
      }),
    ).toThrow(/connector target/)
  })

  it('rejects credentials and unknown source or decision fields', () => {
    expect(() =>
      parseIdentityMigrationSourceEnvelope({
        ...envelope,
        identities: [
          {
            ...envelope.identities[0],
            passwordHash: 'must-never-cross-the-boundary',
          },
        ],
      }),
    ).toThrow()
    expect(() =>
      parseIdentityMigrationSourceEnvelope({
        ...envelope,
        decisions: [{ ...envelope.decisions[0], implicitEmailMatch: true }],
      }),
    ).toThrow()
  })

  it('binds a strict identity/1 manifest to the exact source bytes', () => {
    const rawJson = JSON.stringify(envelope)
    const verified = parseIdentityMigrationSourceEnvelopeJson(rawJson)
    const manifest: MigrationManifest = {
      municipalityId: envelope.municipalityId,
      municipalityKey: envelope.municipalityKey,
      featureKey: 'identity',
      source: {
        system: 'legacy-identity',
        database: 'reviewed-export',
        version: identityMigrationSourceVersion,
        exportChecksum: createHash('sha256').update(rawJson).digest('hex'),
      },
      importerVersion: 'identity/1',
      batchSize: 1_000,
    }

    expect(() =>
      assertIdentityMigrationManifest({
        manifest,
        source: verified.source,
        rawChecksum: verified.rawChecksum,
      }),
    ).not.toThrow()
    expect(() =>
      assertIdentityMigrationManifest({
        manifest: {
          ...manifest,
          source: { ...manifest.source, exportChecksum: 'f'.repeat(64) },
        },
        source: verified.source,
        rawChecksum: verified.rawChecksum,
      }),
    ).toThrow(/source bytes/)
    expect(() =>
      assertIdentityMigrationManifest({
        manifest: {
          ...manifest,
          source: { ...manifest.source, version: 'identity-export/latest' },
        },
        source: verified.source,
        rawChecksum: verified.rawChecksum,
      }),
    ).toThrow(/strict identity\/1/)
  })
})
