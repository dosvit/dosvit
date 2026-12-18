import { describe, expect, it } from 'vitest'

import {
  organizationInvitationCreateSchema,
  organizationMemberSchema,
} from './organization-membership'

describe('organization membership contracts', () => {
  it('normalizes invitation emails and applies the repeatable expiry default', () => {
    const operationId = '00000000-0000-4000-8000-000000000001'
    expect(
      organizationInvitationCreateSchema.parse({
        operationId,
        email: ' ADMIN@EXAMPLE.ORG ',
        role: 'admin',
      }),
    ).toEqual({
      operationId,
      email: 'admin@example.org',
      role: 'admin',
      expiresInDays: 7,
    })
  })

  it('rejects unknown organization roles and extra fields', () => {
    expect(() =>
      organizationInvitationCreateSchema.parse({
        operationId: '00000000-0000-4000-8000-000000000001',
        email: 'person@example.org',
        role: 'owner',
      }),
    ).toThrow()
    expect(() =>
      organizationInvitationCreateSchema.parse({
        operationId: '00000000-0000-4000-8000-000000000001',
        email: 'person@example.org',
        role: 'member',
        organizationId: 'attacker-controlled',
      }),
    ).toThrow()
  })

  it('requires output timestamps and actor protections explicitly', () => {
    expect(() =>
      organizationMemberSchema.parse({
        id: 'user-1',
        displayName: 'Test User',
        email: 'user@example.org',
        avatarUrl: null,
        roles: ['member'],
        isSuspended: false,
        lastSignInAt: null,
        createdAt: 'not-a-timestamp',
        isCurrentActor: false,
      }),
    ).toThrow()
  })
})
