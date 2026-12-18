import type { StaffProfile } from '@dosvit/contracts/staff-profile'
import type { StaffProfileRepository } from '@dosvit/database/staff-profiles'
import { call } from '@orpc/server'
import { describe, expect, it, vi } from 'vitest'

import type { StaffProfileServerContext } from './context'
import { staffProfileRouter, staffProfileSelfScope } from './router'

const profile: StaffProfile = {
  id: '84000000-0000-4000-8000-000000000100',
  displayName: 'Вигадана адміністраторка громади',
  email: 'admin.hromada@example.test',
  phone: '+380 00 000 10 00',
  position: 'Керівниця цифрових послуг',
  revision: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const repository = (
  result: 'updated' | 'conflict' = 'updated',
): StaffProfileRepository => ({
  ensureForActor: vi.fn(async () => profile),
  findByActorId: vi.fn(async () => profile),
  updateForActor: vi.fn(async () =>
    result === 'updated'
      ? { kind: 'updated' as const, profile: { ...profile, revision: 1 } }
      : { kind: 'conflict' as const },
  ),
})

const context = (
  scopes: readonly string[] | null,
  staffProfileRepository = repository(),
  organizationId = 'org_test_hromada',
): StaffProfileServerContext => ({
  actor: scopes
    ? {
        actorId: '00000000-0000-4000-8000-000000000003',
        displayName: profile.displayName,
        subject: 'user_test_hromada',
        organizationId,
        scopes,
      }
    : null,
  municipality: {
    id: '00000000-0000-4000-8000-000000000001',
    organizationId: 'org_test_hromada',
  },
  requestId: 'request_staff_profile_test',
  now: new Date('2026-08-01T12:00:00.000Z'),
  staffProfileRepository,
})

describe('staff profile router', () => {
  it('derives a tenant-local profile for an explicitly authorized staff actor', async () => {
    const staffProfileRepository = repository()
    const requestContext = context(
      [staffProfileSelfScope],
      staffProfileRepository,
    )
    await expect(
      call(staffProfileRouter.me.get, {}, { context: requestContext }),
    ).resolves.toEqual(profile)
    expect(staffProfileRepository.ensureForActor).toHaveBeenCalledWith(
      requestContext.actor?.actorId,
      expect.objectContaining({
        actor: expect.objectContaining({
          organizationId: 'org_test_hromada',
        }),
      }),
    )
  })

  it('updates only employment metadata with optimistic concurrency', async () => {
    await expect(
      call(
        staffProfileRouter.me.update,
        { expectedRevision: 0, position: 'Керівниця цифрових послуг' },
        { context: context([staffProfileSelfScope]) },
      ),
    ).resolves.toMatchObject({ revision: 1 })
    await expect(
      call(
        staffProfileRouter.me.update,
        { expectedRevision: 0, position: null },
        { context: context([staffProfileSelfScope], repository('conflict')) },
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('rejects citizens and mismatched organizations', async () => {
    await expect(
      call(staffProfileRouter.me.get, {}, { context: context(null) }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    await expect(
      call(staffProfileRouter.me.get, {}, { context: context([]) }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      call(
        staffProfileRouter.me.get,
        {},
        {
          context: context([staffProfileSelfScope], repository(), 'org_other'),
        },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
