import { call } from '@orpc/server'
import { describe, expect, it } from 'vitest'

import { authorizationRouter } from './authorization-router'
import type { Context } from './context'

const context = (input: {
  readonly organizationId?: string | null
  readonly actorOrganizationId?: string | null
  readonly authorizationKind?: 'municipality' | 'platform'
  readonly scopes?: readonly string[]
}): Context =>
  ({
    municipality: {
      organizationId: input.organizationId ?? 'org_test_hromada',
    },
    actor:
      input.actorOrganizationId === null
        ? null
        : {
            tokenKind: 'admin-id-token',
            authorizationKind:
              input.authorizationKind ??
              (input.scopes?.includes('platform:operate')
                ? 'platform'
                : 'municipality'),
            organizationId: input.actorOrganizationId ?? 'org_test_hromada',
            scopes: input.scopes ?? ['documents:write', 'documents:read'],
          },
  }) as unknown as Context

describe('authorization router', () => {
  it('returns only the current organization and deterministic scopes', async () => {
    await expect(
      call(
        authorizationRouter.current,
        {},
        {
          context: context({
            scopes: ['documents:write', 'documents:read', 'documents:read'],
          }),
        },
      ),
    ).resolves.toEqual({
      organizationId: 'org_test_hromada',
      profiles: {
        citizen: false,
        staff: false,
        platformOperator: false,
      },
      scopes: ['documents:read', 'documents:write'],
    })
  })

  it('distinguishes citizen, staff, and cross-client operator capabilities', async () => {
    await expect(
      call(
        authorizationRouter.current,
        {},
        {
          context: context({
            scopes: [
              'member-profile:self',
              'member-profile:read-admin',
              'staff-profile:self',
              'platform:operate',
            ],
          }),
        },
      ),
    ).resolves.toMatchObject({
      profiles: {
        citizen: true,
        staff: true,
        platformOperator: true,
      },
    })
  })

  it('does not expose platform capability from a municipality token scope', async () => {
    await expect(
      call(
        authorizationRouter.current,
        {},
        {
          context: context({
            authorizationKind: 'municipality',
            scopes: ['platform:operate'],
          }),
        },
      ),
    ).resolves.toMatchObject({ profiles: { platformOperator: false } })
  })

  it('does not infer a staff profile from citizen or member-picker access', async () => {
    for (const scopes of [
      ['member-profile:self'],
      ['member-profile:read-admin'],
    ]) {
      await expect(
        call(authorizationRouter.current, {}, { context: context({ scopes }) }),
      ).resolves.toMatchObject({ profiles: { staff: false } })
    }
  })

  it('rejects anonymous and cross-organization actors', async () => {
    await expect(
      call(
        authorizationRouter.current,
        {},
        { context: context({ actorOrganizationId: null }) },
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    await expect(
      call(
        authorizationRouter.current,
        {},
        { context: context({ actorOrganizationId: 'org_other' }) },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
