import { LogtoManagementApiError } from '@dosvit/auth-logto/management-api'
import { describe, expect, it } from 'vitest'

import {
  browserRegressionMutableMemberSubject,
  createBrowserRegressionOrganizationMembershipPort,
} from './browser-regression-membership'

const fixedNow = new Date('2026-08-31T09:00:00.000Z')

const invitationInput = {
  organizationId: 'org_fixture_one',
  inviterId: 'browser-regression-admin',
  email: 'invitee@example.test',
  role: 'member',
  expiresAt: new Date('2026-09-07T09:00:00.000Z'),
  locale: 'uk',
} as const

describe('browser-regression organization membership port', () => {
  it('starts each organization with isolated deterministic members', async () => {
    const port = createBrowserRegressionOrganizationMembershipPort(fixedNow)

    const first = await port.listMembers('org_fixture_one')
    const second = await port.listMembers('org_fixture_two')

    expect(first).toEqual(second)
    expect(first).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'browser-regression-admin',
          roles: ['admin'],
        }),
        expect.objectContaining({
          id: browserRegressionMutableMemberSubject,
          roles: ['member'],
        }),
      ]),
    )

    await port.replaceMemberRole(
      'org_fixture_one',
      browserRegressionMutableMemberSubject,
      'manager',
    )
    await expect(port.listMembers('org_fixture_one')).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: browserRegressionMutableMemberSubject,
          roles: ['manager'],
        }),
      ]),
    )
    await expect(port.listMembers('org_fixture_two')).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: browserRegressionMutableMemberSubject,
          roles: ['member'],
        }),
      ]),
    )
  })

  it('converges repeated invitations and supports role and revocation workflows', async () => {
    const port = createBrowserRegressionOrganizationMembershipPort(fixedNow)

    const first = await port.createInvitation({
      ...invitationInput,
      email: ' Invitee@Example.Test ',
    })
    await port.revokeInvitation(invitationInput.organizationId, first.id)
    const repeated = await port.createInvitation(invitationInput)

    expect(repeated).toEqual(first)
    await expect(
      port.listInvitations(invitationInput.organizationId),
    ).resolves.toEqual([expect.objectContaining({ status: 'pending' })])

    await port.revokeInvitation(invitationInput.organizationId, repeated.id)
    await expect(
      port.listInvitations(invitationInput.organizationId),
    ).resolves.toEqual([expect.objectContaining({ status: 'revoked' })])

    await expect(
      port.replaceMemberRole(
        invitationInput.organizationId,
        'missing-browser-member',
        'manager',
      ),
    ).rejects.toBeInstanceOf(LogtoManagementApiError)
  })
})
