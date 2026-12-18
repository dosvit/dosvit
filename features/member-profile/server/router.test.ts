import type { MemberProfile } from '@dosvit/contracts/member-profile'
import type { MemberProfileRepository } from '@dosvit/database/member-profiles'
import { call } from '@orpc/server'
import { describe, expect, it, vi } from 'vitest'

import type { MemberProfileServerContext } from './context'
import {
  memberProfileAdminReadScope,
  memberProfileRouter,
  memberProfileSelfScope,
} from './router'

const profile: MemberProfile = {
  id: '81000000-0000-4000-8000-000000000100',
  displayName: 'Вигадана мешканка громади',
  email: 'member@example.test',
  phone: '+380 00 000 00 00',
  birthDate: '1990-01-02',
  registrationAddress: null,
  livingAddress: null,
  socialStatus: null,
  preferentialCategory: null,
  revision: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const repository = (
  updateKind: 'updated' | 'conflict' = 'updated',
): MemberProfileRepository => ({
  ensureForActor: vi.fn(async () => profile),
  findByActorId: vi.fn(async () => profile),
  findForWorkflow: vi.fn(async () => ({
    ...profile,
    actorId: '00000000-0000-4000-8000-000000000003',
  })),
  updateForActor: vi.fn(async () =>
    updateKind === 'updated'
      ? { kind: 'updated' as const, profile: { ...profile, revision: 1 } }
      : { kind: 'conflict' as const },
  ),
  search: vi.fn(async () => ({
    items: [
      {
        memberProfileId: profile.id,
        displayName: profile.displayName,
        email: profile.email,
        phone: profile.phone,
        missingFields: [
          'registration-address' as const,
          'living-address' as const,
          'social-status' as const,
          'preferential-category' as const,
        ],
        updatedAt: profile.updatedAt,
      },
    ],
    page: 1,
    pageSize: 20,
    total: 1,
  })),
})

const context = (
  scopes: readonly string[] | null,
  memberProfileRepository = repository(),
  organizationId = 'org_test_hromada',
): MemberProfileServerContext => ({
  actor: scopes
    ? {
        actorId: '00000000-0000-4000-8000-000000000003',
        displayName: 'Вигадана мешканка громади',
        subject: 'fictional_member',
        organizationId,
        scopes,
      }
    : null,
  municipality: {
    id: '00000000-0000-4000-8000-000000000001',
    organizationId: 'org_test_hromada',
  },
  requestId: 'request_member_profile_test',
  now: new Date('2026-08-01T12:00:00.000Z'),
  memberProfileRepository,
})

describe('member profile router', () => {
  it('derives the self profile from the authenticated actor', async () => {
    const memberProfileRepository = repository()
    const requestContext = context(
      [memberProfileSelfScope],
      memberProfileRepository,
    )
    await expect(
      call(memberProfileRouter.me.get, {}, { context: requestContext }),
    ).resolves.toEqual(profile)
    expect(memberProfileRepository.ensureForActor).toHaveBeenCalledWith(
      requestContext.actor?.actorId,
      expect.objectContaining({
        requestId: requestContext.requestId,
        occurredAt: requestContext.now,
        actor: expect.objectContaining({
          organizationId: 'org_test_hromada',
        }),
      }),
    )
  })

  it('audits an optimistic self update through the repository mutation', async () => {
    const memberProfileRepository = repository()
    const requestContext = context(
      [memberProfileSelfScope],
      memberProfileRepository,
    )
    const updated = await call(
      memberProfileRouter.me.update,
      {
        expectedRevision: 0,
        birthDate: '1990-01-02',
        registrationAddress: null,
        livingAddress: null,
        socialStatus: null,
        preferentialCategory: null,
      },
      { context: requestContext },
    )
    expect(updated.revision).toBe(1)
    expect(memberProfileRepository.updateForActor).toHaveBeenCalledWith(
      requestContext.actor?.actorId,
      expect.any(Object),
      expect.objectContaining({
        actor: expect.objectContaining({
          organizationId: 'org_test_hromada',
        }),
        requestId: requestContext.requestId,
      }),
    )
  })

  it('returns a conflict instead of overwriting a concurrent update', async () => {
    await expect(
      call(
        memberProfileRouter.me.update,
        {
          expectedRevision: 0,
          birthDate: null,
          registrationAddress: null,
          livingAddress: null,
          socialStatus: null,
          preferentialCategory: null,
        },
        {
          context: context([memberProfileSelfScope], repository('conflict')),
        },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('exposes only a picker projection to authorized staff', async () => {
    const result = await call(
      memberProfileRouter.admin.search,
      { query: 'мешкан', page: 1, pageSize: 20 },
      { context: context([memberProfileAdminReadScope]) },
    )
    expect(result.items[0]).not.toHaveProperty('birthDate')
    expect(result.items[0]).not.toHaveProperty('registrationAddress')
    expect(result.items[0]).not.toHaveProperty('socialStatus')
  })

  it('requires authentication, exact scopes, and matching organization', async () => {
    await expect(
      call(memberProfileRouter.me.get, {}, { context: context(null) }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    await expect(
      call(memberProfileRouter.admin.search, {}, { context: context([]) }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      call(
        memberProfileRouter.me.get,
        {},
        {
          context: context([memberProfileSelfScope], repository(), 'org_other'),
        },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
