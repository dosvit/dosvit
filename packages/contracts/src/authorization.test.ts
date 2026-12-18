import { describe, expect, it } from 'vitest'

import { authorizationSnapshotSchema } from './authorization'

describe('authorization contract', () => {
  it('accepts a bounded organization snapshot and rejects duplicate scopes', () => {
    expect(
      authorizationSnapshotSchema.parse({
        organizationId: 'org_test_hromada',
        scopes: ['documents:read', 'documents:write'],
        profiles: {
          citizen: true,
          staff: true,
          platformOperator: false,
        },
      }),
    ).toEqual({
      organizationId: 'org_test_hromada',
      scopes: ['documents:read', 'documents:write'],
      profiles: {
        citizen: true,
        staff: true,
        platformOperator: false,
      },
    })
    expect(
      authorizationSnapshotSchema.safeParse({
        organizationId: 'org_test_hromada',
        scopes: ['documents:read', 'documents:read'],
        profiles: {
          citizen: true,
          staff: false,
          platformOperator: false,
        },
      }).success,
    ).toBe(false)
  })
})
