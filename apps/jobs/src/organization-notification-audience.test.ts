import type { OrganizationMember } from '@dosvit/auth-logto/organization-membership'
import type { ReadyMunicipality } from '@dosvit/database/runtime'
import { describe, expect, it, vi } from 'vitest'

import { createLogtoMunicipalityNotificationAudienceResolver } from './organization-notification-audience'

const observedAt = new Date('2026-08-01T10:00:00.000Z')

const municipality = {
  id: '10000000-0000-4000-8000-000000000001',
  logtoOrganizationId: 'organization_test',
} as ReadyMunicipality

const member = (
  input: Pick<OrganizationMember, 'id' | 'roles'> & Partial<OrganizationMember>,
): OrganizationMember => ({
  id: input.id,
  displayName: input.displayName ?? input.id,
  email: input.email === undefined ? `${input.id}@example.test` : input.email,
  avatarUrl: input.avatarUrl ?? null,
  roles: input.roles,
  isSuspended: input.isSuspended ?? false,
  lastSignInAt: input.lastSignInAt ?? null,
  createdAt: input.createdAt ?? new Date('2026-01-01T00:00:00.000Z'),
})

describe('Logto municipality notification audience', () => {
  it('projects active recognized members and selects manager/admin moderators', async () => {
    const members = [
      member({ id: 'user_suspended', roles: ['admin'], isSuspended: true }),
      member({ id: 'user_member', roles: ['member'] }),
      member({ id: 'user_manager', roles: ['manager'], email: null }),
      member({ id: 'user_admin', roles: ['admin'] }),
      member({ id: 'user_roleless', roles: [] }),
    ]
    const listMembers = vi.fn(async () => members)
    const project = vi.fn(
      async ({ subject }: { readonly subject: string }) => ({
        id: `actor_${subject}`,
      }),
    )
    const createProjectionRepository = vi.fn(() => ({ project }))
    const resolver = createLogtoMunicipalityNotificationAudienceResolver(
      { listMembers },
      createProjectionRepository,
    )

    await expect(
      resolver.resolve({
        database: {} as never,
        municipality,
        observedAt,
      }),
    ).resolves.toEqual({
      activeMemberActorIds: [
        'actor_user_admin',
        'actor_user_manager',
        'actor_user_member',
      ],
      moderatorActorIds: ['actor_user_admin', 'actor_user_manager'],
    })
    expect(listMembers).toHaveBeenCalledWith('organization_test')
    expect(createProjectionRepository).toHaveBeenCalledWith(expect.anything(), {
      municipalityId: municipality.id,
      organizationId: 'organization_test',
    })
    expect(project).toHaveBeenCalledTimes(3)
    expect(project).toHaveBeenCalledWith({
      subject: 'user_manager',
      profile: {
        displayName: 'user_manager',
        email: null,
        phone: null,
      },
      observedAt,
    })
  })

  it('propagates an authoritative directory failure without projecting actors', async () => {
    const directoryError = new Error('Logto unavailable')
    const project = vi.fn()
    const resolver = createLogtoMunicipalityNotificationAudienceResolver(
      {
        listMembers: vi.fn(async () => {
          throw directoryError
        }),
      },
      () => ({ project }),
    )

    await expect(
      resolver.resolve({
        database: {} as never,
        municipality,
        observedAt,
      }),
    ).rejects.toBe(directoryError)
    expect(project).not.toHaveBeenCalled()
  })
})
