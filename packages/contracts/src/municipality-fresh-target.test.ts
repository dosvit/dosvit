import { describe, expect, it } from 'vitest'

import {
  municipalityFreshTargetAttemptLeaseInputSchema,
  municipalityFreshTargetAttemptLeaseKey,
} from './municipality-fresh-target'

const valid = {
  municipalityId: '00000000-0000-4000-8000-000000000799',
  bundleChecksum: 'a'.repeat(64),
  candidateDatabaseName: 'dosvit_fictional_green',
} as const

describe('municipality fresh-target attempt lease contract', () => {
  it('collides every bundle and physical candidate for one municipality', () => {
    expect(municipalityFreshTargetAttemptLeaseKey(valid)).toBe(
      `municipality-fresh-target:${valid.municipalityId}`,
    )
    expect(
      municipalityFreshTargetAttemptLeaseKey({
        ...valid,
        bundleChecksum: 'b'.repeat(64),
        candidateDatabaseName: 'dosvit_fictional_green_2',
      }),
    ).toBe(municipalityFreshTargetAttemptLeaseKey(valid))
    expect(
      municipalityFreshTargetAttemptLeaseKey({
        ...valid,
        municipalityId: '00000000-0000-4000-8000-000000000798',
      }),
    ).not.toBe(municipalityFreshTargetAttemptLeaseKey(valid))
  })

  it('rejects malformed or widened lock identities', () => {
    expect(() =>
      municipalityFreshTargetAttemptLeaseInputSchema.parse({
        ...valid,
        candidateDatabaseName: 'Dosvit-Green',
      }),
    ).toThrow()
    expect(() =>
      municipalityFreshTargetAttemptLeaseInputSchema.parse({
        ...valid,
        extra: 'not admitted',
      }),
    ).toThrow()
  })
})
