import { describe, expect, it, vi } from 'vitest'

import {
  fingerprintExternalIdentitySubject,
  type LogtoLinkedIdentityPort,
  verifyExplicitLinkedIdentity,
} from './linked-identity'

const hmacKey = 'fictional-migration-hmac-key-with-32-chars'

describe('explicit Logto identity-link evidence', () => {
  it('returns only a keyed fingerprint for the reviewed linked subject', async () => {
    const subject = 'fictional-provider-subject'
    const port: LogtoLinkedIdentityPort = {
      readLinkedSubject: vi.fn(async () => subject),
    }
    const expectedSubjectFingerprint = fingerprintExternalIdentitySubject(
      'bankid-nbu',
      subject,
      hmacKey,
    )

    const evidence = await verifyExplicitLinkedIdentity(
      port,
      {
        userId: 'user_citizen',
        providerKey: 'bankid-nbu',
        connectorTarget: 'bankid-nbu',
        expectedSubjectFingerprint,
      },
      hmacKey,
    )

    expect(evidence).toEqual({
      userId: 'user_citizen',
      providerKey: 'bankid-nbu',
      connectorTarget: 'bankid-nbu',
      subjectFingerprint: expectedSubjectFingerprint,
    })
    expect(JSON.stringify(evidence)).not.toContain(subject)
  })

  it('rejects missing and mismatched links without email-based fallback', async () => {
    const missing: LogtoLinkedIdentityPort = {
      readLinkedSubject: vi.fn(async () => null),
    }
    await expect(
      verifyExplicitLinkedIdentity(
        missing,
        {
          userId: 'user_citizen',
          providerKey: 'bankid-nbu',
          connectorTarget: 'bankid-nbu',
          expectedSubjectFingerprint: fingerprintExternalIdentitySubject(
            'bankid-nbu',
            'expected',
            hmacKey,
          ),
        },
        hmacKey,
      ),
    ).rejects.toThrow('not linked')

    const mismatched: LogtoLinkedIdentityPort = {
      readLinkedSubject: vi.fn(async () => 'other-subject'),
    }
    await expect(
      verifyExplicitLinkedIdentity(
        mismatched,
        {
          userId: 'user_citizen',
          providerKey: 'bankid-nbu',
          connectorTarget: 'bankid-nbu',
          expectedSubjectFingerprint: fingerprintExternalIdentitySubject(
            'bankid-nbu',
            'expected',
            hmacKey,
          ),
        },
        hmacKey,
      ),
    ).rejects.toThrow('reviewed mapping')
  })

  it('requires a migration key that cannot be mistaken for a public salt', () => {
    expect(() =>
      fingerprintExternalIdentitySubject('bankid-nbu', 'subject', 'short'),
    ).toThrow('32-character')
  })
})
