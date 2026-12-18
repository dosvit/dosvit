import { describe, expect, it } from 'vitest'

import {
  buildIdentityMigrationPlan,
  type IdentityMigrationPlanInput,
} from './identity-migration-plan'

const providerFingerprint = `hmac-sha256:${'a'.repeat(64)}`
const baseInput: IdentityMigrationPlanInput = {
  municipalityId: '11111111-1111-4111-8111-111111111111',
  logtoOrganizationId: 'org_test_hromada',
  source: [
    {
      kind: 'admin',
      legacyId: 'admin-10',
      email: 'Admin@Example.Test',
      displayName: 'Марія Адміністраторка',
      active: true,
      providerIdentities: [],
    },
    {
      kind: 'citizen',
      legacyId: 'user-20',
      email: 'citizen@example.test',
      displayName: 'Олена Громадянка',
      active: true,
      providerIdentities: [
        { providerKey: 'bankid-nbu', subjectFingerprint: providerFingerprint },
      ],
    },
  ],
  decisions: [
    {
      sourceKey: 'admin:admin-10',
      action: 'invite-new',
      organizationRole: 'admin',
    },
    {
      sourceKey: 'citizen:user-20',
      action: 'link-existing-logto-user',
      organizationRole: 'member',
      logtoUserId: 'logto_user_20',
    },
  ],
}

describe('legacy identity migration planning', () => {
  it('plans staff invitations and explicit citizen links deterministically', () => {
    const first = buildIdentityMigrationPlan(baseInput)
    const second = buildIdentityMigrationPlan(baseInput)

    expect(first).toEqual(second)
    expect(first.counts).toEqual({
      'invite-new': 1,
      'link-existing-logto-user': 1,
      'manual-review': 0,
      'skip-disabled': 0,
    })
    expect(first.entries).toMatchObject([
      {
        sourceKey: 'admin:admin-10',
        profileKind: 'staff',
        organizationRole: 'admin',
        invitation: {
          email: 'admin@example.test',
          displayName: 'Марія Адміністраторка',
        },
      },
      {
        sourceKey: 'citizen:user-20',
        profileKind: 'citizen',
        organizationRole: 'member',
        existingLogtoUserId: 'logto_user_20',
        providerMappingIntents: [
          {
            providerKey: 'bankid-nbu',
            subjectFingerprint: providerFingerprint,
            status: 'verify-after-explicit-logto-link',
          },
        ],
      },
    ])
  })

  it('requires a reviewed decision for every source and refuses active skips', () => {
    expect(() =>
      buildIdentityMigrationPlan({ ...baseInput, decisions: [] }),
    ).toThrow('cover the source exactly')
    expect(() =>
      buildIdentityMigrationPlan({
        ...baseInput,
        decisions: baseInput.decisions.map((decision) =>
          decision.sourceKey === 'citizen:user-20'
            ? {
                sourceKey: decision.sourceKey,
                action: 'skip-disabled' as const,
                reason: 'not retained',
              }
            : decision,
        ),
      }),
    ).toThrow('Active identity')
  })

  it('never silently merges duplicate email or provider identities', () => {
    const duplicate = {
      ...baseInput,
      source: [
        ...baseInput.source,
        {
          kind: 'citizen' as const,
          legacyId: 'user-21',
          email: 'CITIZEN@example.test',
          displayName: 'Інша Громадянка',
          active: true,
          providerIdentities: [
            {
              providerKey: 'bankid-nbu' as const,
              subjectFingerprint: providerFingerprint,
            },
          ],
        },
      ],
      decisions: [
        ...baseInput.decisions,
        {
          sourceKey: 'citizen:user-21',
          action: 'invite-new' as const,
          organizationRole: 'member' as const,
        },
      ],
    }
    expect(() => buildIdentityMigrationPlan(duplicate)).toThrow(
      'duplicate normalized email',
    )

    const reviewed = {
      ...duplicate,
      decisions: duplicate.decisions.map((decision) =>
        decision.sourceKey.startsWith('citizen:')
          ? {
              sourceKey: decision.sourceKey,
              action: 'link-existing-logto-user' as const,
              organizationRole: 'member' as const,
              logtoUserId: 'logto_reviewed_merge',
              collisionReviewReference: 'review/identity-collision-1',
              profileAuthority: decision.sourceKey === 'citizen:user-20',
            }
          : decision,
      ),
    }
    const plan = buildIdentityMigrationPlan(reviewed)
    const citizenActorIds = plan.entries
      .filter(({ profileKind }) => profileKind === 'citizen')
      .map(({ targetActorId }) => targetActorId)
    expect(new Set(citizenActorIds).size).toBe(1)
  })

  it('rejects password-shaped or raw provider fields at the runtime boundary', () => {
    const adminSource = baseInput.source[0]
    const citizenSource = baseInput.source[1]
    const adminDecision = baseInput.decisions[0]
    const citizenDecision = baseInput.decisions[1]
    if (!adminSource || !citizenSource || !adminDecision || !citizenDecision) {
      throw new Error('The identity migration fixture is incomplete.')
    }

    expect(() =>
      buildIdentityMigrationPlan({
        ...baseInput,
        source: [
          {
            ...adminSource,
            passwordHash: 'legacy-password-hash',
          },
        ],
        decisions: [adminDecision],
      } as unknown as IdentityMigrationPlanInput),
    ).toThrow()
    expect(() =>
      buildIdentityMigrationPlan({
        ...baseInput,
        source: [
          {
            ...citizenSource,
            providerIdentities: [
              {
                providerKey: 'bankid-nbu',
                subjectFingerprint: 'raw-tax-id',
              },
            ],
          },
        ],
        decisions: [citizenDecision],
      }),
    ).toThrow()
  })
})
